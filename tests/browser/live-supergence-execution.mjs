import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const baseURL = process.env.SIS_BASE_URL || 'http://127.0.0.1:3009';
const token = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const sessionURL = `${baseURL}/__session?token=${token}`;

(async () => {
  console.log('[LiveExecution] Launching real Chrome browser...');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });

  await context.addInitScript(() => {
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
    localStorage.setItem('sis_active_model', 'deepseek-v4.1-flash-free');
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
  page.on('console', (msg) => {
    const txt = msg.text();
    if (txt.includes('[SSE]') || txt.includes('[AgentUI]') || txt.includes('[Workspace]') || txt.includes('Error')) {
      console.log('BROWSER CONSOLE:', txt);
    }
  });

  try {
    console.log(`[LiveExecution] Authenticating session via ${sessionURL}...`);
    await page.goto(sessionURL, { waitUntil: 'domcontentloaded', timeout: 30000 });

    console.log('[LiveExecution] Waiting for main workspace to mount...');
    await page.waitForFunction(
      () => typeof window.executeTurnInWorkspace === 'function' && (!!document.getElementById('sgCardInput') || !!document.getElementById('workspaceInp')),
      { timeout: 30000 }
    );

    // Verify banned clutter panels are absent
    const banned = await page.locator('#superlink-direct-chat, #sgVitals, #sgMemory').count();
    console.log('[LiveExecution] Banned legacy clutter elements count:', banned);
    assert.equal(banned, 0, 'No legacy clutter panels should exist');

    console.log('[LiveExecution] Taking screenshot of pristine workspace UI...');
    await page.screenshot({ path: path.join(root, 'test-results', 'live-01-pristine-workspace.png') });

    // Focus active workspace input
    const query = 'Inspect host machine hardware architecture, CPU, and memory telemetry using sovereign system primitives, and summarize the host environment.';
    console.log('[LiveExecution] Submitting real query through Supergence UI:', query);

    const cardInput = page.locator('#sgCardInput');
    const workspaceInp = page.locator('#workspaceInp');
    if (await cardInput.isVisible()) {
      await cardInput.fill(query);
      await cardInput.press('Enter');
    } else if (await workspaceInp.isVisible()) {
      await workspaceInp.fill(query);
      await workspaceInp.press('Enter');
    } else {
      // Direct call fallback
      await page.evaluate((q) => window.executeTurnInWorkspace(q), query);
    }

    console.log('[LiveExecution] Message sent. Waiting for active turn element in DOM...');
    await page.waitForSelector('.chat-turn, .chat-turn-item, .response-synthesis-card', { timeout: 15000 });

    // Capture the thinking state screenshot
    await page.waitForTimeout(800);
    console.log('[LiveExecution] Capturing live thinking state screenshot with animated avatar & chromatic pill...');
    await page.screenshot({ path: path.join(root, 'test-results', 'live-02-thinking-state.png') });

    // Wait for the response stream to complete
    console.log('[LiveExecution] Streaming live turn response from Supergence AI core...');
    const startTime = Date.now();
    let completed = false;
    let finalMarkdown = '';

    while (Date.now() - startTime < 60000) {
      const state = await page.evaluate(() => {
        const turns = document.querySelectorAll('.chat-turn, .chat-turn-item');
        const lastTurn = turns[turns.length - 1];
        const body = lastTurn?.querySelector('.response-body-markdown');
        const text = body?.innerText?.trim() || '';
        const isThinking = body?.querySelector('.sg-agent-thinking-pill') !== null;
        return { text, isThinking, turnFound: !!lastTurn };
      });

      if (state.turnFound && !state.isThinking && state.text.length > 20) {
        finalMarkdown = state.text;
        completed = true;
        break;
      }
      await page.waitForTimeout(1000);
    }

    console.log('[LiveExecution] Turn completed:', completed);
    console.log('[LiveExecution] Response length (characters):', finalMarkdown.length);
    if (finalMarkdown.length > 0) {
      console.log('[LiveExecution] Response snippet:\n' + finalMarkdown.slice(0, 400) + '...\n');
    }

    // Capture the final response screenshot
    await page.screenshot({ path: path.join(root, 'test-results', 'live-03-final-response.png') });

    assert.ok(completed, 'Supergence must complete the live turn with real content');
    assert.ok(finalMarkdown.length > 30, 'Supergence must produce substantial output');

    console.log('\n============================================================');
    console.log(' [OK] REAL LIVE SUPERGENCE EXECUTION COMPLETED WITH REAL DATA');
    console.log('============================================================\n');
  } finally {
    await browser.close();
  }
})();
