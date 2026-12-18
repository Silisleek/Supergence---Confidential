import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalInput } from '../../client/scripts/live-control-audio.js';

function device(options = {}) {
  const turns = [],
    captions = [],
    states = [];
  let recognizer;
  class Recognition {
    static async available(query) {
      assert.equal(query.processLocally, true);
      return 'available';
    }
    get processLocally() {
      return this.local;
    }
    set processLocally(value) {
      this.local = value;
    }
    start() {
      assert(this.processLocally);
      recognizer = this;
      this.onstart();
    }
    abort() {
      this.released = true;
    }
    stop() {
      this.onend();
    }
    result(transcript, isFinal = true, isTrusted = true) {
      this.onresult({ isTrusted, results: [{ 0: { transcript }, isFinal }] });
    }
  }
  const mic = createLocalInput({
    Recognition,
    status: (state, reason) => states.push({ state, reason }),
    caption: (text) => captions.push(text),
    submit: (text) => turns.push(text),
    playbackBusy: () => false,
    recentSpeech: () => [{ text: 'This is a local test reply.', ts: Date.now() }],
    ...options,
  });
  return { mic, turns, captions, states, Recognition, get: () => recognizer };
}

test('missing or remote-only recognition and denied permission never start a fallback', async () => {
  for (const Recognition of [undefined, class Remote {}]) {
    const d = device({ Recognition });
    await d.mic.start();
    assert.match(d.states.at(-1).reason, /unavailable/);
    assert.equal(d.get(), undefined);
  }
  const d = device();
  await d.mic.start();
  const rec = d.get();
  rec.onerror({ error: 'not-allowed' });
  assert.match(d.states.at(-1).reason, /denied/);
  assert(rec.released);
  assert.deepEqual(d.turns, []);
});

test('thinking pauses and duplicate final segments wait for Done, then settle once', async () => {
  const d = device();
  await d.mic.start();
  const rec = d.get();
  rec.result('draft', false);
  rec.result('draft');
  assert.deepEqual(d.turns, []);
  rec.result('draft launch notes');
  rec.result('draft launch notes');
  const late = rec.onend;
  d.mic.finish();
  late();
  assert(rec.released);
  assert.deepEqual(d.turns, ['draft launch notes']);
});

test('untrusted, cut-off, interim and echo events never submit', async () => {
  for (const mode of ['untrusted', 'cutoff', 'interim', 'echo']) {
    const d = device();
    await d.mic.start();
    const rec = d.get();
    rec.result(
      mode === 'echo' ? 'This is a local test reply' : 'draft',
      mode !== 'interim',
      mode !== 'untrusted',
    );
    if (mode === 'cutoff') rec.onend();
    else d.mic.finish();
    assert(rec.released);
    assert.deepEqual(d.turns, []);
  }
});

test('release while availability is pending or recognition is live invalidates callbacks', async () => {
  const d = device();
  const checking = d.mic.start();
  d.mic.release();
  await checking;
  assert.equal(d.get(), undefined);
  await d.mic.start();
  const rec = d.get();
  const late = rec.onresult;
  d.mic.release();
  late({ isTrusted: true, results: [{ 0: { transcript: 'draft late' }, isFinal: true }] });
  assert(rec.released);
  assert.deepEqual(d.turns, []);
  assert.equal(d.captions.at(-1), '');
});
