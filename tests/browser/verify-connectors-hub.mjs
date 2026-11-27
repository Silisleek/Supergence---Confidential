import { chromium } from 'playwright-core';
import path from 'path';

const PORT = 3009;
const TOKEN = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const URL = `http://127.0.0.1:${PORT}/__session?token=${TOKEN}&next=/`;
const SCREENSHOT_PATH = path.resolve('C:/Users/Akshan sharma/.gemini/antigravity/brain/d4198395-1821-4a52-be7b-492039b2b795/verify-connectors-hub.png');

async function run() {
  console.log('Launching browser to verify Connectors & Apps Hub...');
  // Find local Chrome executable
  const executablePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    console.log('Main app loaded.');

    await page.waitForFunction(() => typeof window.openStylesWindow === 'function');

    // Open settings on connectors tab
    await page.evaluate(() => {
      window.openStylesWindow('connectors');
    });

    // Wait for the Connectors tab and pane
    await page.waitForSelector('#swPaneConnectors:not([hidden])', { timeout: 10000 });
    console.log('Connectors & Apps pane visible.');

    // Wait for connectors grid to load
    await page.waitForSelector('.sw-connector-card', { timeout: 10000 });
    const cardCount = await page.locator('.sw-connector-card').count();
    console.log(`Rendered ${cardCount} connector cards in the directory.`);

    // Check animated onboarding hero
    await page.waitForSelector('.sw-tools-onboarding', { timeout: 5000 });
    const onboardingTitle = await page.locator('.sw-onboarding-title').textContent();
    console.log('Onboarding Title:', onboardingTitle);

    // Ensure GitHub is connected
    const githubBtn = page.locator('.sw-connector-btn[data-slug="github"]');
    const isGithubConnected = await githubBtn.evaluate(el => el.classList.contains('connected'));
    if (!isGithubConnected) {
      await githubBtn.click();
      await page.waitForSelector('.sw-connector-btn[data-slug="github"].connected', { timeout: 10000 });
      console.log('GitHub connected successfully.');
    } else {
      console.log('GitHub is already connected.');
    }

    // Ensure Gmail is connected for rich showcase
    const gmailBtn = page.locator('.sw-connector-btn[data-slug="gmail"]');
    const isGmailConnected = await gmailBtn.evaluate(el => el.classList.contains('connected'));
    if (!isGmailConnected) {
      await gmailBtn.click();
      await page.waitForSelector('.sw-connector-btn[data-slug="gmail"].connected', { timeout: 10000 });
      console.log('Gmail connected successfully.');
    } else {
      console.log('Gmail is already connected.');
    }

    // Verify Active Connected Hub section appears
    await page.waitForSelector('#swActiveConnectedBox:not([style*="display: none"])', { timeout: 5000 });
    const activeText = await page.locator('#swActiveConnectedBadge').textContent();
    console.log('Active Connected Badge:', activeText);

    // Test "Only Connected" category filter
    await page.click('#swCategoryPills .sw-pill-connected');
    await page.waitForTimeout(500);
    const connectedOnlyCount = await page.locator('.sw-connector-card').count();
    console.log(`"Only Connected" filter count: ${connectedOnlyCount} card(s).`);

    // Scroll to top to capture the onboarding hero and active strip
    await page.evaluate(() => {
      const scrollable = document.querySelector('.sw-body');
      if (scrollable) scrollable.scrollTop = 0;
    });
    await page.waitForTimeout(600);
    const ONBOARDING_SCREENSHOT = path.resolve('C:/Users/Akshan sharma/.gemini/antigravity/brain/d4198395-1821-4a52-be7b-492039b2b795/verify-connectors-onboarding.png');
    await page.screenshot({ path: ONBOARDING_SCREENSHOT, fullPage: false });
    console.log(`Onboarding screenshot saved to: ${ONBOARDING_SCREENSHOT}`);

    // Scroll down to show the Only Connected directory grid
    await page.evaluate(() => {
      const target = document.getElementById('swCategoryPills');
      if (target) target.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await page.waitForTimeout(600);
    const GRID_SCREENSHOT = path.resolve('C:/Users/Akshan sharma/.gemini/antigravity/brain/d4198395-1821-4a52-be7b-492039b2b795/verify-connectors-only-connected.png');
    await page.screenshot({ path: GRID_SCREENSHOT, fullPage: false });
    console.log(`Grid screenshot saved to: ${GRID_SCREENSHOT}`);

    console.log('Connectors Hub verification PASSED with 0 errors!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
