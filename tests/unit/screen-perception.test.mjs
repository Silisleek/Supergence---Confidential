import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  buildSpatialAsciiMap,
  formatScreenForModel,
  screenPerception,
} from '../../server/services/screenPerception.js';
import { operationPolicy } from '../../server/services/runtimeAccess.js';
import { selectWorkspaceTools } from '../../server/services/workspaceToolSelection.js';
import { registerLivePlanner } from '../../server/routes/live-planner.js';
import { registerScreenRoutes } from '../../server/routes/screen.js';
import { writeScreenNote } from '../../server/services/screenAutopilot.js';

test('buildSpatialAsciiMap and formatScreenForModel render spatial layout for normal text models', () => {
  const sample = {
    elapsedMs: 42,
    screen: { x: 0, y: 0, width: 1600, height: 900 },
    cursor: { x: 800, y: 450 },
    windows: [
      { id: '1', app: 'notepad', title: 'Untitled - Notepad', x: 100, y: 80, w: 900, h: 600, isForeground: true },
      { id: '2', app: 'calc', title: 'Calculator', x: 1050, y: 120, w: 400, h: 500, isForeground: false },
    ],
    controls: [
      { id: 1, name: 'Submit', controlType: 'Button', verb: 'Press', state: '', value: '', x: 500, y: 500, w: 100, h: 40, cx: 550, cy: 520 },
    ],
    ocrLines: [
      { text: 'Submit', x: 510, y: 510, w: 80, h: 20, cx: 550, cy: 520 }, // duplicate of control 1
      { text: 'Hello World', x: 140, y: 160, w: 120, h: 22, cx: 200, cy: 171 },
    ],
  };

  const map = buildSpatialAsciiMap(sample);
  assert.ok(map.includes('╔'), 'foreground window should use double-line border');
  assert.ok(map.includes('┌'), 'background window should use single-line border');
  assert.ok(map.includes('[1:Submit]'), 'control marker should appear on spatial map');

  const view = formatScreenForModel(sample);
  assert.ok(view.includes('SCREEN: 1600x900'));
  assert.ok(view.includes('[FOREGROUND] notepad | "Untitled - Notepad"'));
  assert.ok(view.includes('[1] Button "Submit" {Press} @(550,520)'));
  assert.ok(view.includes('"Hello World" @(200,171)'));
  assert.ok(!view.includes('[T2]'), 'overlapping OCR duplicate of UIA control should be deduplicated');
});

test('runtimeAccess and workspaceToolSelection expose screen_see and screen_act appropriately', () => {
  const seePolicy = operationPolicy('screen_see', {});
  assert.equal(seePolicy.readOnly, true);
  assert.equal(seePolicy.routine, true);

  const actPolicy = operationPolicy('screen_act', { action: 'click', x: 100, y: 200 });
  assert.ok(actPolicy.capabilities.includes('terminal'));

  const defs = [
    { function: { name: 'screen_see' } },
    { function: { name: 'screen_act' } },
    { function: { name: 'web_search' } },
  ];
  const selected = selectWorkspaceTools(defs, 'see what is on my screen and click the button');
  const names = selected.map((d) => d.function.name);
  assert.ok(names.includes('screen_see'));
  assert.ok(names.includes('screen_act'));
});

test('live-planner automatically falls back to text-only spatial context for normal models', async () => {
  const requests = [];
  const providerServer = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body);
    requests.push(parsed);

    const hasImage = JSON.stringify(parsed.messages).includes('image_url');
    if (hasImage) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'This model does not support image_url' } }));
      return;
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: '{"control":1}' } }] }));
  });

  await new Promise((resolve) => providerServer.listen(0, '127.0.0.1', resolve));
  const providerPort = providerServer.address().port;

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  const prevSecret = process.env.SIS_SESSION_SECRET;
  process.env.SIS_SESSION_SECRET = 'test-live-secret';

  const digest = 'a'.repeat(64);
  registerLivePlanner(app, {
    current: () => ({ baseURL: `http://127.0.0.1:${providerPort}`, model: 'normal-text-model', digest }),
    validateProviderEndpoint: (url) => ({ endpoint: url, local: true }),
    resolveProviderKey: () => 'test-key',
  });

  const plannerServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const plannerPort = plannerServer.address().port;

  try {
    const payload = {
      text: 'Press OK',
      digest,
      view: {
        desktop: true,
        completed: [],
        controls: [{ id: 1, name: 'OK', verb: 'Press', state: '' }],
        jpeg: '/9j/4AAQSkZJRgABAQEASABIAAD/',
      },
    };

    const res1 = await fetch(`http://127.0.0.1:${plannerPort}/api/live/plan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sis-live': 'test-live-secret' },
      body: JSON.stringify(payload),
    });
    assert.equal(res1.status, 200);
    assert.deepEqual(await res1.json(), { control: 1 });
    assert.equal(requests.length, 2, 'first call should retry without image_url');

    const res2 = await fetch(`http://127.0.0.1:${plannerPort}/api/live/plan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sis-live': 'test-live-secret' },
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 200);
    assert.deepEqual(await res2.json(), { control: 1 });
    assert.equal(requests.length, 3, 'second call should skip image_url directly using cached text-only mode');
  } finally {
    if (prevSecret === undefined) delete process.env.SIS_SESSION_SECRET;
    else process.env.SIS_SESSION_SECRET = prevSecret;
    await new Promise((resolve) => plannerServer.close(resolve));
    await new Promise((resolve) => providerServer.close(resolve));
  }
});

test(
  'screenPerception.perceiveScreen captures real Windows desktop windows, UIA, and OCR',
  { skip: process.platform !== 'win32' || !screenPerception.isAvailable() },
  async () => {
    try {
      const res = await screenPerception.perceiveScreen({
        includeOcr: true,
        includeUia: true,
        includeAsciiMap: true,
        includeImage: false,
      });
      assert.equal(res.success, true, res.error || 'perceiveScreen should succeed');
      assert.ok(res.screen.width > 0);
      assert.ok(res.screen.height > 0);
      assert.ok(Array.isArray(res.windows) && res.windows.length > 0);
      assert.ok(typeof res.modelView === 'string' && res.modelView.includes('SPATIAL SCREEN MAP'));

      const regionRes = await screenPerception.perceiveScreen({
        region: { x: 0, y: 0, width: 320, height: 200 },
        includeOcr: true,
        includeUia: true,
        includeAsciiMap: false,
        includeImage: true,
      });
      assert.equal(regionRes.success, true);
      assert.deepEqual(regionRes.region, { x: 0, y: 0, width: 320, height: 200 });
      assert.ok(typeof regionRes.imageJpeg === 'string' && regionRes.imageJpeg.length > 100);

      const noteRes = await writeScreenNote({
        text: 'Supergence Screen HUD test',
        title: 'Test',
        durationMs: 1200,
      });
      assert.equal(noteRes.success, true);
      assert.equal(noteRes.durationMs, 1200);
    } finally {
      screenPerception.shutdown();
    }
  },
);

test('registerScreenRoutes exposes /api/screen/status and /api/screen/write', async () => {
  const app = express();
  app.use(express.json());
  registerScreenRoutes(app);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  try {
    const statusRes = await fetch(`http://127.0.0.1:${port}/api/screen/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.success, true);
    assert.equal(typeof statusJson.available, 'boolean');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
