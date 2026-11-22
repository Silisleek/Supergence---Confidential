const message = document.querySelector('#message');
const send = document.querySelector('#send');
const form = document.querySelector('#composer');
const thread = document.querySelector('#thread');
const greeting = document.querySelector('#greeting');
const chatName = document.querySelector('#chatName');
const voiceNote = document.querySelector('#voiceNote');
const workspace = document.querySelector('.workspace');
const recent = document.querySelector('#recent');
const recentEmpty = document.querySelector('#recentEmpty');
const fileList = document.querySelector('#fileList');
const filesEmpty = document.querySelector('#filesEmpty');
const fileSearch = document.querySelector('#fileSearch');
const files = [];

function resize() {
  message.style.height = 'auto';
  message.style.height = `${Math.min(message.scrollHeight, 160)}px`;
  send.disabled = message.value.trim().length === 0;
  send.classList.toggle('is-ready', !send.disabled);
}

message.addEventListener('input', resize);
message.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

function addBubble(text, who) {
  const item = document.createElement('p');
  item.className = `bubble ${who}`;
  item.textContent = text;
  thread.append(item);
  thread.scrollTop = thread.scrollHeight;
}

function rememberChat(title) {
  const item = document.createElement('li');
  item.textContent = title;
  recent.prepend(item);
  recentEmpty.hidden = true;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = message.value.trim();
  if (!text) return;
  greeting.hidden = true;
  const title = text.length > 32 ? `${text.slice(0, 32)}…` : text;
  if (chatName.textContent === 'New conversation') chatName.textContent = title;
  rememberChat(title);
  addBubble(text, 'user');
  message.value = '';
  resize();
  addBubble('This is the Claude-styled preview. The live workspace is still the dark Supergence app.', 'assistant');
});

document.querySelector('#newChat').addEventListener('click', () => {
  thread.querySelectorAll('.bubble').forEach((node) => node.remove());
  greeting.hidden = false;
  chatName.textContent = 'New conversation';
  message.value = '';
  resize();
  message.focus();
});

document.querySelector('#modeChat').addEventListener('click', () => setMode(false));
document.querySelector('#modeVoice').addEventListener('click', () => setMode(true));

function setMode(voice) {
  document.querySelector('#modeChat').classList.toggle('is-on', !voice);
  document.querySelector('#modeVoice').classList.toggle('is-on', voice);
  document.querySelector('#modeChat').setAttribute('aria-pressed', String(!voice));
  document.querySelector('#modeVoice').setAttribute('aria-pressed', String(voice));
  form.hidden = voice;
  voiceNote.hidden = !voice;
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((item) => {
      const on = item === tab;
      item.classList.toggle('is-on', on);
      item.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('.tool-panel').forEach((panel) => {
      const on = panel.id === `panel-${tab.dataset.panel}`;
      panel.hidden = !on;
      panel.classList.toggle('is-on', on);
    });
    placeThumb();
  });
});

function placeThumb(immediate = false) {
  const bar = document.querySelector('.tool-tabs');
  const active = bar?.querySelector('.tab.is-on');
  if (!bar || !active) return;
  let thumb = bar.querySelector('.tool-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'tool-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    bar.prepend(thumb);
  }
  const barBox = bar.getBoundingClientRect();
  const tabBox = active.getBoundingClientRect();
  if (immediate) thumb.style.transition = 'none';
  thumb.style.width = `${tabBox.width}px`;
  thumb.style.transform = `translateX(${tabBox.left - barBox.left + bar.scrollLeft}px)`;
  if (immediate) requestAnimationFrame(() => { thumb.style.transition = ''; });
}

placeThumb(true);

const expand = document.querySelector('#expandTools');
expand.addEventListener('click', () => {
  const open = workspace.classList.toggle('is-wide');
  expand.setAttribute('aria-pressed', String(open));
});

document.querySelector('#closeTools').addEventListener('click', () => {
  workspace.classList.add('is-closed');
  workspace.classList.remove('is-wide');
  expand.setAttribute('aria-pressed', 'false');
  document.querySelector('#reopenTools').hidden = false;
});

document.querySelector('#reopenTools').addEventListener('click', () => {
  workspace.classList.remove('is-closed');
  document.querySelector('#reopenTools').hidden = true;
});

const dayStatus = document.querySelector('#dayStatus');
const cal = document.querySelector('#cal');
const today = new Date();
const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
const lead = (monthStart.getDay() + 6) % 7;
for (const name of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) {
  const label = document.createElement('span');
  label.className = 'name';
  label.textContent = name;
  cal.append(label);
}
for (let i = 0; i < lead; i += 1) cal.append(document.createElement('span'));
for (let day = 1; day <= days; day += 1) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = String(day);
  const date = new Date(today.getFullYear(), today.getMonth(), day);
  const label = date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  button.setAttribute('aria-label', label);
  if (day === today.getDate()) button.classList.add('is-today');
  button.addEventListener('click', () => {
    cal.querySelectorAll('button').forEach((item) => item.classList.toggle('is-picked', item === button));
    dayStatus.textContent = `No messages on ${label}.`;
  });
  cal.append(button);
}
dayStatus.textContent = 'No messages this month.';

const history = [];
let historyIndex = -1;
const address = document.querySelector('#browserAddress');
const browserStatus = document.querySelector('#browserStatus');

function showAddress(value) {
  address.value = value;
  browserStatus.textContent = value
    ? `${value} opens in the live workspace.`
    : 'Browser is closed.';
}

function visit(value) {
  const next = value.trim();
  if (!next) return;
  history.splice(historyIndex + 1);
  history.push(next);
  historyIndex = history.length - 1;
  showAddress(next);
}

document.querySelector('#browserForm').addEventListener('submit', (event) => {
  event.preventDefault();
  visit(address.value);
});
document.querySelector('#browserBack').addEventListener('click', () => {
  if (historyIndex <= 0) return;
  historyIndex -= 1;
  showAddress(history[historyIndex]);
});
document.querySelector('#browserForward').addEventListener('click', () => {
  if (historyIndex >= history.length - 1) return;
  historyIndex += 1;
  showAddress(history[historyIndex]);
});
document.querySelector('#browserReload').addEventListener('click', () => {
  if (historyIndex < 0) return;
  showAddress(history[historyIndex]);
});

function renderFiles() {
  const query = fileSearch.value.trim().toLowerCase();
  fileList.replaceChildren();
  const shown = files.filter((name) => name.toLowerCase().includes(query));
  filesEmpty.hidden = shown.length > 0;
  filesEmpty.textContent = files.length === 0 ? 'No files yet.' : 'No matching files.';
  for (const name of shown) {
    const item = document.createElement('li');
    item.textContent = name;
    fileList.append(item);
  }
}

document.querySelector('#addFiles').addEventListener('click', () => {
  document.querySelector('#fileInput').click();
});
document.querySelector('#fileInput').addEventListener('change', (event) => {
  for (const file of event.target.files) {
    if (!files.includes(file.name)) files.push(file.name);
  }
  event.target.value = '';
  fileSearch.value = '';
  renderFiles();
  document.querySelector('[data-panel="files"]').click();
});
fileSearch.addEventListener('input', renderFiles);

const teamLog = document.querySelector('#teamLog');
document.querySelector('#teamForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const field = document.querySelector('#teamMessage');
  const text = field.value.trim();
  if (!text) return;
  teamLog.querySelector('.empty')?.remove();
  const item = document.createElement('p');
  item.className = 'mine';
  item.textContent = text;
  teamLog.append(item);
  field.value = '';
  teamLog.scrollTop = teamLog.scrollHeight;
});

document.querySelector('#memRefresh').addEventListener('click', () => {
  document.querySelector('#memCounts').textContent = 'No memory loaded';
  document.querySelector('#memUsage').textContent = 'Checked just now. No recent memory activity for this chat.';
  document.querySelector('#memDetail').textContent = 'Select a node to inspect its memory.';
});

resize();
