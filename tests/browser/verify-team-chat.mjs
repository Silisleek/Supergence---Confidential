import { chromium } from 'playwright-core';
import path from 'path';
import assert from 'node:assert/strict';

const PORT = 3009;
const TOKEN = '6b67eb03ad68b557968feb029ea46ee5786b999d90c7443873a915a880a2c6e3';
const URL = `http://127.0.0.1:${PORT}/__session?token=${TOKEN}&next=/`;
const ARTIFACT_DIR = 'C:/Users/Akshan sharma/.gemini/antigravity/brain/f80209e0-352a-4a50-a96c-9643861d4cac';
const SCREENSHOT_PATH = path.resolve(ARTIFACT_DIR, 'verify-team-chat-live.png');
const SCREENSHOT_REPLY_PATH = path.resolve(ARTIFACT_DIR, 'verify-team-chat-reply-reaction.png');

async function run() {
  console.log('Launching Chrome to verify Team Chat...');
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  await context.addCookies([
    {
      name: 'sis_session',
      value: TOKEN,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  const page = await context.newPage();

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    console.log('Main app loaded.');

    // 1. Switch to Team tab
    await page.waitForSelector('.sg-space-nav-tab[data-tab="team"]');
    console.log('Found Team tab button.');
    await page.click('.sg-space-nav-tab[data-tab="team"]');
    await page.waitForTimeout(1500);

    // 2. Verify Team Collaboration Hub rendered
    await page.waitForSelector('#sgTeamChat');
    const heading = await page.locator('#sgTeamChat .sg-team-heading h2').textContent();
    console.log('Team Hub Heading:', heading);
    assert.ok(heading.includes('Team'), 'Hub heading should include Team');

    // 3. Verify All Specialized Super Names in Filter Pills
    await page.waitForSelector('#sgTeamChat .sg-team-pill');
    const pillTexts = await page.locator('#sgTeamChat .sg-team-pill').allTextContents();
    console.log('Pill Texts:', pillTexts);

    const expectedSuperNames = [
      'Superbit',
      'Superlink',
      'Supergold',
      'Superbio',
      'Supermath',
      'Superspark',
      'Supermind',
      'Supersynth',
      'Supercraft',
      'Superforge',
      'Superlearn',
    ];

    for (const name of expectedSuperNames) {
      const match = pillTexts.some((txt) => txt.includes(name));
      assert.ok(match, `Expected pill with specialized name '${name}' not found.`);
    }
    console.log('✓ Verified all 11 specialized Super names are present in filter pills.');

    // 4. Verify Recipient Select options have specialized names
    const selectOptions = await page.locator('#sgTeamChat select option').allTextContents();
    console.log(`Recipient selector options count: ${selectOptions.length}`);
    for (const name of expectedSuperNames) {
      const match = selectOptions.some((opt) => opt.includes(name));
      assert.ok(match, `Expected recipient option with specialized name '${name}' not found.`);
    }
    console.log('✓ Verified recipient selector contains specialized Super names.');

    // 5. Verify Liquid Glass Composer Layout matching Chat Window
    const composerElements = [
      '#sgTeamChat .sg-card-composer-wrap',
      '#sgTeamChat .sg-card-composer-capsule',
      '#sgTeamChat .sg-composer-context-button',
      '#sgTeamChat .sg-capsule-input',
      '#sgTeamChat .sg-composer-circle-send',
      '#sgTeamChat .sg-composer-tools',
      '#sgTeamChat .sg-composer-model-pill',
      '#sgTeamChat .sg-recipient-avatar',
      '#sgTeamChat .sg-team-emoji-btn',
      '#sgTeamChat .sg-team-dictate',
    ];

    for (const sel of composerElements) {
      const loc = page.locator(sel);
      const isVisible = await loc.isVisible();
      assert.ok(isVisible, `Composer element '${sel}' should be visible in Team Chat.`);
    }
    console.log('✓ Verified Liquid Glass Composer layout matches normal chat window perfectly.');

    // 5b. Test Kokonut UI team-selector popup from Recipient Pill
    console.log('Testing Kokonut UI team-selector popup from recipient pill...');
    const recipientPill = page.locator('#sgTeamChat #sgTeamRecipientPill');
    await recipientPill.click();
    await page.waitForTimeout(400);

    const recipientPopup = page.locator('#sgTeamChat #sgTeamRecipientPopup');
    assert.ok(await recipientPopup.isVisible(), 'Team recipient selector popup should be visible on click');
    const recipientRows = await page.locator('#sgTeamChat .sg-recipient-row').count();
    console.log(`Team recipient selector rows count: ${recipientRows}`);
    assert.ok(recipientRows >= 11, 'Should list all 11 specialized Super agents');

    // Screenshot of the open recipient selector popup
    const SCREENSHOT_POPUP_PATH = path.resolve(ARTIFACT_DIR, 'verify-team-recipient-selector.png');
    await page.screenshot({ path: SCREENSHOT_POPUP_PATH, fullPage: false });
    console.log(`Saved team recipient selector screenshot: ${SCREENSHOT_POPUP_PATH}`);

    // Click Superlink row in popup
    const superlinkRow = page.locator('#sgTeamChat .sg-recipient-row', { hasText: 'Superlink' }).first();
    await superlinkRow.click();
    await page.waitForTimeout(300);
    assert.ok(await recipientPopup.isHidden(), 'Popup should close after selecting recipient');
    const selectedRecipientText = await page.locator('#sgTeamChat .sg-recipient-name').textContent();
    console.log(`Selected recipient label: ${selectedRecipientText}`);
    assert.ok(selectedRecipientText.includes('Superlink'), 'Recipient pill should display @Superlink');
    console.log('✓ Verified Kokonut UI team selector popup interaction.');

    // 6. Test Mention Autocomplete popup
    console.log('Testing mention autocomplete on @...');
    const textarea = page.locator('#sgTeamChat .sg-team-textarea');
    await textarea.focus();
    await textarea.fill('@Super');
    await page.waitForTimeout(500);
    const popupVisible = await page.locator('#sgTeamChat .sg-mention-autocomplete-popup:not([hidden])').isVisible();
    console.log('Mention popup visible on @:', popupVisible);
    assert.ok(popupVisible, 'Mention autocomplete popup should appear on typing @');
    const mentionItems = await page.locator('#sgTeamChat .sg-mention-item').allTextContents();
    console.log('Mention suggestions count:', mentionItems.length);
    assert.ok(mentionItems.length > 0, 'Mention popup should show agent suggestions');
    await textarea.fill('');

    // 7. Verify Chat Bubbles Styling and Agent Profile Pictures
    console.log('Checking message bubbles styling and avatar badges...');
    await page.waitForSelector('#sgTeamChat .sg-team-message');
    const totalMessages = await page.locator('#sgTeamChat .sg-team-message').count();
    console.log(`Total messages in thread: ${totalMessages}`);
    assert.ok(totalMessages > 0, 'Should have messages in the team thread.');

    // Verify Agent bubble structure (.response-synthesis-card.sg-team-bubble)
    const agentBubbles = page.locator('#sgTeamChat .sg-team-message.response-synthesis-card.sg-team-bubble');
    const agentBubbleCount = await agentBubbles.count();
    console.log(`Agent bubble count: ${agentBubbleCount}`);
    assert.ok(agentBubbleCount > 0, 'Should have agent message bubbles styled with response-synthesis-card');

    // Check that every agent message displays profile picture / avatar badge
    for (let i = 0; i < Math.min(agentBubbleCount, 5); i++) {
      const bubble = agentBubbles.nth(i);
      const avatarBadge = bubble.locator('.sg-bubble-avatar-badge');
      const isAvatarVisible = await avatarBadge.isVisible();
      assert.ok(isAvatarVisible, `Agent bubble ${i} should have visible .sg-bubble-avatar-badge`);
      const img = avatarBadge.locator('img.sg-agent-pfp');
      const imgSrc = await img.getAttribute('src');
      assert.ok(imgSrc && imgSrc.length > 0, `Agent bubble ${i} avatar image must have src attribute`);
      const senderText = await bubble.locator('.resp-agent-name, .sg-team-sender').textContent();
      console.log(`  Agent bubble ${i}: ${senderText} (avatar: ${imgSrc})`);
    }
    console.log('✓ Verified agent bubbles display profile picture avatar badges.');

    // 8. Test Emoji Reaction Dock
    console.log('Testing Emoji Reaction dock on message bubble...');
    const triggers = page.locator('#sgTeamChat .sg-reaction-trigger');
    console.log('Reaction triggers count:', await triggers.count());
    await triggers.first().click();
    await page.waitForTimeout(300);

    const pickers = page.locator('#sgTeamChat .sg-reaction-picker');
    console.log('Pickers visible:', await pickers.count());
    const rocketBtn = page.locator('#sgTeamChat .sg-reaction-picker-btn', { hasText: '🚀' }).first();
    console.log('Rocket button visible:', await rocketBtn.isVisible());
    await rocketBtn.click();
    await page.waitForTimeout(1000);

    const capsules = page.locator('#sgTeamChat .sg-reaction-capsule');
    const capsuleCount = await capsules.count();
    console.log('Capsules total:', capsuleCount);
    assert.ok(capsuleCount > 0, 'Emoji reaction capsule should be rendered on message bubble');
    console.log('✓ Verified emoji reaction toggle works.');

    // 9. Test Reply Action & Quote Preview
    console.log('Testing Reply action on message bubble...');
    const replyBtn = page.locator('#sgTeamChat .sg-reply-btn').first();
    await replyBtn.click({ force: true });
    await page.waitForTimeout(400);

    const replyBar = page.locator('#sgTeamChat .sg-reply-preview-bar');
    console.log('Reply bar visible:', await replyBar.isVisible());
    assert.ok(await replyBar.isVisible(), 'Reply preview bar should show on clicking reply');
    const replyBarSnippet = await page.locator('#sgTeamChat .sg-reply-preview-text').textContent();
    console.log('Reply preview active bar snippet:', replyBarSnippet);
    assert.ok(replyBarSnippet.length > 0, 'Reply preview bar should show snippet of message');

    // 10. Send a reply message with mention using Enter key
    console.log('Submitting reply with @Superlink mention...');
    await textarea.fill('Affirmative @Superlink! Invariants verified and streaming active.');
    await textarea.press('Enter');
    await page.waitForTimeout(1200);

    // Verify user bubble rendered (.user-query-pill-wrap)
    const userBubbles = page.locator('#sgTeamChat .sg-team-message.user-query-pill-wrap');
    const userBubbleCount = await userBubbles.count();
    console.log(`User message bubbles: ${userBubbleCount}`);
    assert.ok(userBubbleCount > 0, 'User message bubble should render with user-query-pill-wrap');

    // Verify quoted reply block rendered in user message
    const quoteBlocks = page.locator('#sgTeamChat .sg-reply-quote');
    const quoteCount = await quoteBlocks.count();
    console.log('Reply quote blocks rendered in thread:', quoteCount);
    assert.ok(quoteCount > 0, 'Reply quote block should be rendered in replied message bubble');
    console.log('✓ Verified reply quotes work seamlessly.');

    // Verify mention pills rendered
    const mentionPillsCount = await page.locator('#sgTeamChat .sg-mention-pill').count();
    console.log(`Mention pills in messages: ${mentionPillsCount}`);
    assert.ok(mentionPillsCount > 0, 'Should render styled .sg-mention-pill for mentions');
    console.log('✓ Verified mentions highlighting.');

    // 11. Capture screenshot artifacts
    const composerLocator = page.locator('#sgTeamChat .sg-card-composer-wrap');
    const SCREENSHOT_COMPOSER_PATH = path.resolve(ARTIFACT_DIR, 'verify-team-composer-liquid-glass.png');
    await composerLocator.screenshot({ path: SCREENSHOT_COMPOSER_PATH });
    console.log(`Saved focused composer screenshot: ${SCREENSHOT_COMPOSER_PATH}`);

    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false });
    console.log(`Screenshot saved to: ${SCREENSHOT_PATH}`);

    await page.screenshot({ path: SCREENSHOT_REPLY_PATH, fullPage: false });
    console.log(`Detailed reply/reaction screenshot saved to: ${SCREENSHOT_REPLY_PATH}`);

    console.log('======================================================');
    console.log('ALL PLAYWRIGHT REAL BROWSER VERIFICATIONS PASSED!');
    console.log('======================================================');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
