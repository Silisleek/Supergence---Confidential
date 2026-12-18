const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

function searchQuery(text) {
  const match = /^(?:(?:please|(?:can|would|could) you) )*(?:search(?: (?:the web|online|google|on chrome))? for|google) (.+)$/i.exec(text);
  if (!match) return null;
  const query = match[1].replace(/[.!?]+$/, '').replace(/,? (?:on|in|into|using|with) (?:the )?(?:google )?chrome(?: browser)?$/i, '').trim();
  if (!query || query.length > 300 || /\b(?:my (?:files|emails?|messages?|documents?)|this (?:page|window|document)|and then|(?:in|on) (?:my|the|this|gmail|youtube|outlook|slack|drive|firefox|edge))\b/i.test(query)) return null;
  return query;
}

function launchSearch(query, launch = spawn) {
  const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).map(root => path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    .find(file => existsSync(file));
  if (!chrome) return { ok: false, message: 'Chrome was not found.' };
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', query);
  return new Promise(resolve => {
    const child = launch(chrome, [url.href], { shell: false, detached: true, stdio: 'ignore' });
    child.once('error', () => resolve({ ok: false, message: 'Couldn’t start Chrome.' }));
    child.once('spawn', () => {
      child.unref();
      resolve({ ok: true, message: 'Sent the search to Chrome.' });
    });
  });
}

function resultNumber(text) {
  const match = /^(?:(?:please|(?:can|would|could) you) )*(?:open|click(?: on)?|follow|go to|visit) (?:the )?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) (?:search )?(?:link|result)(?: (?:from|in|on) (?:the |that |this )?(?:search(?: results?)?|results?|page|google))?[.!?]*$/i.exec(text);
  if (!match) return 0;
  const ordinal = match[1].toLowerCase();
  return parseInt(ordinal, 10) || ['first','second','third','fourth','fifth'].indexOf(ordinal) + 1;
}

function searchPlan(text) {
  const parts = text.split(/,? (?:and(?: then)?|then) (?=(?:open|click|follow|go to|visit)\b)/i);
  if (parts.length > 2) return null;
  const number = parts.length === 2 ? resultNumber(parts[1]) : 0;
  if (parts.length === 2 && !number) return null;
  const query = searchQuery(parts[0]);
  return query ? { query, number } : null;
}

module.exports = { searchPlan, launchSearch, resultNumber };
