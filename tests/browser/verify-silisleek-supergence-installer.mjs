import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:3009';
const secret = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const identity = '3055a7a45e6249ac18d350872d3f1609e06533fece149926f95a5f426429b137';

(async () => {
  console.log('--- VERIFYING SILISLEEK.COM/SUPERGENCE INSTALLER LINKS ---');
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
      name: 'sis_session',
      value: secret,
      url: origin,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);

  const page = await context.newPage();

  console.log('1. Navigating directly to silisleek.com/supergence...');
  await page.goto(`${origin}/supergence`, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(500);

  console.log('3. Inspecting installer links in DOM...');
  const heroInstallBtn = page.locator('.portal-installer-hero-actions a.btn-primary');
  await heroInstallBtn.waitFor({ state: 'visible', timeout: 5000 });
  const heroHref = await heroInstallBtn.getAttribute('href');
  console.log('   Hero Install link href:', heroHref);
  assert.strictEqual(heroHref, '/installer.html');

  const winSetupBtn = page.locator('a[href*="Supergence%20Setup%201.0.0.exe"]').first();
  await winSetupBtn.waitFor({ state: 'attached', timeout: 5000 });
  console.log('   Windows Setup (.exe) download link: ATTACHED');

  const bannerBtn = page.locator('.portal-installer-banner a.btn-primary');
  await bannerBtn.waitFor({ state: 'visible', timeout: 5000 });
  console.log('   Direct Installer Banner: VISIBLE');

  const headerInstallBtn = page.locator('.portal-nav a[href="/installer.html"]');
  await headerInstallBtn.waitFor({ state: 'visible', timeout: 5000 });
  console.log('   Header Nav Install Supergence link: VISIBLE');

  console.log('4. Capturing screenshot of silisleek.com/supergence with installer links...');
  await page.screenshot({ path: 'test-results/verify-silisleek-installer.png' });
  console.log('   ✔ Screenshot saved to test-results/verify-silisleek-installer.png');

  await browser.close();
  console.log('\n✨ ALL SILISLEEK.COM/SUPERGENCE INSTALLER CHECKS PASSED!\n');
  process.exit(0);
})().catch((err) => {
  console.error('\n✖ TEST FAILED:', err);
  process.exit(1);
});
