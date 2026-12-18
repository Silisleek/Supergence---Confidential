import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

async function composerLayout(scope) {
  const capsule = scope.locator('.sg-card-composer-capsule').first();
  await capsule.waitFor({ state: 'visible' });
  return capsule.evaluate(async (el) => {
    await el.ownerDocument.fonts.ready;
    const rect = el.getBoundingClientRect();
    const selectors = [
      '#sgCardInput',
      '#sgComposerContextButton',
      '#sgComposerDictate',
      '#sgComposerModelPill',
      '#sgEffortDial',
      '#sgCardSubmitBtn',
    ];
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      controls: selectors.map((selector) => {
        const node = el.querySelector(selector);
        const box = node.getBoundingClientRect();
        return [
          selector,
          Math.round(box.x - rect.x),
          Math.round(box.y - rect.y),
          Math.round(box.width),
          Math.round(box.height),
        ];
      }),
    };
  });
}

const url = process.env.SIS_BASE_URL;
assert.match(url || '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(
  process.env.SIS_ISOLATED_TEST,
  '1',
  'Use a fresh isolated test data directory and loopback identity provider.',
);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 950 },
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('error', e.message.slice(0, 90)));
    await page.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(url + '/')
        ? r.continue()
        : r.abort(),
    );
    await page.goto(url + '/', { waitUntil: 'domcontentloaded' });
    const preview = page.frameLocator('.composer-preview iframe');
    await preview.locator('body[data-theme]:not([inert])').waitFor({ state: 'attached' });
    let sends = 0;
    page.on('request', (r) => {
      if (r.url().includes('/api/sis/unified-turn')) sends++;
    });
    const message = 'Build a reading list for this weekend.';
    const field = preview.locator('#sgCardInput');
    await field.fill('First line');
    await field.press('Shift+Enter');
    assert.equal(await field.inputValue(), 'First line\n');
    await field.fill(message);
    const dial = preview.locator('#sgEffortDial');
    await dial.press('ArrowRight');
    const hasSweep = await page.locator('aside').evaluate((panel) =>
      panel.getAnimations().some((effect) => effect.id === 'setup-current'),
    );
    assert.equal(hasSweep, width === 1440);
    assert.equal(await dial.getAttribute('aria-valuenow'), '4');
    await preview.locator('#sgComposerModelPill').click();
    await page.waitForSelector('#draftModels[open]');
    await page.locator('#draftModels').evaluate((dialog) =>
      Promise.allSettled(dialog.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    await page.screenshot({ path: 'test-results/first-users/picker' + width + '.png' });
    await page.click('#draftModels [data-choice="ollama"]');
    assert.equal(await page.inputValue('#setupModel'), 'llama3.2');
    let setupLayout;
    for (let step = 1; step <= 4; step++) {
      await page.locator('#stepPanel' + step + '.is-active').waitFor({ timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({
        path: 'test-results/first-users/s' + width + step + '.png',
        fullPage: true,
      });
      if (step === 1) await page.click('[data-theme-val="midnight"]');
      if (step === 2) await page.click('[data-font-val="mono"]');
      if (step === 3) {
        await page.click('[data-setup-preset="openai"]');
        await page.fill('#setupApiKey', 'fixture-key');
        await page.click('[data-setup-preset="ollama"]');
        assert.equal(await page.inputValue('#setupApiKey'), '');
        await page.click('#clearModel');
        await preview.locator('#sgComposerModelPill').click();
        await page.click('#draftModels [data-choice="ollama"]');
        assert.equal(await field.inputValue(), message);
      }
      if (step === 2) {
        await preview
          .locator('body[data-font="mono"][data-theme="midnight"]')
          .waitFor({ state: 'attached' });
        // Compare resting geometry after the glass button releases its hover spring.
        await page.mouse.move(1, 1);
        await page.waitForFunction(() => {
          const doc = document.querySelector('.composer-preview iframe').contentDocument;
          const send = doc.querySelector('#sgCardSubmitBtn');
          return !send.matches(':hover') &&
            Math.round(send.getBoundingClientRect().width) === send.offsetWidth;
        });
        setupLayout = await composerLayout(preview);
      }
      if (step === 1) await preview.locator('#sgCardSubmitBtn').click();
      else if (step < 4) await page.click('#btnNext' + step);
    }
    await page.locator('#directAuthDetails summary').click({ timeout: 9000 });
    await page.locator('#directSleekId').fill('tester@example.org');
    await page.locator('#directPasscode').fill('test-invalid');
    await page.locator('#directPasscode').press('Enter');
    await page.waitForFunction(
      () => /unavailable|failed/i.test(document.querySelector('#directAuthStatus').textContent),
      null,
      { timeout: 15000 },
    );
    await page.locator('#directAuthStatus').scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: 'test-results/first-users/login' + width + '.png' });
    await page.locator('#btnLocalMode').click({ timeout: 5000 });
    await page.waitForURL((u) => u.pathname === '/', {
      timeout: 60000,
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('#chatInput,textarea,[contenteditable="true"]', {
      state: 'attached',
      timeout: 45000,
    });
    await page.screenshot({ path: 'test-results/first-users/home' + width + '.png' });
    await page.waitForFunction(() => typeof window.openSupergenceSetup === 'function');
    await page.waitForFunction(
      () =>
        document.querySelector('#sgComposerModelPill .sg-model-name-text')?.textContent ===
        'llama3.2',
    );
    assert.equal(await page.inputValue('#sgCardInput'), message);
    assert.equal(await page.locator('#sgEffortDial').getAttribute('aria-valuenow'), '4');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sg-setup-draft')), null);
    assert.equal(sends, 0);
    await page.locator('.sg-card-composer-capsule').first().evaluate((el) =>
      Promise.allSettled(el.getAnimations().filter(a=>Number.isFinite(a.effect.getTiming().iterations)).map(a=>a.finished)),
    );
    const workspaceLayout = await composerLayout(page);
    assert.deepEqual(setupLayout, workspaceLayout);
    await page.evaluate(() => window.openSupergenceSetup(1));
    await page.locator('#obPanel1 [aria-checked="true"]').waitFor({ timeout: 5000 });
    assert.equal(await page.getAttribute('body', 'data-theme'), 'midnight');
    assert.equal(await page.getAttribute('body', 'data-font'), 'mono');
    await page.click('#obStep2');
    await page.locator('#obPanel2 [aria-checked="true"]').press('ArrowDown');
    assert.equal(await page.getAttribute('body', 'data-font'), 'grotesk');
    await page.keyboard.press('Escape');
    const api = ctx.request;
    assert.equal((await api.get(url + '/api/conversations')).status(), 200);
    assert.equal(
      (await api.post(url + '/api/sis/unified-turn-stream', { data: { query: '   ' } })).status(),
      400,
    );
    assert.equal((await api.post(url + '/api/silisleek/logout', { data: {} })).status(), 200);
    await page.goto(url + '/', { waitUntil: 'domcontentloaded' });
    assert.equal((await api.get(url + '/api/conversations')).status(), 401);
    assert.equal(
      (await (await api.get(url + '/api/silisleek/session')).json()).authenticated,
      false,
    );
    console.log('offline, empty chat, logout and refresh OK', width);
    await ctx.close();
  }
} finally {
  await browser.close();
}
