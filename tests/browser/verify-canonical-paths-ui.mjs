import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

(async () => {
  console.log('--- VERIFYING CANONICAL FILESYSTEM PATHS & WORKSPACES UI ---');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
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
    {
      name: 'sis_session_3009',
      value: secret,
      url: origin,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);

  const page = await context.newPage();

  console.log('1. Navigating to main workspace...');
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);

  console.log('2. Opening settings modal on paths tab...');
  await page.evaluate(() => {
    if (window.openStylesWindow) {
      window.openStylesWindow('paths');
    }
  });

  await page.waitForTimeout(1500);

  console.log('3. Inspecting displayed filesystem paths...');
  const wsPathEl = page.locator('#swPathWorkspace');
  const chatsPathEl = page.locator('#swPathChats');
  const dataPathEl = page.locator('#swPathData');
  const projPathEl = page.locator('#swPathProject');

  await wsPathEl.waitFor({ state: 'visible', timeout: 5000 });

  const wsText = await wsPathEl.innerText();
  const chatsText = await chatsPathEl.innerText();
  const dataText = await dataPathEl.innerText();
  const projText = await projPathEl.innerText();

  console.log('   Workspace Base: ', wsText);
  console.log('   Chat Sandboxes: ', chatsText);
  console.log('   Data Directory: ', dataText);
  console.log('   Project Root:   ', projText);

  assert.match(wsText, /Supergence[\\/]workspace/i, 'Workspace base must point to Supergence/workspace');
  assert.match(chatsText, /Supergence[\\/]workspace[\\/]chats/i, 'Chats sandbox must point to Supergence/workspace/chats');
  assert.match(dataText, /Supergence[\\/]data/i, 'Data directory must point to Supergence/data');
  assert.match(projText, /Supergence/i, 'Project root must point to Supergence install base');

  console.log('4. Capturing screenshot of canonical paths modal...');
  const testResultsDir = path.resolve('test-results');
  if (!fs.existsSync(testResultsDir)) fs.mkdirSync(testResultsDir, { recursive: true });
  const screenshotPath = path.join(testResultsDir, 'verify-canonical-paths.png');

  // Take screenshot of the settings dialog
  const dialogEl = page.locator('.sw-dialog');
  if (await dialogEl.count()) {
    await dialogEl.screenshot({ path: screenshotPath });
  } else {
    await page.screenshot({ path: screenshotPath });
  }

  console.log(`   ✔ Screenshot saved to ${screenshotPath}`);

  await browser.close();
  console.log('\n✨ ALL CANONICAL STORAGE & WORKSPACE CHECKS PASSED!');
  process.exit(0);
})().catch((err) => {
  console.error('\n✖ TEST FAILED:', err);
  process.exit(1);
});
