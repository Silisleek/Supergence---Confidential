import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import express from 'express';
import { createController } from '../../electron/live/controller.cjs';
import { startVoiceSession } from '../../electron/live/voice-session.cjs';
import { planLiveAction } from '../../client/scripts/live-actions.js';
import { createSpeechSegmenter } from '../../client/scripts/live-microphone.js';
import { liveSettings, registerLivePlanner } from '../../server/routes/live-planner.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const target = { id: 'test-window', title: 'Untitled - Notepad', app: 'Notepad' };
function make(options = {}) {
  const calls = [];
  const { handle } = createController({
    plan: planLiveAction,
    notify: () => {},
    native: (action) => {
      calls.push(action);
      return { result: Promise.resolve({ ok: true, windows: [target], target, stamp: 456 }) };
    },
    workspace: (action) => {
      calls.push(action);
      return { ok: true };
    },
    ...options,
  });
  return { handle, calls };
}

test('Only named actions can be previewed. Draft and note contents remain literal.', () => {
  for (const command of [
    'open cmd.exe',
    'open Calculator && echo hello',
    'click OK',
    'delete all',
    'open https://example.com',
    'note \u202etest',
    'a'.repeat(3001),
  ])
    assert.equal(planLiveAction(command), null);
  assert.equal(planLiveAction('Please show the files panel').pane, 'files');
  assert.equal(planLiveAction('draft open Settings').text, 'open Settings');
  assert.equal(planLiveAction('Checklist tea, coffee').text, '[ ] tea\n[ ] coffee');
  assert.equal(planLiveAction('Open Notepad and write hello').text, 'hello');
  assert.equal(
    planLiveAction('Type in this window hello', { ...target, title: 'Saved - Notepad' }),
    null,
  );
  assert.equal(planLiveAction('Type in this window hello', target).op, 'fill');
});

test('Editing, stopping and ending revoke grants. Each review runs at most once.', async () => {
  const { handle, calls } = make();
  for (const type of ['invalidate', 'stop', 'review']) {
    const p = await handle('review', 'open files');
    await handle(type, 'open team');
    assert.equal((await handle('approve', p.grant)).ok, false);
  }
  assert.equal(calls.length, 0);
  const p = await handle('review', 'draft hello');
  const results = await Promise.all([handle('approve', p.grant), handle('approve', p.grant)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(calls.length, 1);
  const next = await handle('review', 'open Paint');
  await handle('end');
  assert.equal((await handle('approve', next.grant)).ok, false);
  assert.equal((await handle('review', 'open Paint')).ok, false);
  assert.equal(calls.length, 1);
});

test('Window selection is scoped to one list and changing it invalidates a move', async () => {
  const { handle, calls } = make();
  assert.equal((await handle('review', 'Move left')).choose, true);
  const { windows } = await handle('list');
  assert.equal(windows[0].id, undefined);
  assert.equal((await handle('select', target.id)).ok, false);
  assert.equal((await handle('select', windows[0].key)).ok, true);
  const proposed = await handle('review', 'Move left');
  assert.equal(proposed.detail, target.title);
  await handle('select', null);
  assert.equal((await handle('approve', proposed.grant)).ok, false);
  assert.equal((await handle('select', windows[0].key)).ok, false);
  assert.deepEqual(calls, [{ op: 'list' }]);
});

test('Two-step placement binds to the actual new window and preserves the human input stamp', async () => {
  const { handle, calls } = make();
  const p = await handle('review', 'Open Notepad on the right');
  await handle('approve', p.grant);
  assert.deepEqual(calls[1], { op: 'right', id: target.id, title: target.title, stamp: 456 });
});

test('Stop preempts a launch and ignores late success without dispatching the move', async () => {
  let finish, signal;
  const calls = [];
  const { handle } = make({
    native: (action, s) => {
      calls.push(action);
      signal = s;
      return {
        result: new Promise((resolve) => {
          finish = resolve;
        }),
      };
    },
  });
  const p = await handle('review', 'Open Paint on the left');
  const job = handle('approve', p.grant);
  await handle('stop');
  assert(signal.aborted);
  finish({ ok: true, target });
  assert((await job).stale);
  assert.equal(calls.length, 1);
});

test('No speech callbacks survive End and model output cannot authorize itself', async () => {
  let finish, progress;
  const events = [];
  const { handle, calls } = make({
    notify: (e) => events.push(e),
    model: async () => ({ command: 'open Calculator' }),
    native: (_a, _s, cb) => {
      progress = cb;
      return {
        result: new Promise((resolve) => {
          finish = resolve;
        }),
      };
    },
  });
  const plan = await handle('plan', { text: 'compute', digest: 'f'.repeat(64) });
  assert(plan.grant);
  assert.deepEqual(calls, []);
  const turn = handle('listen');
  await handle('end');
  progress({ caption: 'unexpected' });
  finish({ ok: true, text: 'Open Paint' });
  assert((await turn).stale);
  assert.deepEqual(events, []);
});

test('A direct spoken launch bypasses desktop capture and the provider', async () => {
  const calls = [];
  const { handle } = make({
    native: (action) => {
      calls.push(action.op);
      return {
        result: Promise.resolve(action.op === 'listen'
          ? { ok: true, text: 'Open Calculator.' }
          : { ok: true, message: 'Opened Calculator.' }),
      };
    },
    model: () => assert.fail('Local launch must stay local'),
  });
  assert.equal((await handle('voice', { digest: 'f'.repeat(64) })).message, 'Opened Calculator.');
  assert.deepEqual(calls, ['listen', 'open']);
});

test('Spoken desktop work reobserves after approval and stops at each proposed effect', async () => {
  const calls = [];
  let next = 0;
  const { handle } = make({
    overlayId: '123',
    native: (action) => {
      calls.push(action.op);
      const result = {
        listen: { ok: true, text: 'Fill Project and select Details.' },
        desktop: {
          ok: true, target, jpeg: '/9j/abc=',
          controls: [
            { key: 'field-key', name: 'Project', verb: 'Fill', state: '' },
            { key: 'check-key', name: 'Details', verb: 'Check', state: 'Off' },
          ],
        },
        control: { ok: true, message: 'Verified.' },
      }[action.op];
      if (action.op === 'desktop') assert.equal(action.id, '123');
      return { result: Promise.resolve(result) };
    },
    model: async ({ view }) => {
      assert.equal(view.desktop, true);
      assert.equal(view.controls[0].key, undefined);
      assert.equal(view.completed.length, next);
      return next++ === 0 ? { control: 1, text: 'Example', more: true } : { control: 2 };
    },
  });
  assert.equal((await handle('voice')).ok, false);
  assert.deepEqual(calls, ['listen']);
  const first = await handle('voice', { digest: 'f'.repeat(64) });
  assert.equal(first.text, 'Example');
  assert.deepEqual(calls, ['listen', 'listen', 'desktop']);
  const second = await handle('approve', first.grant);
  assert.match(second.label, /Check.*Details/);
  assert.deepEqual(calls, ['listen', 'listen', 'desktop', 'control', 'desktop']);
  await handle('stop');
  assert.equal((await handle('approve', second.grant)).ok, false);
  assert.equal(calls.filter((call) => call === 'control').length, 1);
});

test('A hands-free session accepts successive utterances and stops its microphone by voice', async () => {
  const calls = [];
  const updates = [];
  let hear, signal, ended;
  const session = startVoiceSession({
    controller: {
      async handle(type, value) {
        calls.push([type, value?.text]);
        return { ok: true, message: 'Ready' };
      },
    },
    microphone: (_request, audioSignal, receive) => {
      hear = receive;
      signal = audioSignal;
      return { result: Promise.resolve().then(() => new Promise(() => {})) };
    },
    notify: (update) => updates.push(update),
    ended: (result) => { ended = result; },
  });
  hear({ listening: true });
  for (const text of ['Show Files', 'Show Team']) {
    hear({ utterance: text });
    await Promise.resolve();
    assert.equal(updates.at(-1).voiceResult.ok, true);
    assert.equal(signal.aborted, false);
  }
  hear({ utterance: 'Stop listening' });
  await Promise.resolve();
  assert.equal(signal.aborted, true);
  assert.equal(ended.ok, true);
  hear({ utterance: 'Show Activity' });
  assert.deepEqual(calls, [['utterance', 'Show Files'], ['utterance', 'Show Team'], ['stop', undefined]]);
  assert.equal(session.approve('unknown'), undefined);
});

test('Hands-free planning applies an observed navigation control and keeps other proposals reviewable', async () => {
  const calls = [];
  const { handle } = make({
    native: (action) => {
      calls.push(action.op);
      return { result: Promise.resolve({
        ok: true, target, jpeg: '/9j/abc=',
        controls: [
          { key: 'details', name: 'Show details', verb: 'Check', state: 'Off' },
          { key: 'submit', name: 'Submit order', verb: 'Press', state: '' },
        ],
      }) };
    },
    model: async ({ text }) => ({ control: text === 'Show details' ? 1 : 2 }),
  });
  const digest = 'f'.repeat(64);
  assert.equal((await handle('utterance', { digest, text: 'Show details' })).ok, true);
  const sensitive = await handle('utterance', { digest, text: 'Submit order' });
  assert(sensitive.grant);
  assert.deepEqual(calls, ['observe', 'front', 'control', 'desktop']);
});

test('An exact button name skips vision, keeps review and rejects duplicate labels', async () => {
  const controls = [{ key: 'a', name: 'Continue', verb: 'Press', state: '' }];
  const { handle } = make({
    native: ({ op }) => {
      assert.equal(op, 'observe');
      return { result: Promise.resolve({ ok: true, target, controls }) };
    },
    model: () => assert.fail('Unexpected vision request'),
  });
  const request = { text: 'Click the Continue button.', digest: 'f'.repeat(64) };
  assert.ok((await handle('utterance', request)).grant);
  await handle('stop');
  controls.push({ ...controls[0], key: 'b' });
  assert.match((await handle('utterance', request)).message, /Several controls/);
});

test('Live routes a split Chrome search once and ignores background statements', async () => {
  const queries = [];
  const updates = [];
  const controller = createController({
    plan: planLiveAction, notify() {},
    native: () => assert.fail('Unexpected desktop capture'),
    search: async query => { queries.push(query); return { ok: true }; },
  });
  const session = startVoiceSession({
    controller, browserAudio: true, digest: 'f'.repeat(64),
    microphone: ({ text }) => ({ result: Promise.resolve({ text }) }),
    notify: update => updates.push(update),
  });
  for (const phrase of ['And also, we can start there.', 'Can you search for Minecraft?', 'On Chrome.', 'Search for C++ in Chrome.']) {
    await session.audio(phrase);
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(queries, ['Minecraft', 'C++']);
  assert.equal(updates.filter(update => update.voiceResult?.ok).length, 3);
  assert.equal(updates.filter(update => update.unrecognized).length, 1);
  await session.stop();
});

test('A result follow-up binds to the spoken query and skips the vision provider', async () => {
  const queries = [];
  const { handle, calls } = make({
    search: async query => { queries.push(query); return { ok: true }; },
    model: () => assert.fail('No remote planning for Chrome result navigation'),
  });
  const say = text => handle('utterance', { text, digest: 'f'.repeat(64) });
  assert.equal((await say('Open the first result')).ok, false);
  assert.equal((await say('Search for Minecraft into Chrome.')).ok, true);
  assert.deepEqual(queries, ['Minecraft']);
  await say('Open first link from the search.');
  await say('Can you click on the second search result?');
  assert.deepEqual(calls.map(({op,text,number}) => [op,text,number]), [
    ['searchResult','Minecraft',1], ['searchResult','Minecraft',2],
  ]);
  await say('Search for blue whales in Chrome and open the first result.');
  assert.equal(queries.at(-1), 'blue whales');
  assert.deepEqual(calls.at(-1), { op:'searchResult', id:undefined, text:'blue whales', number:1, automatic:true });
});

test('Live model preferences bind consent to the selected model and leave chat unchanged', t => {
  const folder = mkdtempSync(join(tmpdir(), 'live-prefs-'));
  t.after(() => rmSync(folder, { recursive:true, force:true }));
  const file = join(folder, 'live-model.json');
  const chat = { model:'chat', baseURL:'https://provider.example/v1', digest:'test' };
  assert.equal(liveSettings(chat, file), chat);
  writeFileSync(file, JSON.stringify({ baseURL:chat.baseURL, chatModel:'chat', model:'fast' }));
  const live = liveSettings(chat, file);
  assert.equal(live.model, 'fast');
  assert.notEqual(live.digest, chat.digest);
  assert.equal(chat.model, 'chat');
  assert.equal(liveSettings({ ...chat, model:'different' }, file).model, 'different');
  assert.equal(liveSettings({ ...chat, baseURL:'https://other.example' }, file).model, 'chat');
});

test('A new question replaces a stalled visual request and late replies are ignored', async () => {
  const first = Promise.withResolvers();
  const events = [];
  const session = startVoiceSession({
    browserAudio: true,
    microphone: ({ text }) => ({ result: Promise.resolve({ text }) }),
    controller: {
      waitingForVision: () => true,
      async handle(type, value) {
        if (type === 'stop') return { ok: true };
        return value.text === 'Describe this' ? first.promise : { answer: value.text };
      },
    },
    notify: update => { if (update.voiceResult) events.push(update.voiceResult.answer); },
  });
  await session.audio('Describe this');
  await session.audio('What changed?');
  first.resolve({ answer: 'old' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['What changed']);
  await session.stop();
});

test('The microphone buffers two separate speech turns without treating silence as a command', () => {
  const blocks = [];
  let speaking = 0;
  const push = createSpeechSegmenter({
    onSpeech: () => { speaking++; },
    onAudio: (block) => blocks.push(block),
  });
  const silence = new Float32Array(1024);
  const speech = silence.map((_, index) => Math.sin(index / 5) / 5);
  for (let index = 0; index < 15; index++) push(silence);
  assert.equal(blocks.length, 0);
  for (let turn = 0; turn < 2; turn++) {
    for (let index = 0; index < 5; index++) push(speech);
    for (let index = 0; index < 7; index++) push(silence);
    assert.equal(blocks.length, turn);
    push(silence);
    assert.equal(blocks.length, turn + 1);
  }
  assert.equal(speaking, 2);
  assert.equal(blocks.length, 2);
  assert(blocks.every((block) => block.some((sample) => sample !== 0)));
});

test('Voice onset prepares recognition, never dispatches partial speech, and stops with the session', async () => {
  const events = [];
  let prepared;
  const session = startVoiceSession({
    browserAudio: true,
    prepareSpeech(signal) { prepared = signal; events.push('prepare'); },
    microphone(request, signal) {
      assert.equal(signal, prepared);
      events.push(request.text);
      return { result: Promise.resolve({ text: 'Show files' }) };
    },
    controller: { async handle(type) { events.push(type); return { ok: true }; } },
    notify() {},
  });
  session.signal();
  assert.deepEqual(events, ['prepare']);
  await session.audio('complete');
  await session.stop();
  session.signal();
  assert.equal(prepared.aborted, true);
  assert.deepEqual(events, ['prepare', 'complete', 'utterance', 'stop']);
});

test('Live retains speech that arrives during transcription and planning', async () => {
  const firstSpeech = Promise.withResolvers();
  const noiseProcessed = Promise.withResolvers();
  const firstAction = Promise.withResolvers();
  const nextAction = Promise.withResolvers();
  const seen = [];
  const session = startVoiceSession({
    browserAudio: true,
    controller: {
      async handle(type, value) {
        if (type === 'stop') return { ok: true };
        seen.push(value.text);
        if (seen.length === 1) return firstAction.promise;
        nextAction.resolve();
        return { ok: true };
      },
    },
    microphone: ({ text }) => {
      if (text === 'first') return { result: firstSpeech.promise };
      if (text === 'noise') noiseProcessed.resolve();
      return { result: Promise.resolve({ text: text === 'second' ? 'Show team' : '' }) };
    },
    notify() {},
    ended() {},
  });
  const running = session.audio('first');
  await session.audio('second');
  await session.audio('noise');
  firstSpeech.resolve({ text: 'Show files' });
  await running;
  await noiseProcessed.promise;
  assert.deepEqual(seen, ['Show files']);
  firstAction.resolve({ ok: true });
  await nextAction.promise;
  assert.deepEqual(seen, ['Show files', 'Show team']);
  await session.stop();
});

test('A local voice command takes over from a stalled model or pending review', async () => {
  const original = Promise.withResolvers();
  const seen = [];
  const events = [];
  const session = startVoiceSession({
    browserAudio: true,
    controller: {
      isLocalCommand: (text) => planLiveAction(text)?.op === 'pane',
      handle(type, value) {
        seen.push(type === 'utterance' ? value.text : type);
        if (value?.text === 'Read the screen') return original.promise;
        if (value?.text === 'Draft hello') return Promise.resolve({ ok: true, grant: 'review' });
        return Promise.resolve({ ok: true });
      },
    },
    microphone: ({ text }) => ({ result: Promise.resolve({ text }) }),
    notify: (event) => events.push(event),
    ended() {},
  });
  await session.audio('Read the screen');
  await session.audio('Show me my files');
  await Promise.resolve();
  original.resolve({ ok: true, answer: 'Old response' });
  await session.audio('Draft hello');
  await session.audio('Show team');
  await Promise.resolve();
  assert.deepEqual(seen, ['Read the screen', 'stop', 'Show me my files', 'Draft hello', 'stop', 'Show team']);
  assert(!events.some((event) => event.voiceResult?.answer === 'Old response'));
  assert.equal(session.approve('review'), undefined);
  await session.stop();
});

test('The planner pairs a warm frame with current controls and falls back when the active app changes', async () => {
  const requests = [];
  const seen = [];
  const { handle } = make({
    native: (action) => {
      requests.push(action.op);
      return { result: Promise.resolve({ ok: true, target, controls: [], jpeg: '/9j/fresh' }) };
    },
    model: async ({ view }) => {
      seen.push(view.jpeg);
      return { answer: 'Read the desktop.' };
    },
  });
  const speech = { text: 'What is on the desktop?', digest: 'f'.repeat(64) };
  await handle('utterance', { ...speech, frame: () => ({ targetId: target.id, jpeg: '/9j/warm' }) });
  await handle('utterance', { ...speech, frame: () => ({ targetId: 'previous-app', jpeg: '/9j/old' }) });
  assert.deepEqual(seen, ['/9j/warm', '/9j/fresh']);
  assert.deepEqual(requests, ['observe', 'observe', 'desktop']);
});

test('A request to read window text uses local OCR without asking the provider', async () => {
  const seen = [];
  const { handle } = make({
    native: (action) => {
      seen.push(action.op);
      return { result: Promise.resolve({ ok: true, text: 'BLUE 6137' }) };
    },
    readText: () => assert.fail('Window OCR runs in the capture helper'),
    model: () => assert.fail('Reading visible text must stay local'),
  });
  const reply = await handle('utterance', {
    text: 'Read the text in the test window.',
    digest: 'f'.repeat(64),
  });
  assert.deepEqual(reply, { ok: true, answer: 'BLUE 6137', engine: 'windows-ocr' });
  assert.deepEqual(seen, ['readWindow']);
});

test('Planner uses the reviewed endpoint exactly once and excludes window context', async (t) => {
  const old = process.env.SIS_SESSION_SECRET;
  process.env.SIS_SESSION_SECRET = 'test-only';
  t.after(() => {
    if (old === undefined) delete process.env.SIS_SESSION_SECRET;
    else process.env.SIS_SESSION_SECRET = old;
  });
  async function start(app) {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    return 'http://127.0.0.1:' + server.address().port;
  }
  const requests = [];
  const provider = express();
  provider.use(express.json());
  provider.post('/chat/completions', (req, res) => {
    requests.push(req.body);
    const image = Array.isArray(req.body.messages[1].content);
    const content = image ? '{"control":1,"more":true}' : 'draft test';
    res.json({ choices: [{ message: { content } }] });
  });
  const baseURL = await start(provider);
  const app = express();
  app.use(express.json());
  const digest = 'd'.repeat(64);
  registerLivePlanner(app, {
    current: () => ({ baseURL, model: 'test', digest }),
    validateProviderEndpoint: (url) => ({ endpoint: url }),
    resolveProviderKey: () => 'test-key',
  });
  const url = (await start(app)) + '/api/live/plan';
  assert.equal((await fetch(url)).status, 403);
  const headers = { 'content-type': 'application/json', 'x-sis-live': 'test-only' };
  const send = (hash) =>
    fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'hello', digest: hash, target }),
    });
  assert.equal((await send('changed')).status, 409);
  assert.equal(requests.length, 0);
  assert.deepEqual(await (await send(digest)).json(), { command: 'draft test' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].messages[1].content, 'hello');
  assert(!JSON.stringify(requests).includes(target.title));
  const desktop = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      text: 'Show details',
      digest,
      view: {
        desktop: true, jpeg: '/9j/abc=', completed: ['Open the app'],
        controls: [{ id: 1, name: 'Details', verb: 'Check', state: 'Off' }],
      },
    }),
  });
  assert.deepEqual(await desktop.json(), { control: 1, more: true });
  assert.equal(requests[1].max_tokens, 4096);
  assert.match(requests[1].messages[1].content[0].text, /Open the app/);
  assert.equal(requests[1].messages[1].content[1].type, 'image_url');
});

test('Window context is local until sent, is used once and excludes native identities', async () => {
  const digest = 'f'.repeat(64);
  const nativeCalls = [];
  const sent = [];
  const { handle } = make({
    native: (action) => {
      nativeCalls.push(action);
      const result =
        action.op === 'list'
          ? { windows: [target] }
          : action.op === 'inspect'
            ? {
                jpeg: '/9j/demo',
                controls: [{ key: 'native-key', name: 'Project', state: '', verb: 'Fill' }],
              }
            : {};
      return { result: Promise.resolve({ ok: true, ...result }) };
    },
    model: async (body) => {
      if (!body) return { digest, model: 'test', url: 'http://localhost' };
      sent.push(body);
      return { control: 1, text: 'Blue 1234' };
    },
  });
  const { windows } = await handle('list');
  await handle('select', windows[0].key);
  const view = await handle('inspect');
  assert.equal(view.controls[0].key, undefined);
  assert.deepEqual(sent, []);
  const authorization = { text: 'Fill Project', token: view.token, digest, image: false };
  const proposal = await handle('plan', authorization);
  assert.equal(proposal.text, 'Blue 1234');
  assert.equal(sent[0].view.jpeg, null);
  assert(!JSON.stringify(sent[0]).includes('native-key'));
  assert.deepEqual(
    nativeCalls.map((a) => a.op),
    ['list', 'inspect'],
  );
  assert((await handle('plan', authorization)).stale);
  await handle('approve', proposal.grant);
  assert.equal(nativeCalls.at(-1).key, 'native-key');
  assert((await handle('approve', proposal.grant)).stale);
});

test('Speech segmenter emits normalized voice levels for orb reactivity', () => {
  const levels = [];
  const segment = createSpeechSegmenter({
    onSpeech: () => {},
    onAudio: () => {},
    onLevel: (level) => levels.push(level),
  });
  segment(new Float32Array(1024).fill(0));
  segment(new Float32Array(1024).fill(0.05));
  segment(new Float32Array(1024).fill(0.5));
  assert.equal(levels.length, 3);
  assert.equal(levels[0], 0);
  assert(levels[1] > 0 && levels[1] < 1);
  assert.equal(levels[2], 1);
});
