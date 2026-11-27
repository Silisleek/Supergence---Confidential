import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const baseURL = process.env.SIS_BASE_URL || 'http://127.0.0.1:3009';
const token = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const sessionURL = `${baseURL}/__session?token=${token}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
await context.addInitScript(() => {
  localStorage.setItem('sis_setup_completed', 'true');
  localStorage.setItem('sis_model_setup_seen', 'true');
});
await context.addCookies([
  {
    name: 'sis_sleek_identity',
    value: '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137',
    url: baseURL,
    httpOnly: true,
    sameSite: 'Strict',
  },
  {
    name: 'sis_session_3009',
    value: token,
    url: baseURL,
    httpOnly: true,
    sameSite: 'Strict',
  },
]);
const page = await context.newPage();

try {
  console.log(`Navigating to session link: ${sessionURL}...`);
  await page.goto(sessionURL, { waitUntil: 'domcontentloaded', timeout: 30000 });

  // Wait for workspace to initialize and find the send button
  const sendBtn = page.locator('#sgCardSubmitBtn, .sg-composer-circle-send').first();
  await sendBtn.waitFor({ state: 'visible', timeout: 20000 });
  console.log('Send button found.');

  const styles = await sendBtn.evaluate((el) => {
    const cs = window.getComputedStyle(el);
    return {
      backgroundImage: cs.backgroundImage,
      backgroundColor: cs.backgroundColor,
      borderRadius: cs.borderRadius,
      boxShadow: cs.boxShadow,
      width: cs.width,
      height: cs.height,
      color: cs.color,
    };
  });
  console.log('Send Button Computed Styles:', styles);

  // Assert chromatic gradient is applied
  assert.ok(
    styles.backgroundImage.includes('rgb(177, 38, 255)') || styles.backgroundImage.includes('gradient'),
    'Background image must contain chromatic gradient'
  );
  console.log('Chromatic gradient confirmed.');

  // Assert SVG icon is present inside button
  const svgIcon = sendBtn.locator('svg');
  assert.ok(await svgIcon.isVisible(), 'SVG icon must remain visible inside send button');
  const svgPaths = await svgIcon.locator('polyline, path').count();
  assert.ok(svgPaths >= 2, 'SVG icon must have the arrow polyline and path');
  console.log('Original arrow SVG icon confirmed intact.');

  // Check hover state
  await sendBtn.hover();
  const hoverBoxShadow = await sendBtn.evaluate((el) => window.getComputedStyle(el).boxShadow);
  console.log('Hover box shadow:', hoverBoxShadow);

  // Take screenshot of composer with chromatic send button
  const composer = page.locator('.sg-card-composer-capsule, .workspace-composer-inner').first();
  const screenshotPath = path.join(root, 'test-results', 'chromatic-send-button.png');
  await composer.screenshot({ path: screenshotPath });
  console.log(`Screenshot captured at: ${screenshotPath}`);

  console.log('ALL CHROMATIC SEND BUTTON VERIFICATIONS PASSED SUCCESSFULLY!');
} finally {
  await browser.close();
}
