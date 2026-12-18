import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, _electron as electron } from 'playwright-core';

const desktop = process.argv.includes('--electron');
const shots = process.env.SIS_LIVE_SHOTS;
const base = process.env.SIS_BASE_URL;
const tmp = await mkdtemp(path.join(os.tmpdir(), 'sg-live-'));
const env = {
  ...process.env,
  SIS_LIVE_CONTROL: '1',
  SIS_ISOLATED_DESKTOP_TEST: '1',
  SIS_USER_DATA_DIR: path.join(tmp, 'user'),
  SIS_DATA_DIR: path.join(tmp, 'data'),
  SIS_WORKSPACE_DIR: path.join(tmp, 'workspace'),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = desktop ? await electron.launch({ args: ['.'], env, timeout: 60000 }) : null;
const browser = desktop ? null : await chromium.launch({ channel: 'chrome' });
let page;

async function prepare(context, enabled) {
  await context.addInitScript((flag) => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sg_workspace_pane_open', 'true');
    localStorage.setItem('sg_live_fixtures', '1');
    if (flag) localStorage.setItem('sg_live_control', '1');
  }, enabled);
}

async function chromePage(width, enabled) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 1000 },
    reducedMotion: width === 390 ? 'reduce' : 'no-preference',
  });
  await prepare(context, enabled);
  const paired = await context.request.get(
    base + '/__session?token=' + process.env.SIS_SESSION_SECRET,
    { maxRedirects: 0 },
  );
  assert.equal(paired.status(), 303);
  const p = await context.newPage();
  await p.goto(base, { waitUntil: 'domcontentloaded' });
  await p.locator('#sgSpaceTab-activity').waitFor();
  return p;
}

async function exercise(label) {
  page.setDefaultTimeout(30000);
  const panel = page.locator('#sgPanelLive');
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const input = panel.locator('input');
  const draft = panel.locator('[data-resource=draft]');
  const list = panel.locator('[data-resource=checklist]');
  const output = (target) => panel.locator('[data-target=' + target + ']');
  const command = async (text) => {
    await input.fill(text);
    await input.press('Enter');
  };
  const approve = (job) => job.getByRole('button', { name: 'Approve' }).click();
  const shot = async (stage) => {
    if (shots) await page.screenshot({ path: path.join(shots, label + '-' + stage + '.png') });
  };
  const forbidden = [];
  page.on('request', (r) => {
    if (/\/api\/sis\/(unified-turn|tasks\/(fixture|command|stop-all))/.test(r.url()))
      forbidden.push(r.method());
  });
  await page.locator('#sgActivityTimelineList li').first().waitFor();
  await page.locator('#sgSpaceTab-activity').click();
  await page.keyboard.press('ArrowRight');
  await button('Start').waitFor({ timeout: 5000 });
  await page.waitForFunction(() =>
    [...document.styleSheets].some((s) => s.href?.endsWith('workspace-live-control.css')),
  );
  await button('Start').press('Enter');
  await input.waitFor();
  assert(await input.evaluate((el) => document.activeElement === el));
  if (!desktop) await page.context().setOffline(true);
  if (label === 'chrome-390') {
    assert(
      await panel.evaluate(
        (el) =>
          getComputedStyle(el).animationName === 'none' ||
          parseFloat(getComputedStyle(el).animationDuration) < 0.01,
      ),
    );
  }
  await command('draft Team update');
  await draft
    .locator('button')
    .first()
    .evaluate((el) => el.click());
  assert.equal(await draft.getAttribute('data-state'), 'Review');
  await approve(draft);
  await command('checklist Launch');
  await shot('review');
  await approve(list);
  await command('status');
  assert.match(
    await panel.locator('[data-notice]').innerText(),
    /draft · Running.*checklist · Running/,
  );
  await button('Play test reply').click();
  await button('Stop speaking').click();
  assert.equal(await panel.locator('[data-state=Running]').count(), 2);
  await list.getByRole('button', { name: 'Stop task' }).click();
  await draft.locator('strong').filter({ hasText: 'Completed' }).waitFor({ timeout: 20000 });
  assert.equal(await output('draft').textContent(), 'Team update');
  assert.equal(await output('checklist').textContent(), '');
  assert.equal(await list.getAttribute('data-state'), 'Stopped');
  await shot('result');
  await command('draft New plan');
  await approve(draft);
  await draft.getByText('To checklist').click();
  assert.equal(await list.getAttribute('data-state'), 'Review');
  assert.equal(await output('draft').textContent(), 'Team update');
  await button('Stop all').click();
  await panel.locator('summary').click();
  await input.fill('draft Simulated');
  await button('Partial').click();
  assert.equal(await panel.locator('[data-state=Review]').count(), 0);
  await button('Final').click();
  assert.equal(await draft.getAttribute('data-state'), 'Review');
  await button('Mute').click();
  assert(await button('Final').isDisabled());
  assert(await button('Push to talk').isDisabled());
  await approve(draft);
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await button('End').click();
  assert.equal(await output('draft').textContent(), '');
  assert(await button('Start').isVisible());
  if (!desktop) await page.context().setOffline(false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#sgActivityTimelineList li').first().waitFor();
  await page.locator('#sgSpaceTab-live').click();
  await button('Start').waitFor();
  assert.equal(await panel.locator('article').count(), 0);
  assert.deepEqual(forbidden, []);
  console.log(label, 'passed');
}

try {
  if (app) {
    await prepare(app.context(), false);
    const main = async (p) => {
      try {
        await p.locator('#sgSpaceTab-activity').waitFor({ state: 'attached', timeout: 90000 });
        return true;
      } catch {
        return false;
      }
    };
    page =
      app.windows().find((p) => p.url().startsWith('http://127.0.0.1:')) ||
      (await app.waitForEvent('window', { predicate: main, timeout: 100000 }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert(await page.evaluate(() => window.electronAPI?.liveControlEnabled));
    await exercise('electron');
  } else {
    page = await chromePage(1440, false);
    assert.equal(await page.locator('#sgSpaceTab-live').count(), 0);
    await page.context().close();
    for (const width of [1440, 390]) {
      page = await chromePage(width, true);
      await exercise('chrome-' + width);
      await page.context().close();
    }
  }
} catch (error) {
  console.error(error.message);
  if (page && shots && !page.isClosed())
    await page.screenshot({ path: path.join(shots, 'error-' + desktop + '.png') });
  throw error;
} finally {
  if (app) {
    const guard = setTimeout(() => app.process().kill(), 10000);
    try {
      await app.close();
    } finally {
      clearTimeout(guard);
    }
  }
  await browser?.close();
}
