import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

(async () => {
  console.log('--- VERIFYING CLOSED-SOURCE & ANTI-INSPECTION ENCASEMENT ---');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--allow-file-access'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sis_active_model', 'openrouter/auto');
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
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('Supergence') || text.includes('Shield') || text.includes('Closed Source')) {
      console.log('[BROWSER CONSOLE]', text);
    }
  });

  console.log('1. Authenticating session...');
  await page.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'commit' });
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(2500);

  console.log('2. Verifying client anti-inspect shield is active...');
  const isShieldActive = await page.evaluate(() => window.__supergence_shield_active__ === true);
  assert.strictEqual(isShieldActive, true, 'Anti-inspection shield must be active in window');
  console.log('   ✔ Client Anti-Inspect Shield: ACTIVE');

  console.log('3. Verifying DevTools shortcut interception (F12, Ctrl+Shift+I, Ctrl+U)...');
  const shortcutsBlocked = await page.evaluate(() => {
    const f12Event = new KeyboardEvent('keydown', { key: 'F12', keyCode: 123, cancelable: true, bubbles: true });
    window.dispatchEvent(f12Event);

    const inspectEvent = new KeyboardEvent('keydown', { key: 'I', ctrlKey: true, shiftKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(inspectEvent);

    const sourceEvent = new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(sourceEvent);

    return {
      f12: f12Event.defaultPrevented,
      inspect: inspectEvent.defaultPrevented,
      viewSource: sourceEvent.defaultPrevented,
    };
  });

  assert.strictEqual(shortcutsBlocked.f12, true, 'F12 must be blocked');
  assert.strictEqual(shortcutsBlocked.inspect, true, 'Ctrl+Shift+I must be blocked');
  assert.strictEqual(shortcutsBlocked.viewSource, true, 'Ctrl+U must be blocked');
  console.log('   ✔ DevTools Shortcuts: BLOCKED', shortcutsBlocked);

  console.log('4. Verifying contextmenu inspection suppression...');
  const contextMenuBlocked = await page.evaluate(() => {
    const menuEvent = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    document.body.dispatchEvent(menuEvent);
    return menuEvent.defaultPrevented;
  });
  assert.strictEqual(contextMenuBlocked, true, 'Context menu inspection must be blocked on body');
  console.log('   ✔ Context Menu Inspection: BLOCKED');

  console.log('5. Verifying server-side source file disclosure shields from in-page fetch...');
  const shieldResults = await page.evaluate(async () => {
    const endpoints = [
      '/server/index.js',
      '/package.json',
      '/.env',
      '/.git/config',
      '/server/security/code-vault.js',
      '/bin/supergence.mjs',
      '/test.map',
    ];
    const results = {};
    for (const ep of endpoints) {
      try {
        const res = await fetch(ep);
        results[ep] = res.status;
      } catch (err) {
        results[ep] = err.message;
      }
    }
    return results;
  });

  for (const [ep, status] of Object.entries(shieldResults)) {
    assert.strictEqual(status, 403, `Endpoint ${ep} must return 403 Forbidden to client requests`);
    console.log(`   ✔ ${ep} -> 403 Forbidden`);
  }

  console.log('6. Verifying allowed client assets load normally...');
  const scriptStatus = await page.evaluate(async () => {
    const res = await fetch('/scripts/workspace-controller.js');
    return res.status;
  });
  assert.strictEqual(scriptStatus, 200, 'Legitimate client scripts must return 200');
  console.log('   ✔ /scripts/workspace-controller.js -> 200 OK');

  console.log('7. Taking verification screenshot...');
  await page.screenshot({ path: 'test-results/verify-closed-source.png' });
  console.log('   ✔ Screenshot saved to test-results/verify-closed-source.png');

  await browser.close();
  console.log('\n✨ ALL CLOSED-SOURCE & ANTI-INSPECTION CHECKS PASSED PERFECTLY!\n');
  process.exit(0);
})().catch((err) => {
  console.error('\n✖ BROWSER TEST FAILED:', err);
  process.exit(1);
});
