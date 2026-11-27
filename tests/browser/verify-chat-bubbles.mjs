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
  page.on('console', (msg) => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', (err) => console.log('PAGE ERROR:', err.message));
  console.log(`Navigating to session link: ${sessionURL}...`);
  await page.goto(sessionURL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  
  // Wait for workspace to initialize
  await page.waitForFunction(
    () => !!window.SupergenceLiquidGlass && typeof window.createTurnElement === 'function',
    { timeout: 25000 }
  );
  console.log('Workspace controller initialized.');

  // Mount conversation and render the demo turns matching the user reference
  await page.evaluate(() => {
    let stream = document.getElementById('sgCardMessages');
    if (!stream) {
      const container = document.getElementById('chatTurnsStream');
      if (container && window.SupergenceLiquidGlass?.mountActiveConversation) {
        window.SupergenceLiquidGlass.mountActiveConversation(container);
      }
      stream = document.getElementById('sgCardMessages') || container;
    }
    stream.innerHTML = ''; // clear

    // Turn 1: Assistant message
    const turn1 = window.createTurnElement
      ? window.createTurnElement('Previewing feature flags...', 'turn-demo-1')
      : null;
    if (turn1) {
      // Hide query pill for turn 1 to show isolated assistant bubble
      turn1.querySelector('.user-query-pill-wrap').style.display = 'none';
      const body = turn1.querySelector('.response-body-markdown');
      body.innerHTML = '<p>The new empty state shipped behind the flag.</p>';
      stream.appendChild(turn1);
      if (window.setTurnReaction) {
        window.setTurnReaction('turn-demo-1', 'assistant', '👍', 1);
        window.setTurnReaction('turn-demo-1', 'assistant', '🎉', 1);
      }
    }

    // Turn 2: User query + Assistant reply
    const turn2 = window.createTurnElement
      ? window.createTurnElement('Rolling it out to the beta workspaces now.', 'turn-demo-2')
      : null;
    if (turn2) {
      const body = turn2.querySelector('.response-body-markdown');
      body.innerHTML = '<p>Docs update is queued for tomorrow.</p>';
      stream.appendChild(turn2);
      if (window.setTurnReaction) {
        window.setTurnReaction('turn-demo-2', 'user', '🎉', 3);
      }
    }
  });

  // Verify computed styles
  const userBubble = page.locator('#turn-demo-2 .user-query-pill');
  await userBubble.waitFor({ state: 'visible' });
  const userBg = await userBubble.evaluate((el) => window.getComputedStyle(el).backgroundColor);
  const userColor = await userBubble.evaluate((el) => window.getComputedStyle(el).color);
  const userRadius = await userBubble.evaluate((el) => window.getComputedStyle(el).borderRadius);
  console.log('User Bubble Styles:', { userBg, userColor, userRadius });

  // Assistant bubble
  const asstBubble1 = page.locator('#turn-demo-1 .response-synthesis-card');
  await asstBubble1.waitFor({ state: 'visible' });
  const asstBg = await asstBubble1.evaluate((el) => window.getComputedStyle(el).backgroundColor);
  const asstColor = await asstBubble1.evaluate((el) => window.getComputedStyle(el).color);
  const asstRadius = await asstBubble1.evaluate((el) => window.getComputedStyle(el).borderRadius);
  console.log('Assistant Bubble 1 Styles:', { asstBg, asstColor, asstRadius });

  // Check avatar badge on assistant bubble 2
  const avatarBadge = page.locator('#turn-demo-2 .sg-bubble-avatar-badge');
  assert.ok(await avatarBadge.isVisible(), 'Avatar badge must be visible');
  const avatarSvg = page.locator('#turn-demo-2 .sg-bubble-avatar-badge svg');
  assert.ok(await avatarSvg.isVisible(), 'Avatar SVG must be visible');
  console.log('Avatar badge verified.');

  // Check reaction capsules
  const asstReaction = page.locator('#turn-demo-1 .response-synthesis-card .sg-reaction-capsule');
  assert.ok(await asstReaction.isVisible(), 'Assistant reaction capsule must be visible');
  const asstReactionText = await asstReaction.innerText();
  console.log('Assistant reaction text:', asstReactionText);
  assert.match(asstReactionText, /👍/);
  assert.match(asstReactionText, /🎉/);
  assert.match(asstReactionText, /\+2/);

  const userReaction = page.locator('#turn-demo-2 .user-query-pill .sg-reaction-capsule');
  assert.ok(await userReaction.isVisible(), 'User reaction capsule must be visible');
  const userReactionText = await userReaction.innerText();
  console.log('User reaction text:', userReactionText);
  assert.match(userReactionText, /🎉/);
  assert.match(userReactionText, /3/);

  // Take screenshot of the exact bubbles
  const screenshotPath = path.join(root, 'test-results', 'chat-bubbles-live.png');
  await page.screenshot({ path: screenshotPath, fullPage: false });
  console.log(`Screenshot captured at: ${screenshotPath}`);

  console.log('ALL CHAT BUBBLE REAL BROWSER VERIFICATIONS PASSED SUCCESSFULLY!');
} finally {
  await browser.close();
}
