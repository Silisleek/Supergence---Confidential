import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { _electron as electron } from 'playwright-core';
import { testWindow } from './live-test-window.mjs';

const capturedRequests = [];

const mockModelServer = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404);
    res.end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  capturedRequests.push(body);

  const userMsg = body.messages?.find((m) => m.role === 'user');
  const textPart = Array.isArray(userMsg?.content)
    ? userMsg.content.find((p) => p.type === 'text')?.text || ''
    : String(userMsg?.content || '');
  const hasImage =
    Array.isArray(userMsg?.content) &&
    userMsg.content.some(
      (p) =>
        p.type === 'image_url' &&
        String(p.image_url?.url || '').startsWith('data:image/jpeg;base64,'),
    );

  const parsed = JSON.parse(textPart);
  const controls = parsed.controls || [];

  let reply;
  const projectCtrl = controls.find((c) => c.name === 'Project' && c.verb === 'Fill');
  const checkCtrl = controls.find((c) => c.name === 'Show details' && c.verb === 'Check');
  if (hasImage && projectCtrl) {
    // Return the visual clue requested in the prompt (from the test window's pixels)
    const clueMatch = String(parsed.request || '').match(/CLUE:([A-Z]+ \d+)/);
    const clueText = clueMatch ? clueMatch[1] : 'BLUE 1234';
    reply = JSON.stringify({ control: projectCtrl.id, text: clueText });
  } else {
    assert.ok(checkCtrl, 'Expected Check Show details control in model payload');
    reply = JSON.stringify({ control: checkCtrl.id });
  }

  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(
    JSON.stringify({
      choices: [{ message: { content: reply } }],
    }),
  );
});

await new Promise((resolve) => mockModelServer.listen(0, '127.0.0.1', resolve));
const { port } = mockModelServer.address();
const tmp = await mkdtemp(path.join(os.tmpdir(), 'supergence-vision-'));

const env = {
  ...process.env,
  SIS_LIVE_CONTROL: '1',
  SIS_ISOLATED_DESKTOP_TEST: '1',
  SIS_USER_DATA_DIR: path.join(tmp, 'user'),
  SIS_DATA_DIR: path.join(tmp, 'data'),
  SIS_WORKSPACE_DIR: path.join(tmp, 'workspace'),
  BASE_URL: `http://127.0.0.1:${port}/v1`,
  DEFAULT_MODEL: 'loopback-vision-model',
  API_KEY: 'loopback-test-key',
};
delete env.ELECTRON_RUN_AS_NODE;

const app = await electron.launch({ args: ['.', '--legacy-live'], env, timeout: 90000 });
let form;

try {
  await app.context().addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
  });

  const page =
    app.windows().find((p) => p.url().startsWith('http://127.0.0.1:')) ||
    (await app.waitForEvent('window', {
      predicate: async (p) => {
        try {
          await p.locator('#sgLiveButton').waitFor({ state: 'attached', timeout: 80000 });
          return true;
        } catch {
          return false;
        }
      },
      timeout: 95000,
    }));

  await page.waitForFunction(() => window.__sisWorkspaceReady === true, null, { timeout: 60000 });
  const opening = app.waitForEvent('window', { timeout: 15000 });
  await page.locator('#sgLiveButton').click();
  const bar = await opening;
  bar.setDefaultTimeout(15000);

  const item = (id) => bar.locator('#' + id);
  const exact = (name) => bar.getByText(name, { exact: true });
  const press = async (el) => {
    await el.waitFor();
    await el.press('Enter');
  };

  await item('instruction').waitFor();
  form = await testWindow();

  await press(item('pick'));
  await press(exact(form.title));
  await item('pick').filter({ hasText: form.title }).waitFor();

  await item('instruction').fill(`Fill Project with CLUE:${form.clue} and check Show details`);
  await item('instruction').press('Enter');
  async function share(expectedCount) {
    await press(exact('Preview on device'));
    await exact('Send with image once').waitFor();
    assert.equal(capturedRequests.length, expectedCount);
    await press(exact('Send with image once'));
  }
  await share(0);

  await item('allow').waitFor({ timeout: 30000 });
  await item('allowNext').waitFor();
  assert.equal(await item('action').textContent(), 'Fill “Project”');
  assert.equal(await item('content').textContent(), form.clue);

  await press(item('allowNext'));
  await form.expect('typed=True');
  await share(1);

  await item('allow').waitFor({ timeout: 30000 });
  assert.equal(await item('action').textContent(), 'Check “Show details”');

  await press(item('allow'));
  await item('stop').waitFor({ state: 'hidden', timeout: 30000 });
  const checkMsg = await item('message').textContent();
  assert.ok(checkMsg.startsWith('Verified'), `Expected Verified, got: ${checkMsg}`);
  await form.expect('checked=True');

  assert.equal(capturedRequests.length, 2);
  console.log(
    JSON.stringify({
      ok: true,
      requestsSentToModel: capturedRequests.length,
      imageAttachedInBothSteps: capturedRequests.every((r) => Array.isArray(r.messages[1].content)),
      approvedSharingForEachStep: true,
    }),
  );

  const closing = bar.waitForEvent('close');
  await item('end')
    .click()
    .catch(() => {});
  await closing;
} finally {
  if (form) await form.close();
  await app.close();
  mockModelServer.close();
}
