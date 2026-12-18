import { chromium } from 'playwright-core';
import { fetchPublicSource } from './publicSource.js';
import { assertSafeExternalUrl } from '../security/ssrf-guard.js';

export function reviewPageUrl(value) {
  if (!value) return '';
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Enter a public project page URL.');
  const url = assertSafeExternalUrl(value);
  if (url.username || url.password || url.search || !['', '80', '443'].includes(url.port))
    throw new Error('Use a public page without credentials, a query string or a custom port.');
  url.hash = '';
  return url.href;
}

// Read the signed-out document in an isolated Chrome page. Never reuse a user's cookies.
export async function checkProjectPage(url, { read = fetchPublicSource } = {}) {
  const source = await read(reviewPageUrl(url));
  const evidence = { type: 'page', url, finalUrl: source.url, status: source.status };
  if (source.status >= 400) return { ...evidence, finding: `The project page returned HTTP ${source.status}.` };
  if (!/html/i.test(source.contentType)) return { ...evidence, finding: 'The project page did not return HTML.' };
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, serviceWorkers: 'block' });
    await page.route('**/*', (route) =>
      route.request().isNavigationRequest() && route.request().frame() === page.mainFrame() &&
      route.request().url() === source.url
        ? route.fulfill({ contentType: 'text/html', body: source.content, headers: {
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; frame-src 'none'",
          } })
        : route.abort());
    await page.goto(source.url, { waitUntil: 'domcontentloaded', timeout: 12000 });
    const title = (await page.title()).trim().slice(0, 200);
    const heading = (await page.locator('h1:visible').first().allTextContents())[0]?.trim().slice(0, 200) || '';
    return { ...evidence, title, heading, finding: title ? '' : 'The initial HTML has no page title.' };
  } finally {
    await browser.close();
  }
}
