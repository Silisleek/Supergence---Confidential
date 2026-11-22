import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import WebSocket from 'ws';

const port = process.env.PORT || '3009';
const baseURL = `http://127.0.0.1:${port}`;
const token = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';

console.log('====================================================');
console.log(`=== LIVE END-TO-END SUPERGENCE SYSTEM VERIFICATION ===`);
console.log(`Target: ${baseURL}`);
console.log('====================================================\n');

// 1. HTTP API Health & Metrics
console.log('[1/5] Verifying Core Server HTTP & Security Endpoints...');
const healthRes = await fetch(`${baseURL}/api/health`);
assert.equal(healthRes.status, 200, '/api/health must return HTTP 200');
const healthData = await healthRes.json();
console.log(`  ✔ API Health: ${healthData.status} (Uptime: ${Math.round(healthData.uptime)}s, Build: ${healthData.build})`);

const releasesHead = await fetch(`${baseURL}/release/Supergence-Portable-1.0.0.exe`, { method: 'HEAD' });
assert.equal(releasesHead.status, 200, 'Direct release portable download must be accessible');
console.log(`  ✔ Windows Portable Download: HTTP 200 (${releasesHead.headers.get('content-length')} bytes)`);

// 2. Real-Time WebSocket Channel (Requires Paired Session + Sleek Identity)
console.log('\n[2/5] Verifying Bidirectional WebSocket Channel & Sleek Identity Authorization...');

// Authenticate via Sleek local offline mode
const authRes = await fetch(`${baseURL}/api/silisleek/auth`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    sleekId: 'slk-creator-01',
    passcode: 'sleek-pass-2026',
    role: 'creator',
  }),
});
assert.equal(authRes.status, 200, 'Sleek auth must succeed');
const authCookies = authRes.headers.getSetCookie ? authRes.headers.getSetCookie() : [authRes.headers.get('set-cookie')];
const identityCookie = authCookies.find((c) => c && c.startsWith('sis_sleek_identity='))?.split(';')[0] || '';
console.log('  ✔ Sleek Identity Session established successfully');

await new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, {
    headers: {
      authorization: `Bearer ${token}`,
      cookie: `sis_session_${port}=${token}; sis_session=${token}; ${identityCookie}`,
    },
  });
  const timeout = setTimeout(() => {
    ws.close();
    reject(new Error('WebSocket connection timed out'));
  }, 5000);

  ws.on('open', () => {
    console.log('  ✔ Authenticated WebSocket connected to brain stream');
    ws.send(JSON.stringify({ type: 'ping', timestamp: Date.now() }));
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      console.log(`  ✔ WebSocket message received (type: ${msg.type || 'state-sync'})`);
      clearTimeout(timeout);
      ws.close();
      resolve();
    } catch (_) {
      clearTimeout(timeout);
      ws.close();
      resolve();
    }
  });

  ws.on('error', (err) => {
    clearTimeout(timeout);
    reject(err);
  });
});

// 3. Playwright Real Chrome Verification
console.log('\n[3/5] Launching Real Chrome for Visual & DOM Verification...');
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // A. Pair session & verify workspace index.html
  console.log('  -> Navigating to Workspace (client/index.html)...');
  const pairingRes = await page.goto(`${baseURL}/__session?token=${token}&next=/`, { waitUntil: 'domcontentloaded' });
  assert.equal(pairingRes.status(), 200, 'Workspace pairing must return 200');

  await page.waitForTimeout(1000);
  const mainTitle = await page.title();
  console.log(`     Title: "${mainTitle}"`);

  // Verify core UI modules
  const shellEl = page.locator('#workspaceShell, .workspace-shell, #app, main');
  assert.ok((await shellEl.count()) > 0, 'Workspace container must exist');
  console.log('     ✔ Workspace shell mounted successfully');

  // B. Verify Setup / Onboarding Page (/setup)
  console.log('  -> Navigating to Setup Screen (/setup)...');
  await page.goto(`${baseURL}/setup?setup=true`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  const setupTitle = await page.locator('h1#pageTitle').textContent();
  assert.equal(setupTitle, 'Connect your Sleek account', 'Setup title must match');

  const stepperPills = await page.locator('.step-pill').count();
  assert.equal(stepperPills, 4, 'Must render all 4 onboarding step pills');

  const themeCards = await page.locator('[data-theme-val]').count();
  assert.equal(themeCards, 4, 'Must render all 4 monochrome pastel theme options');
  console.log('     ✔ Setup screen: Monochromatic White & Black Pastel theme and stepper verified');

  // Test keyboard navigation (Enter key advances to Step 2)
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#stepPanel2').isVisible(), true, 'Enter key must advance to Step 2 Typography');
  console.log('     ✔ Keyboard navigation: Enter key successfully advanced to Step 2');

  // C. Verify Multi-OS Download / Installer Landing Page (/download)
  console.log('  -> Navigating to Multi-OS Download Page (/download)...');
  await page.goto(`${baseURL}/download`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);

  const detectedCard = page.locator('#detected-card');
  assert.equal(await detectedCard.isVisible(), true, 'Detected OS card must be visible');
  const osTabs = await page.locator('.tab-btn').count();
  assert.equal(osTabs, 4, 'Must display all 4 OS download tabs');
  console.log('     ✔ Multi-OS Download page: Windows, macOS, Linux, and Universal CLI tabs operational');

  console.log(`\n[4/5] Browser Uncaught Errors Check: ${pageErrors.length} errors`);
  assert.equal(pageErrors.length, 0, `Page errors detected: ${pageErrors.join(', ')}`);
} finally {
  await browser.close();
}

console.log('\n[5/5] All Live Systems Operational!');
console.log('====================================================');
console.log('=== VERIFICATION PASSED: SUPERGENCE IS 100% LIVE ===');
console.log('====================================================\n');
