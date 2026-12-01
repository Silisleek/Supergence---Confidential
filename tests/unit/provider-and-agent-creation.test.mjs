import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-provider-agent-test-'));
process.env.SIS_DATA_DIR = tmpDir;

const { registerProviderRoutes, detectProviderModels } = await import('../../server/routes/provider.js');
const { AgentTeamManager } = await import('../../server/services/agentTeam.js');

test('detectProviderModels auto-detects models from OpenAI-compatible /models endpoint', async () => {
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          object: 'list',
          data: [
            { id: 'zeta-model' },
            { id: 'alpha-model' },
          ],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  try {
    const result = await detectProviderModels({
      baseURL: `http://127.0.0.1:${port}/v1`,
      apiKey: 'local',
    });
    assert.equal(result.error, null);
    assert.equal(result.detectedCount, 2);
    assert.deepEqual(result.models, ['alpha-model', 'zeta-model']);
  } finally {
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('provider profile save auto-detects models, allows manual add when none detected, and switches model', async () => {
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();
  const baseURL = `http://127.0.0.1:${port}/v1`;

  const app = express();
  app.use(express.json());
  registerProviderRoutes(app);

  const apiServer = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const apiPort = apiServer.address().port;

  try {
    // Save with only baseURL + model (name omitted -> auto-derived)
    const saveRes = await fetch(`http://127.0.0.1:${apiPort}/api/provider/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseURL, model: 'custom-default-v1', apiKey: 'local' }),
    });
    const saveData = await saveRes.json();
    assert.equal(saveRes.status, 200);
    assert.equal(saveData.success, true);
    assert.equal(saveData.detectedCount, 0);
    assert.equal(saveData.active.model, 'custom-default-v1');
    const profileId = saveData.active.id;

    // Manually add another model when none were auto-detected
    const addRes = await fetch(
      `http://127.0.0.1:${apiPort}/api/provider/profiles/${encodeURIComponent(profileId)}/models`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'custom-pro-v2', activate: true }),
      },
    );
    const addData = await addRes.json();
    assert.equal(addRes.status, 200);
    assert.equal(addData.active.model, 'custom-pro-v2');
    assert.ok(addData.active.models.includes('custom-default-v1'));
    assert.ok(addData.active.models.includes('custom-pro-v2'));

    // Switch back to the first model on that specific provider
    const switchRes = await fetch(`http://127.0.0.1:${apiPort}/api/provider/profiles/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: profileId, model: 'custom-default-v1' }),
    });
    const switchData = await switchRes.json();
    assert.equal(switchRes.status, 200);
    assert.equal(switchData.active.model, 'custom-default-v1');
  } finally {
    await new Promise((resolve) => apiServer.close(resolve));
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('AgentTeamManager requires a task on creation, preserves model, and matches custom agents', () => {
  const manager = new AgentTeamManager();
  clearInterval(manager.collaborationTimer);

  assert.throws(
    () => manager.createCustomAgent({ name: 'Ghost' }),
    /task or specialty is required/i,
  );

  const marketer = manager.createCustomAgent({
    name: 'Growth',
    task: 'Craft launch marketing campaigns and brand positioning',
    role: 'Growth & Brand Marketing Lead',
    domain: 'Marketing',
    model: 'custom-pro-v2',
  });
  assert.equal(marketer.name, 'SuperGrowth');
  assert.equal(marketer.task, 'Craft launch marketing campaigns and brand positioning');
  assert.equal(marketer.model, 'custom-pro-v2');

  const matched = manager.matchAgentsForMessage('Help me with launch marketing campaigns', 1);
  assert.equal(matched[0].id, marketer.id);
});
