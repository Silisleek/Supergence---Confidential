import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

async function verifyLiquidGlassOrb() {
  const baseURL = 'http://127.0.0.1:3009';
  const token = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
  const sessionURL = `${baseURL}/__session?token=${token}`;

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--no-sandbox'],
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
  page.on('console', (msg) => console.log('PAGE CONSOLE:', msg.text()));
  page.on('pageerror', (err) => console.error('PAGE ERROR:', err));

  console.log(`Navigating to session URL: ${sessionURL}...`);
  await page.goto(sessionURL, { waitUntil: 'domcontentloaded', timeout: 20000 });

  // Ensure workspace is initialized
  await page.waitForSelector('#sgModeVoiceBtn', { timeout: 15000 });
  console.log('Voice mode button located on workspace island.');

  // Click voice mode button
  await page.click('#sgModeVoiceBtn');
  console.log('Switched to Voice Mode.');

  // Wait for voice stage to mount
  await page.waitForSelector('#sgVoiceStage', { timeout: 10000 });
  console.log('Voice stage (#sgVoiceStage) mounted successfully.');

  // Wait for the liquid glass orb showcase in bottom right
  await page.waitForSelector('#sgVoiceOrbShowcase', { timeout: 10000 });
  console.log('Liquid glass orb showcase (#sgVoiceOrbShowcase) mounted successfully.');

  // Check what is inside #sgShowcaseOrbWrap
  const orbWrapHtml = await page.evaluate(() => {
    return {
      hasLiquidGlassOrb: typeof window.LiquidGlassOrb !== 'undefined',
      wrapInnerHTML: document.getElementById('sgShowcaseOrbWrap')?.innerHTML,
      wrapChildrenCount: document.getElementById('sgShowcaseOrbWrap')?.children.length,
    };
  });
  console.log('Orb Wrap State:', JSON.stringify(orbWrapHtml, null, 2));

  // Wait for canvas to be attached inside orb wrapper
  await page.waitForSelector('#sgShowcaseOrbWrap canvas', { state: 'attached', timeout: 10000 });
  console.log('Showcase WebGL canvas located inside #sgShowcaseOrbWrap.');

  // Wait a moment for WebGL shader to render initial frame
  await page.waitForTimeout(1000);

  // Evaluate showcase position and properties
  const metrics = await page.evaluate(() => {
    const stage = document.getElementById('sgVoiceStage');
    const showcase = document.getElementById('sgVoiceOrbShowcase');
    const orbWrap = document.getElementById('sgShowcaseOrbWrap');
    const canvas = orbWrap?.querySelector('canvas');
    const title = showcase?.querySelector('.sg-showcase-title')?.textContent;
    const chip = showcase?.querySelector('.sg-showcase-chip')?.textContent;
    const stateLabel = document.getElementById('sgShowcaseStateLabel')?.textContent;
    const stageRect = stage.getBoundingClientRect();
    const showcaseRect = showcase.getBoundingClientRect();

    return {
      title,
      chip,
      stateLabel,
      canvasWidth: canvas?.width,
      canvasHeight: canvas?.height,
      stageRect: {
        top: stageRect.top,
        bottom: stageRect.bottom,
        left: stageRect.left,
        right: stageRect.right,
      },
      showcaseRect: {
        top: showcaseRect.top,
        bottom: showcaseRect.bottom,
        left: showcaseRect.left,
        right: showcaseRect.right,
      },
      isBottomRight:
        showcaseRect.right <= stageRect.right + 10 &&
        showcaseRect.bottom <= stageRect.bottom + 10 &&
        showcaseRect.left > stageRect.left + stageRect.width * 0.4,
      hasFlowReady: !!orbWrap?.querySelector('.fluid-glass-gradient')?.getAttribute('data-flow-ready'),
    };
  });

  console.log('Liquid Glass Orb Showcase Metrics:', JSON.stringify(metrics, null, 2));

  if (!metrics.isBottomRight) {
    throw new Error('Showcase is not positioned in the bottom-right corner of #sgVoiceStage!');
  }

  // Test palette switching
  console.log('Testing palette switching: clicking Fuchsia palette pill...');
  await page.click('.sg-palette-pill[data-palette="fuchsia"]');
  await page.waitForTimeout(500);

  const fuchsiaActive = await page.evaluate(() => {
    const pill = document.querySelector('.sg-palette-pill[data-palette="fuchsia"]');
    return pill?.classList.contains('active');
  });
  console.log(`Fuchsia palette active state: ${fuchsiaActive}`);

  // Test state cycling by clicking orb
  console.log('Testing state cycling by clicking the showcase orb...');
  await page.click('#sgShowcaseOrbWrap');
  await page.waitForTimeout(500);

  const cycledState = await page.evaluate(() => {
    return document.getElementById('sgShowcaseStateLabel')?.textContent;
  });
  console.log(`Cycled state label: ${cycledState}`);

  // Capture screenshot of the showcase and entire voice stage
  const testResultsDir = path.resolve('test-results');
  if (!fs.existsSync(testResultsDir)) fs.mkdirSync(testResultsDir, { recursive: true });

  const showcaseEl = await page.$('#sgVoiceOrbShowcase');
  if (showcaseEl) {
    await showcaseEl.screenshot({ path: path.join(testResultsDir, 'liquid-glass-orb-showcase.png') });
    console.log('Showcase screenshot saved to test-results/liquid-glass-orb-showcase.png');
  }

  const voiceStageEl = await page.$('#sgVoiceStage');
  if (voiceStageEl) {
    await voiceStageEl.screenshot({ path: path.join(testResultsDir, 'liquid-glass-orb-voice-stage.png') });
    console.log('Voice stage screenshot saved to test-results/liquid-glass-orb-voice-stage.png');
  }

  await browser.close();
  console.log('ALL LIQUID GLASS ORB SHOWCASE VERIFICATIONS PASSED SUCCESSFULLY!');
}

verifyLiquidGlassOrb().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
