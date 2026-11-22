import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const port = process.env.PORT || '3009';
const baseURL = process.env.SIS_BASE_URL || `http://localhost:${port}`;
console.log(`[Test] Launching Chrome against ${baseURL}...`);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });

const pageErrors = [];
page.on('pageerror', (err) => pageErrors.push(err.message));

try {
  // 1. Verify /installer route returns 200
  console.log('[Test] Navigating to /installer...');
  const resInstaller = await page.goto(`${baseURL}/installer`, { waitUntil: 'domcontentloaded' });
  assert.equal(resInstaller.status(), 200, '/installer must return HTTP 200');

  const title = await page.title();
  assert.match(title, /Download Supergence/i, 'Title should state Download Supergence');

  // 2. Verify /download alias route returns 200
  console.log('[Test] Navigating to /download...');
  const resDownload = await page.goto(`${baseURL}/download`, { waitUntil: 'domcontentloaded' });
  assert.equal(resDownload.status(), 200, '/download must return HTTP 200');

  // 3. Verify Detected Platform card is displayed
  const detectedCard = page.locator('#detected-card');
  assert.equal(await detectedCard.isVisible(), true, 'Detected card must be visible');

  const detectedTitle = await page.locator('#detected-title').innerText();
  console.log(`[Test] Detected Platform Title: "${detectedTitle}"`);
  assert.ok(detectedTitle.length > 0, 'Detected title must not be empty');

  // 4. Verify all 4 tabs exist
  const tabs = page.locator('.tab-btn');
  assert.equal(await tabs.count(), 4, 'Must have 4 OS tabs (Windows, macOS, Linux, Universal CLI)');

  // 5. Test Tab Switching
  console.log('[Test] Testing tab switching to macOS...');
  await page.click('#tab-macos');
  assert.equal(await page.locator('#panel-macos').isVisible(), true, 'macOS panel must be visible');
  assert.equal(await page.locator('#panel-windows').isVisible(), false, 'Windows panel must be hidden');

  console.log('[Test] Testing tab switching to Linux...');
  await page.click('#tab-linux');
  assert.equal(await page.locator('#panel-linux').isVisible(), true, 'Linux panel must be visible');
  assert.equal(await page.locator('#panel-macos').isVisible(), false, 'macOS panel must be hidden');

  console.log('[Test] Testing tab switching to CLI...');
  await page.click('#tab-cli');
  assert.equal(await page.locator('#panel-cli').isVisible(), true, 'CLI panel must be visible');
  assert.equal(await page.locator('#panel-linux').isVisible(), false, 'Linux panel must be hidden');

  console.log('[Test] Testing tab switching back to Windows...');
  await page.click('#tab-windows');
  assert.equal(await page.locator('#panel-windows').isVisible(), true, 'Windows panel must be visible');

  // 6. Verify copy snippet interaction
  const copyBtns = page.locator('.copy-btn');
  assert.ok((await copyBtns.count()) > 0, 'Copy buttons must exist');
  await copyBtns.first().click();
  const copiedText = await copyBtns.first().innerText();
  assert.match(copiedText, /Copied!/i, 'Button should update to Copied!');

  // 7. Verify all critical download links are well-formed
  const links = await page.$$eval('a[href]', (els) => els.map((el) => el.getAttribute('href')));
  const hasReleaseSetup = links.some((h) => h.includes('Supergence') && (h.includes('.exe') || h.includes('.dmg') || h.includes('.AppImage')));
  assert.ok(hasReleaseSetup, 'Must contain installer binary links');

  // 8. Verify no uncaught console errors
  assert.equal(pageErrors.length, 0, `Page should have 0 uncaught errors: ${pageErrors.join(', ')}`);

  console.log('[Test] All installer page assertions passed successfully!');
} finally {
  await browser.close();
}
