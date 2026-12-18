import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright-core';

const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SECRET = 'a'.repeat(64);

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server/index.js'], {
      env: {
        ...process.env,
        PORT: String(PORT),
        SIS_SESSION_SECRET: SECRET,
        NODE_ENV: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Server failed to start within 20s.\n${output}`));
    }, 20000);

    const onData = (chunk) => {
      output += chunk.toString();
      if (output.includes(`127.0.0.1:${PORT}`) || output.includes(`localhost:${PORT}`) || output.includes(`:${PORT}`)) {
        clearTimeout(timer);
        resolve(child);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}).\n${output}`));
    });
  });
}

const server = await startServer();
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    // Stub speechSynthesis in headless Chrome so playback state & cancellation are deterministic
    const listeners = new Set();
    let currentUtterance = null;
    window.speechSynthesis = {
      speaking: false,
      getVoices: () => [
        { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
        { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US', localService: false },
      ],
      cancel() {
        this.speaking = false;
        if (currentUtterance) {
          const u = currentUtterance;
          currentUtterance = null;
          try {
            u.onerror?.({ error: 'canceled' });
          } catch {}
        }
      },
      speak(u) {
        this.speaking = true;
        currentUtterance = u;
        listeners.add(u);
        setTimeout(() => {
          if (currentUtterance === u) {
            currentUtterance = null;
            this.speaking = false;
            try {
              u.onend?.();
            } catch {}
          }
        }, 450);
      },
    };
  });

  // Pair session cookie
  await context.request.get(`${BASE_URL}/__session?token=${SECRET}`, { maxRedirects: 0 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const res = await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  assert.equal(res.status(), 200);

  await page.waitForFunction(() => typeof window.SupergenceLiquidGlass?.switchMode === 'function');

  // Switch to Voice mode
  await page.click('#sgModeVoiceBtn');
  await page.locator('#sgVoiceStage').waitFor({ state: 'visible' });
  await page.waitForFunction(() => Boolean(window.SupergenceLiquidGlass.getVoiceSessionState()?.voiceSessionId));

  const convId = await page.evaluate(() => {
    window.__activeWorkspaceConvId = 'conv-e2e-voice-1';
    return window.__activeWorkspaceConvId;
  });

  // Start two independent fixture jobs
  const startTasksRes = await page.evaluate(async (cid) => {
    const r1 = await fetch('/api/sis/tasks/fixture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: cid, title: 'Index workspace docs', resourceKey: 'res:docs', durationMs: 2500, steps: 5 }),
    });
    const r2 = await fetch('/api/sis/tasks/fixture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: cid, title: 'Audit build scripts', resourceKey: 'res:build', durationMs: 2500, steps: 5, recordPartialEffectAtStep: 1 }),
    });
    await window.SupergenceLiquidGlass.refreshVoiceTasks();
    return [await r1.json(), await r2.json()];
  }, convId);

  assert.equal(startTasksRes[0].success, true);
  assert.equal(startTasksRes[1].success, true);

  await page.waitForFunction(
    () => document.getElementById('sgVoiceIndWorking')?.dataset.active === 'true',
  );
  const trayRows = await page.locator('#sgVoiceTaskTray .sg-voice-task-row').count();
  assert.equal(trayRows, 2);

  // Ask "How's task one going?" while both are active — must answer without waiting for jobs to finish
  const tStatus0 = performance.now();
  await page.evaluate(() => window.SupergenceLiquidGlass.handleVoiceSubmission("How's task one going?", 'turn-status-1'));
  await page.waitForFunction(
    () => document.getElementById('sgVoiceIndSpeaking')?.dataset.active === 'true',
  );
  const statusAckMs = Math.round(performance.now() - tStatus0);
  const statusText = await page.locator('#sgVoiceTranscript').textContent();
  assert.ok(statusText.includes('Task 1'), `Expected Task 1 status in transcript, got: ${statusText}`);
  assert.ok(statusAckMs < 2000, `Status should answer immediately, took ${statusAckMs}ms`);

  // Interrupt playback with "Stop task two"
  const tInterrupt0 = performance.now();
  await page.evaluate(() => {
    window.SupergenceLiquidGlass.interruptPlayback('user-speech');
    return window.SupergenceLiquidGlass.handleVoiceSubmission('Stop task two', 'turn-stop-2');
  });
  const interruptAckMs = Math.round(performance.now() - tInterrupt0);

  // Wait for Task 1 to succeed while Task 2 is canceled
  await page.waitForFunction(async () => {
    const r = await fetch('/api/sis/tasks?conversationId=conv-e2e-voice-1');
    const d = await r.json();
    const t1 = d.tasks.find((t) => t.ordinal === 1);
    const t2 = d.tasks.find((t) => t.ordinal === 2);
    return t1?.status === 'succeeded' && t2?.status === 'canceled';
  });

  // Test Voice: Natural preset toggle & Mute TTS toggle
  await page.click('#sgVoicePresetBtn');
  const presetLabel = await page.locator('#sgVoicePresetBtn').textContent();
  assert.equal(presetLabel?.trim(), 'Voice: Natural');

  await page.click('#sgVoiceMuteTtsBtn');
  const muteLabel = await page.locator('#sgVoiceMuteTtsBtn').textContent();
  assert.equal(muteLabel?.trim(), 'Audio Muted');

  // Verify 390px mobile viewport has no horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  assert.equal(overflow, false, 'Voice stage should not overflow horizontally at 390px');

  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  console.log(
    JSON.stringify({
      ok: true,
      statusAckMs,
      interruptAckMs,
      trayRows,
      presetLabel: presetLabel?.trim(),
      muteLabel: muteLabel?.trim(),
      mobileOverflow: overflow,
    }),
  );
} finally {
  await browser.close();
  server.kill();
}
