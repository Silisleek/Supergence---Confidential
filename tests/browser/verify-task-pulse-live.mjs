import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

const results = {};
function check(name, cond, got) {
  results[name] = cond ? 'PASS' : { FAIL: got };
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${name}${cond ? '' : ' => ' + JSON.stringify(got)}`);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sis_active_model', 'deepseek-v4.1-flash-free');
    localStorage.removeItem('sis_workspace_conv');
    localStorage.removeItem('sis_active_conversation_id');
    localStorage.removeItem('sis_last_active_conv');
    localStorage.removeItem('taskPulse.min.v1');
    localStorage.removeItem('taskPulse.visible.v1');
    localStorage.removeItem('taskPulse.pos.v1');
    localStorage.removeItem('taskPulse.priorSamples.v1');
  });

  await context.addCookies([
    {
      name: 'sis_sleek_identity',
      value: identity,
      url: origin,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const text = m.text();
      const loc = m.location()?.url || '';
      if (text.includes('favicon') || loc.includes('/api/conversations/') || text.includes('404')) return;
      errors.push(`console: ${text}`);
    }
  });

  console.log('1. Navigating to session authentication...');
  await page.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });

  console.log('2. Navigating to main app...');
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  // Assert floating layer exists
  const floatingLayer = await page.$('#sisFloatingLayer');
  check('floating layer exists in DOM', !!floatingLayer);

  // Assert legacy clutter widgets are completely absent
  const legacyClutter = await page.$$(
    '#superlink-direct-chat, #sgVitals, #sgMemory, #sgTeam, #sis_command_deck, #mbOsCard'
  );
  check('legacy clutter widgets completely absent', legacyClutter.length === 0, legacyClutter.length);

  // Assert Task Pulse widget is mounted and visible
  const tp = await page.waitForSelector('#task-pulse', { timeout: 8000 });
  check('Task Pulse mounted in DOM', !!tp);

  const isVisible = await page.evaluate(() => {
    const el = document.getElementById('task-pulse');
    return el && el.style.display !== 'none' && window.getComputedStyle(el).display !== 'none';
  });
  check('Task Pulse visible by default', isVisible);

  await fs.mkdir('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/task-pulse-live-mounted.png' });

  // 3. Test Toggle via Island Button
  console.log('3. Testing toggle button in top action dock...');
  const toggleBtn = await page.$('#sgTaskPulseToggleBtn');
  check('toggle button #sgTaskPulseToggleBtn exists in dock', !!toggleBtn);

  if (toggleBtn) {
    await toggleBtn.click();
    await page.waitForTimeout(200);

    const hiddenAfterClick = await page.evaluate(() => {
      const el = document.getElementById('task-pulse');
      return el && el.style.display === 'none';
    });
    check('Task Pulse hidden after dock button toggle', hiddenAfterClick);

    const launcherVisible = await page.evaluate(() => {
      const l = document.getElementById('tp-toggle-launcher');
      return l && l.style.display !== 'none';
    });
    check('Launcher pill visible when hidden', launcherVisible);

    await page.screenshot({ path: 'test-results/task-pulse-live-toggled.png' });

    // Click launcher pill to restore
    await page.click('#tp-toggle-launcher');
    await page.waitForTimeout(200);

    const restoredAfterLauncher = await page.evaluate(() => {
      const el = document.getElementById('task-pulse');
      return el && el.style.display !== 'none';
    });
    check('Task Pulse restored after clicking launcher pill', restoredAfterLauncher);
  }

  // 4. Test Alt+P Hotkey toggle
  console.log('4. Testing Alt+P keyboard shortcut...');
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', altKey: true, bubbles: true }));
  });
  await page.waitForTimeout(250);

  const hiddenByHotkey = await page.evaluate(() => document.getElementById('task-pulse')?.style.display === 'none');
  check('Task Pulse hidden by Alt+P', hiddenByHotkey, hiddenByHotkey);

  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', altKey: true, bubbles: true }));
  });
  await page.waitForTimeout(250);

  const restoredByHotkey = await page.evaluate(() => document.getElementById('task-pulse')?.style.display !== 'none');
  check('Task Pulse restored by Alt+P', restoredByHotkey, restoredByHotkey);

  // 5. Test real tool event driving and ETA computation in Turn 1
  console.log('5. Testing tool tracking in Turn 1...');
  await page.evaluate(() => {
    window.TaskPulseInstance?.simulate({ phase: 'call', id: 'c1', tool: 'read_file', agentId: 'a1' });
  });
  await page.waitForTimeout(250);

  const dotState = await page.getAttribute('#task-pulse .tp-dot', 'data-state');
  check('Dot turns busy on tool call', dotState === 'busy', dotState);

  await page.evaluate(() => {
    window.TaskPulseInstance?.simulate({
      phase: 'result',
      id: 'c1',
      tool: 'read_file',
      agentId: 'a1',
      durationMs: 3000,
      status: 'RESOLVED',
    });
    window.TaskPulseInstance?.simulate({ phase: 'call', id: 'c2', tool: 'run_command', agentId: 'a1' });
    window.TaskPulseInstance?.simulate({
      phase: 'result',
      id: 'c2',
      tool: 'run_command',
      agentId: 'a1',
      durationMs: 5000,
      status: 'RESOLVED',
    });
    window.TaskPulseInstance?.model?.setStepCounter(2, 6);
    window.TaskPulseInstance?.paint();
  });
  await page.waitForTimeout(250);

  const etaTurn1 = await page.innerText('#task-pulse .tp-eta-num');
  const barTextTurn1 = await page.innerText('#task-pulse .tp-bar-text');
  // 2 done (3s + 5s = avg 4s), 4 left => 4 * 4s = ~16s
  check('Turn 1 ETA computed from measured steps', etaTurn1 === '~16s', etaTurn1);
  check('Step progress reflects ceiling', /2 of 6 steps/.test(barTextTurn1), barTextTurn1);

  // Turn 1 finishes
  console.log('6. Finishing Turn 1 and verifying sample archiving...');
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('workspace-turn-finish', { detail: { status: 'completed' } }));
  });
  await page.waitForTimeout(200);

  const priorSaved = await page.evaluate(() => {
    const raw = localStorage.getItem('taskPulse.priorSamples.v1');
    return raw ? JSON.parse(raw) : [];
  });
  check('Prior samples archived to localStorage', priorSaved.length === 2 && priorSaved[0] === 3000 && priorSaved[1] === 5000, priorSaved);

  // 7. Test Turn 2 Learning
  console.log('7. Starting Turn 2: checking prior-turn learning on step 0...');
  await page.evaluate(() => {
    // Start Turn 2
    window.TaskPulseInstance?.model?.beginTask('Thinking about follow-up…');
    window.TaskPulseInstance?.model?.setStepCounter(1, 5); // 4 remaining
    window.TaskPulseInstance?.paint();
  });
  await page.waitForTimeout(250);

  const etaTurn2 = await page.innerText('#task-pulse .tp-eta-num');
  const basisTurn2 = await page.innerText('#task-pulse .tp-eta-basis');
  // Turn 2 has 0 finished steps, 4 remaining, prior avg = 4s => 4 * 4s = ~16s
  check('Turn 2 ETA is NOT an em dash', etaTurn2 !== '—', etaTurn2);
  check('Turn 2 ETA learned from prior turns', etaTurn2 === '~16s', etaTurn2);
  check('Basis honestly discloses learned prior turns', /learned avg 4\.0s\/step from \d+ prior step/.test(basisTurn2), basisTurn2);

  await page.screenshot({ path: 'test-results/task-pulse-learned-turn2.png' });

  // 8. Test Agent Self-Modification API
  console.log('8. Testing agent UI element creation via /api/ui/widget...');
  const widgetInjectRes = await page.evaluate(async () => {
    const res = await fetch('/api/ui/widget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'test_agent_badge',
        title: 'Agent Status Badge',
        target: '#sisFloatingLayer',
        html: '<div id="testAgentBadge" style="position:fixed;top:80px;right:20px;padding:6px 12px;background:#0d1117;color:#58a6ff;border:1px solid #30363d;border-radius:6px;font-size:12px;">Active Agent Badge</div>',
        css: '#testAgentBadge { font-weight: 600; }',
      }),
    });
    return res.json();
  });
  check('POST /api/ui/widget succeeds without 401', widgetInjectRes && widgetInjectRes.success === true, widgetInjectRes);

  await page.waitForTimeout(300);
  const injectedBadge = await page.$('#testAgentBadge');
  check('Injected widget mounted successfully in floating layer', !!injectedBadge);

  check('No page or console runtime errors', errors.length === 0, errors);

  await browser.close();

  const failed = Object.entries(results).filter(([, v]) => v !== 'PASS');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`SUMMARY: ${Object.keys(results).length - failed.length}/${Object.keys(results).length} PASS`);
  console.log('═══════════════════════════════════════════════════════════');
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  console.error('VERIFICATION FATAL ERROR:', err);
  process.exit(2);
});
