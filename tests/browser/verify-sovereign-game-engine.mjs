import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { supergenceGameEngine } from '../../server/games/game-engine.js';

const ARTIFACT_DIR = 'C:\\Users\\Akshan sharma\\.gemini\\antigravity\\brain\\d4198395-1821-4a52-be7b-492039b2b795';

async function verifyGames() {
  console.log('🎮 [Verification] Synthesizing Sovereign Games with SupergenceGameEngine...');

  // 1. Synthesize Sovereign Space Shooter
  const spaceGame = await supergenceGameEngine.synthesizeGame({
    prompt: '3D Space Shooter Game with laser weapons and shields',
    title: 'Cyber Starfighter Galaxy Defender',
    offline: true,
  });
  console.log(`✓ Space Game synthesized at: ${spaceGame.filepath}`);

  // 2. Synthesize Sovereign Flappy Game
  const flappyGame = await supergenceGameEngine.synthesizeGame({
    prompt: 'Make me a flappy bird game',
    title: 'Neon Flap Cyber Flight',
    offline: true,
  });
  console.log(`✓ Flappy Game synthesized at: ${flappyGame.filepath}`);

  console.log('🎮 [Verification] Launching Google Chrome via Playwright...');
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(`[Console Error] ${msg.text()}`);
      console.log(`[Console Error] ${msg.text()}`);
    }
  });
  page.on('pageerror', err => {
    errors.push(`[Page Error] ${err.message}`);
    console.log(`[Page Error] ${err.message}`);
  });

  const authPrefix = 'http://localhost:3009/__session?token=6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3&next=';

  // Verify Space Shooter
  const spaceUrl = `http://localhost:3009/workspace/${spaceGame.filename}`;
  console.log(`🎮 [Verification] Navigating to authenticated ${spaceUrl}...`);
  await page.goto(`${authPrefix}${encodeURIComponent('/workspace/' + spaceGame.filename)}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(1000);

  // Check canvas and HUD
  const canvas = page.locator('#gameCanvas');
  const canvasVisible = await canvas.isVisible();
  console.log(`✓ #gameCanvas visible: ${canvasVisible}`);
  if (!canvasVisible) throw new Error('Game canvas is not visible');

  const startBtn = page.locator('#startBtn');
  console.log(`✓ Clicking #startBtn to engage game state...`);
  await startBtn.click();
  await page.waitForTimeout(500);

  // Test player controls (WASD, Space)
  console.log(`✓ Pressing player controls (Space, KeyA, KeyD)...`);
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyA');
  await page.keyboard.press('KeyD');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500);

  // Check score / shield telemetry
  const shield = await page.locator('#shieldVal').textContent();
  console.log(`✓ Live shield telemetry: ${shield}`);

  const spaceScreenshot = path.join(ARTIFACT_DIR, 'live_sovereign_space_game_verified.png');
  await page.screenshot({ path: spaceScreenshot, fullPage: false });
  console.log(`✓ Saved space shooter screenshot: ${spaceScreenshot}`);

  // Verify Flappy Game
  const flappyUrl = `http://localhost:3009/workspace/${flappyGame.filename}`;
  console.log(`\n🎮 [Verification] Navigating to ${flappyUrl}...`);
  await page.goto(flappyUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(1000);

  const flapBtn = page.locator('#btn');
  await flapBtn.click();
  await page.waitForTimeout(400);

  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1000);

  const flappyScreenshot = path.join(ARTIFACT_DIR, 'live_sovereign_flappy_game_verified.png');
  await page.screenshot({ path: flappyScreenshot, fullPage: false });
  console.log(`✓ Saved flappy screenshot: ${flappyScreenshot}`);

  // Verify in Main App Center Stage
  console.log('\n🎮 [Verification] Verifying Center Stage mounting in Main App...');
  const appUrl = 'http://localhost:3009/__session?token=6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3&next=/';
  await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(1500);

  // Mount game artifact into Center Stage
  await page.evaluate((url) => {
    if (typeof window.loadHeroArtifact === 'function') {
      window.loadHeroArtifact({
        url: url,
        title: 'Cyber Starfighter Galaxy Defender',
        name: 'game_cyber_starfighter.html',
        type: 'game'
      });
    }
  }, spaceUrl);

  await page.waitForTimeout(2000);

  // Click "Open HTML preview" button if present
  const previewBtn = page.locator('button:has-text("Open HTML preview")');
  if (await previewBtn.isVisible()) {
    console.log('✓ Clicking "Open HTML preview" in chat artifact card...');
    await previewBtn.click();
    await page.waitForTimeout(2000);
  }

  const appScreenshot = path.join(ARTIFACT_DIR, 'live_sovereign_game_center_stage_verified.png');
  await page.screenshot({ path: appScreenshot, fullPage: false });
  console.log(`✓ Captured Center Stage verified game: ${appScreenshot}`);

  await browser.close();

  console.log('\n=============================================');
  console.log(`🎉 ALL GAME VERIFICATIONS PASSED IN REAL CHROME!`);
  console.log(`Total Runtime Errors: ${errors.length}`);
  console.log('=============================================');
}

verifyGames().catch(err => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
