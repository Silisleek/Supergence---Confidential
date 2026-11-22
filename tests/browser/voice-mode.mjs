import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { authenticateFixture, startIdentityFixture } from './identity-fixture.mjs';

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'supergence-voice-test-'));
const identity = await startIdentityFixture();
const secret = randomBytes(32).toString('hex');
const reserve = http.createServer();
await new Promise((resolve) => reserve.listen(0, '127.0.0.1', resolve));
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const backend = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    PORT: String(port),
    SIS_DATA_DIR: path.join(directory, 'data'),
    SIS_WORKSPACE_DIR: path.join(directory, 'workspace'),
    SIS_SESSION_SECRET: secret,
    SILISLEEK_ORIGIN: identity.origin,
    ENABLE_AREM_SLEEP: 'false',
    ENABLE_BACKGROUND_LLM_LOOPS: 'false',
  },
});
let logs = '';
for (const stream of [backend.stdout, backend.stderr])
  stream.on('data', (chunk) => {
    logs += chunk;
  });
let browser;
try {
  const deadline = Date.now() + 120000;
  while (
    !(await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(2000) }).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (backend.exitCode !== null || Date.now() > deadline)
      throw new Error(`Isolated server did not start: ${logs.slice(-1500)}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const firstRunContext = await browser.newContext();
  const firstRunPage = await firstRunContext.newPage();
  await firstRunPage.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });
  await firstRunPage.waitForURL('**/sleek-login');
  await firstRunPage.locator('#btnNext1').click();
  await firstRunPage.locator('#btnNext2').click();
  await firstRunPage.locator('#setupBaseUrl').fill('http://127.0.0.1:9999/v1');
  await firstRunPage.locator('#setupModel').fill('fixture');
  await firstRunPage.locator('#btnTestSetupModel').click();
  await firstRunPage
    .getByText('Connect your Sleek account first, then test in model settings.')
    .waitFor();
  await firstRunPage.locator('#btnNext3').click();
  await firstRunPage.route(
    '**/api/silisleek/auth',
    (route) =>
      route.fulfill({
        status: 503,
        json: { message: '<img src=x onerror=alert(1)>' },
      }),
    { times: 1 },
  );
  await firstRunPage.locator('#btnConnectBrowser').click();
  await firstRunPage.getByText('<img src=x onerror=alert(1)>', { exact: true }).waitFor();
  assert.equal(await firstRunPage.locator('#statusBanner img').count(), 0);
  await firstRunPage.locator('#btnConnectBrowser').click();
  await firstRunPage.locator('#btnEnterWorkspace').waitFor({ state: 'visible', timeout: 60000 });
  assert.equal(
    (await (await firstRunContext.request.get(`${origin}/api/silisleek/session`)).json())
      .authenticated,
    true,
  );
  const providerStatus = await (
    await firstRunContext.request.get(`${origin}/api/provider/status`)
  ).json();
  assert.equal(providerStatus.model, 'fixture');
  await firstRunContext.close();
  const loginContext = await browser.newContext();
  await loginContext.addInitScript(() => localStorage.setItem('sis_setup_completed', 'true'));
  const loginPage = await loginContext.newPage();
  await loginPage.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });
  await loginPage.waitForURL('**/sleek-login');
  await loginPage.locator('#btnConnectBrowser').waitFor({ state: 'visible' });
  await loginPage.locator('#btnConnectBrowser').click();
  await loginPage.locator('#btnEnterWorkspace').waitFor({ state: 'visible', timeout: 60000 });
  assert.equal(
    (await (await loginContext.request.get(`${origin}/api/silisleek/session`)).json())
      .authenticated,
    true,
  );
  await loginContext.close();
  const context = await browser.newContext({
    permissions: ['microphone'],
    viewport: { width: 1280, height: 900 },
  });
  const unauthenticated = await context.request.get(`${origin}/api/conversations`);
  assert.equal(unauthenticated.status(), 401);
  assert.equal((await context.request.get(`${origin}/api/silisleek/session`)).status(), 200);
  const bypass = await context.request.post(`${origin}/api/silisleek/auth`, {
    headers: { authorization: `Bearer ${secret}` },
    data: { local: true },
  });
  assert.equal(bypass.status(), 400);
  await authenticateFixture(context, origin, secret);
  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    window.sisVoiceInstances = [];
    window.SpeechRecognition = class {
      constructor() {
        window.sisVoiceInstances.push(this);
      }
      start() {
        queueMicrotask(() => this.onstart?.());
      }
      abort() {}
    };
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        speak(utterance) {
          window.sisVoiceUtterance = utterance;
          queueMicrotask(() => utterance.onstart?.());
        },
      },
      configurable: true,
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let resolveRequest;
  const requestArrived = new Promise((resolve) => {
    resolveRequest = resolve;
  });
  let reply;
  let resolveSecond;
  const secondArrived = new Promise((resolve) => {
    resolveSecond = resolve;
  });
  let requestCount = 0;
  await page.route('**/api/sis/unified-turn', async (route) => {
    reply = route;
    requestCount++;
    if (requestCount === 1) resolveRequest();
    else resolveSecond();
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => window.__sisWorkspaceReady && document.querySelector('#sgModeVoiceBtn'),
  );
  try {
    await page.locator('#sgModeVoiceBtn').click();
  } catch (error) {
    await fs.mkdir('test-results/voice-mode', { recursive: true });
    await page.screenshot({
      path: 'test-results/voice-mode/click-failure.png',
      animations: 'disabled',
    });
    throw error;
  }
  await page.locator('#sgVoiceState').getByText('Listening', { exact: true }).waitFor();
  await page.evaluate(() => {
    const recognition = window.sisVoiceInstances.at(-1);
    recognition.onerror({ error: 'no-speech' });
    recognition.onend();
  });
  await page.waitForFunction(
    () =>
      window.sisVoiceInstances.length === 2 &&
      document.querySelector('#sgVoiceState')?.textContent === 'Listening',
  );
  await page.evaluate(() => {
    const result = Object.assign([{ transcript: 'Check the project' }], { isFinal: true });
    window.sisVoiceInstances.at(-1).onresult({ resultIndex: 0, results: [result] });
  });
  await requestArrived;
  assert.equal(await page.locator('#sgVoiceState').innerText(), 'Thinking');
  await reply.fulfill({ json: { success: true, response: 'The project is ready.' } });
  await page.waitForFunction(() => !!window.sisVoiceUtterance);
  assert.equal(await page.locator('#sgVoiceState').innerText(), 'Speaking');
  await page.evaluate(() => window.sisVoiceUtterance.onerror({ error: 'audio-busy' }));
  await page.getByText('Spoken audio unavailable', { exact: true }).waitFor();
  assert.match(await page.locator('#sgVoiceTranscript').innerText(), /The project is ready/);
  await page.locator('#sgVoiceMicBtn').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  await page.evaluate(() => {
    window.voiceLoadedConversation = null;
    window.loadWorkspaceConversation = async (id) => {
      window.voiceLoadedConversation = id;
    };
    const result = Object.assign([{ transcript: 'One more question' }], { isFinal: true });
    window.sisVoiceInstances.at(-1).onresult({ resultIndex: 0, results: [result] });
  });
  await secondArrived;
  await page.locator('#sgVoiceSwitchChatBtn').click();
  assert.equal(await page.locator('#sgModeChatBtn').getAttribute('aria-pressed'), 'true');
  await reply.fulfill({ json: { success: true, response: 'Finished while in chat.' } });
  await page
    .waitForFunction(
      () => window.voiceLoadedConversation === window.__activeWorkspaceConvId,
      null,
      { timeout: 15000 },
    )
    .catch(async (error) => {
      console.error(
        'Voice conversation state:',
        await page.evaluate(() => ({
          loaded: window.voiceLoadedConversation,
          active: window.__activeWorkspaceConvId,
          mode: document.querySelector('#sgModeChatBtn')?.getAttribute('aria-pressed'),
        })),
      );
      throw error;
    });
  assert.deepEqual(errors, []);
  console.log(
    'Chrome voice checks passed: recognition restart, request, speech error, retry, and return to chat.',
  );
} finally {
  await browser?.close();
  if (backend.exitCode === null) {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill.exe', ['/pid', String(backend.pid), '/t', '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      await once(killer, 'exit');
    } else {
      backend.kill('SIGTERM');
      await once(backend, 'exit');
    }
  }
  await fs.rm(directory, { recursive: true, force: true });
  await identity.close();
}
