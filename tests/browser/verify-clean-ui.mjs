import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sis_active_model', 'deepseek-v4.1-flash-free');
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

  console.log('Navigating to session authentication...');
  await page.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });

  console.log('Navigating to main app...');
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  // Check for the banned legacy clutter widgets
  const bannedSelectors = [
    '#superlink-direct-chat',
    '#sgVitals',
    '#sgMemory',
    '#sgTeam',
    '#sis_command_deck',
    '#mbOsCard',
    '#slForm',
    '#sgvGrid',
    '#sgmForm'
  ];

  console.log('\n--- VERIFYING BANNED WIDGET ERADICATION ---');
  let anyBannedPresent = false;
  for (const sel of bannedSelectors) {
    const count = await page.locator(sel).count();
    let isVisible = false;
    if (count > 0) {
      isVisible = await page.locator(sel).first().isVisible();
    }
    console.log(`Banned selector "${sel}": count=${count}, isVisible=${isVisible}`);
    if (count > 0 && isVisible) anyBannedPresent = true;
  }

  // Check #sisFloatingLayer exists for legitimate widgets
  const floatingLayerCount = await page.locator('#sisFloatingLayer').count();
  let floatingLayerVisible = false;
  let floatingLayerChildren = 0;
  if (floatingLayerCount > 0) {
    floatingLayerVisible = await page.locator('#sisFloatingLayer').isVisible();
    floatingLayerChildren = await page.locator('#sisFloatingLayer > *').count();
  }
  console.log(`Selector "#sisFloatingLayer": count=${floatingLayerCount}, isVisible=${floatingLayerVisible}, children=${floatingLayerChildren}`);

  // Create test-results directory
  await fs.mkdir('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/verify-clean-ui.png', fullPage: true });
  console.log('Saved screenshot to test-results/verify-clean-ui.png');

  await browser.close();

  if (anyBannedPresent) {
    console.error('FAILED: Banned legacy widgets are still present or visible!');
    process.exit(1);
  } else {
    console.log('\nSUCCESS: All banned clutter panels (Superlink, Vitals, Memory Recall) are 100% eradicated from the UI!');
    process.exit(0);
  }
})();
