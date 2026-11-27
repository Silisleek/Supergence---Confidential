import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sis_active_model', 'deepseek-v4.1-flash-free');
  });
  await context.addCookies([{ name: 'sis_sleek_identity', value: identity, url: origin, httpOnly: true, sameSite: 'Strict' }]);
  const page = await context.newPage();
  await page.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  console.log('Clicking Voice button (#sgModeVoiceBtn)...');
  await page.click('#sgModeVoiceBtn');
  await page.waitForTimeout(2000);

  // Check if voice stage is active and if liquid glass orb wrap exists
  const orbWrap = await page.locator('#sgShowcaseOrbWrap').count();
  console.log('Liquid Glass Orb Wrap count:', orbWrap);

  await page.screenshot({ path: 'test-results/verify-voice-mode.png' });
  console.log('Saved screenshot to test-results/verify-voice-mode.png');
  await browser.close();
})();
