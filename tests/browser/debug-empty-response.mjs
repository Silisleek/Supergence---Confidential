import { chromium } from 'playwright-core';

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
  ]);

  const page = await context.newPage();
  await page.goto(`${origin}/__session?token=${secret}`, { waitUntil: 'domcontentloaded' });
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  const cardBox = await page.evaluate(() => {
    const msgs = document.getElementById('sgCardMessages');
    const turn = window.createTurnElement('Show me an empty response', 'turn-test-empty');
    if (msgs) {
      msgs.appendChild(turn);
    }
    const card = turn.querySelector('.response-synthesis-card');
    const respBody = card?.querySelector('.response-body-markdown');
    if (respBody) {
      respBody.innerHTML = ''; // completely empty
    }
    const rect = card.getBoundingClientRect();
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  });

  console.log('Card in #sgCardMessages:', cardBox);
  await page.waitForTimeout(500);

  const cardLocator = page.locator('#sgCardMessages .response-synthesis-card').last();
  await cardLocator.screenshot({ path: 'test-results/debug-card-messages-empty.png' });

  await browser.close();
  console.log('Captured test-results/debug-card-messages-empty.png');
})();
