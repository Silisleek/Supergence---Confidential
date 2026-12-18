import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { chromium, _electron as electron } from 'playwright-core';
import { testWindow } from './live-test-window.mjs';

const desktop = process.argv.includes('--electron');
const shots = process.env.SIS_LIVE_SHOTS;
const tmp = await mkdtemp(path.join(os.tmpdir(), 'supergence-bar-'));
const env = {
  ...process.env,
  SIS_LIVE_CONTROL: '1',
  SIS_ISOLATED_DESKTOP_TEST: '1',
  SIS_USER_DATA_DIR: path.join(tmp, 'user'),
  SIS_DATA_DIR: path.join(tmp, 'data'),
  SIS_WORKSPACE_DIR: path.join(tmp, 'workspace'),
};
delete env.ELECTRON_RUN_AS_NODE;
const configured =
  desktop && process.argv.includes('--configured') && process.argv.includes('--window');
if (configured) {
  const { evolutionSettings } = await import('../../server/services/evolutionSettings.js');
  const profile = evolutionSettings.provider();
  assert(
    profile?.apiKey && profile?.model && profile?.baseURL,
    'A configured provider is required',
  );
  env.BASE_URL = profile.baseURL;
  env.DEFAULT_MODEL = profile.model;
  env.API_KEY = profile.apiKey;
}
const app = desktop ? await electron.launch({ args: ['.', '--legacy-live'], env, timeout: 90000 }) : null;
const browser = desktop ? null : await chromium.launch({ channel: 'chrome' });
let page, bar;
async function setup(ctx) {
  await ctx.addInitScript(() => {
    if (location.protocol !== 'http:') return;
    localStorage.setItem('sg_live_control', '1');
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
  });
}
const capture = async (name) => {
  if (shots) await bar.screenshot({ path: path.join(shots, 'bar-' + name + '.png') });
};
async function check(width) {
  const label = desktop ? 'windows' : String(width);
  await page.waitForFunction(() => window.__sisWorkspaceReady === true, null, { timeout: 60000 });
  const trigger = page.locator('#sgLiveButton');
  assert.equal(await page.locator('#sgSpaceTab-live').count(), 0);
  const opening = app?.waitForEvent('window', { timeout: 15000 });
  await trigger.click();
  bar = app ? await opening : page;
  if (app) bar.on('pageerror', (error) => console.error(error.message));
  bar.setDefaultTimeout(12000);
  const root = app ? bar.locator('body') : bar.locator('#sgLiveBar');
  const item = (id) => root.locator('#' + id);
  const input = item('instruction');
  const preview = async (text) => {
    await input.fill(text);
    await input.press('Enter');
    await item('allow').waitFor();
  };
  await input.waitFor();
  await capture(label + '-ready');
  assert(await item('surface').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  if (desktop && process.argv.includes('--window')) {
    const form = await testWindow();
    const exact = (name) => root.getByText(name, { exact: true });
    const press = async (el) => {
      await el.waitFor();
      await el.press('Enter');
    };
    const expectStatus = async (expected) => {
      await item('stop').waitFor({ state: 'hidden', timeout: 60000 });
      const status = await item('message').textContent();
      if (!status.startsWith(expected))
        throw Error('Expected ' + expected + ' – ' + status.slice(0, 125));
    };
    const inspect = async (text) => {
      await input.fill(text);
      await press(item('inspect'));
      await press(exact('Preview on device'));
      await item('stop').waitFor({ state: 'hidden', timeout: 20000 });
      if (await item('options').isHidden())
        throw Error('Inspect: ' + (await item('message').textContent()).slice(0, 130));
      await bar.waitForFunction(
        () => document.querySelector('.window-preview img')?.naturalWidth > 0,
      );
      assert((await item('options').textContent()).includes('Continue'));
      assert(!(await item('options').textContent()).includes(form.clue));
    };
    const local = async (label) => {
      await press(root.locator('summary'));
      await press(exact(label));
      await item('allow').waitFor();
    };
    try {
      await press(item('pick'));
      await press(exact(form.title));
      await item('pick').filter({ hasText: form.title }).waitFor();
      await inspect(
        configured
          ? 'Fill the Project field with the large blue text shown in the picture, exactly as written.'
          : form.clue,
      );
      await capture('window-preview');
      if (configured) {
        assert((await item('options').textContent()).includes(env.DEFAULT_MODEL));
        assert((await item('options').textContent()).includes(new URL(env.BASE_URL).hostname));
        await exact('Send with image once').click();
        if (!(await item('allow').waitFor({ timeout: 60000 }).then(() => true, () => false)))
          throw Error('Image planning: ' + (await item('message').textContent()).slice(0, 130));
        console.log('Configured model returned a proposal.');
      } else await local('Fill Project');
      assert.equal(await item('action').textContent(), 'Fill “Project”');
      assert.equal(await item('content').textContent(), form.clue);
      assert.deepEqual(form.events, ['ready']);
      await capture('window-action');
      await press(item('allow'));
      await expectStatus('Verified');
      await form.expect('typed=True');
      console.log('Verified approved field text in the external app.');
      await inspect('Check Show details');
      if (configured) {
        await exact('Send controls only').click();
        if (!(await item('allow').waitFor({ timeout: 60000 }).then(() => true, () => false)))
          throw Error('Controls planning: ' + (await item('message').textContent()).slice(0, 130));
      } else await local('Check Show details (Off)');
      assert.equal(await item('action').textContent(), 'Check “Show details”');
      await press(item('allow'));
      await expectStatus('Verified');
      await form.expect('checked=True');
      console.log('Verified the checkbox state in the external app.');
      await inspect('Press Continue');
      await local('Press Continue');
      await press(item('allow'));
      await expectStatus('Pressed Continue');
      await form.expect('continued');
      await inspect('Press Continue');
      await local('Press Continue');
      form.rename();
      await form.expect('renamed');
      await press(item('allow'));
      await expectStatus('The control changed');
      assert.equal(form.events.filter((x) => x === 'continued').length, 1);
      assert(!form.events.includes('back'));
      console.log('Verified button press and blocked approval after the button changed.');
      const closing = bar.waitForEvent('close');
      await item('end')
        .click()
        .catch(() => {});
      await closing;
      return;
    } finally {
      await form.close();
    }
  }
  await preview('draft Review the meeting notes');
  await input.fill('draft New text');
  assert(await item('allow').isHidden());
  await preview('draft Review the meeting notes');
  await item('allow').evaluate((el) => el.click());
  assert.equal(await page.locator('#sgCardInput').inputValue(), '');
  await item('allow').click();
  await page.waitForFunction(
    () => document.querySelector('#sgCardInput')?.value === 'Review the meeting notes',
  );
  await item('message').filter({ hasText: 'Draft ready' }).waitFor();
  await preview('draft Never overwrite');
  await item('allow').click();
  await item('message').filter({ hasText: 'unchanged' }).waitFor();
  assert.equal(await page.locator('#sgCardInput').inputValue(), 'Review the meeting notes');
  await preview('Open files');
  await item('allow').click();
  await page.waitForFunction(
    () => document.querySelector('#sgSpaceTab-files')?.getAttribute('aria-selected') === 'true',
  );
  await item('message').filter({ hasText: 'Opened files' }).waitFor();
  if (desktop) {
    await preview('Open Notepad and write Today’s plan');
    await capture('windows-note');
    await item('cancel').click();
    await item('talk').click();
    await item('message').filter({ hasText: 'Microphone disabled for automated tests' }).waitFor();
    await input.fill('Write a note about weather');
    await item('ask').click();
    await root.getByText('Keep local', { exact: true }).waitFor();
    await root.getByText('Keep local', { exact: true }).click();
    console.log('Model and mic disclosures verified without sending data.');
    const title = 'Live layout check ' + Date.now();
    await app.evaluate(async ({ BrowserWindow }, title) => {
      const demo = new BrowserWindow({
        title,
        width: 540,
        height: 440,
        show: false,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
      });
      await demo.loadURL(
        'data:text/html,<title>' +
          encodeURIComponent(title) +
          '</title><p>Temporary layout test</p>',
      );
      demo.setTitle(title);
      demo.showInactive();
    }, title);
    await item('pick').click();
    await root.getByText(title, { exact: true }).click();
    await item('pick').filter({ hasText: title }).waitFor();
    await preview('Move left');
    await item('detail').filter({ hasText: title }).waitFor();
    await item('allow').press('Enter');
    await item('review').waitFor({ state: 'hidden' });
    await item('stop').waitFor({ state: 'hidden', timeout: 18000 });
    const outcome = await item('message').textContent();
    if (outcome !== 'Window change verified.') {
      const reason = [
        'Manual input detected',
        'The window changed',
        'Window state could not',
        'Windows could not',
        'Windows helper unavailable',
        'Timed out',
        'Stopped',
      ].find((prefix) => outcome.startsWith(prefix));
      throw new Error(reason || 'No confirmed result for the test window');
    }
    const moved = await app.evaluate(({ BrowserWindow, screen }, title) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.title === title);
      const pos = w.getBounds(),
        area = screen.getDisplayMatching(pos).workArea;
      w.destroy();
      return Math.abs(pos.x - area.x) < 16 && Math.abs(pos.width - area.width / 2) < 24;
    }, title);
    assert(moved);
    console.log('Verified real Windows positioning of test-owned app.');
    if (process.argv.includes('--new-notepad')) {
      await preview('Open Notepad and write Supergence Live test. This note is unsaved.');
      await item('allow').click();
      await item('message').filter({ hasText: 'Verified the text' }).waitFor({ timeout: 15000 });
      console.log('New Notepad text verified by read-back.');
    }
    await item('small').click();
    await item('instruction').waitFor({ state: 'hidden' });
    await item('small').click();
  } else {
    await preview('Show team');
    await capture(label + '-review');
    await item('cancel').click();
  }
  const closing = app ? bar.waitForEvent('close') : null;
  await item('end').click();
  if (closing) await closing;
  else await root.waitFor({ state: 'detached' });
  console.log(label, 'Live bar passed');
}
try {
  if (app) {
    await setup(app.context());
    page =
      app.windows().find((p) => p.url().startsWith('http://127.0.0.1:')) ||
      (await app.waitForEvent('window', {
        predicate: async (p) => {
          try {
            await p.locator('#sgLiveButton').waitFor({ state: 'attached', timeout: 80000 });
            return true;
          } catch {
            return false;
          }
        },
        timeout: 95000,
      }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await check();
  } else {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 920 },
        reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      });
      await setup(ctx);
      const base = process.env.SIS_BASE_URL;
      const response = await ctx.request.get(
        base + '/__session?token=' + process.env.SIS_SESSION_SECRET,
        { maxRedirects: 0 },
      );
      assert.equal(response.status(), 303);
      page = await ctx.newPage();
      await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await check(width);
      await ctx.close();
    }
  }
} catch (error) {
  if (bar && !bar.isClosed()) {
    console.error(
      'Live phase',
      await bar
        .locator('#mode')
        .textContent({ timeout: 1000 })
        .catch(() => 'unavailable'),
    );
  }
  throw error;
} finally {
  await app?.close();
  await browser?.close();
}
