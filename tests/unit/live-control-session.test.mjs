import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSession } from '../../client/scripts/live-control-session.js';

function setup(options = {}) {
  const panels = { draft: { value: '' }, checklist: { value: '' } };
  const waits = [],
    writes = [],
    chunks = [],
    signals = [];
  let seq = 0;
  const audio = {
    play(done) {
      chunks.push(done);
    },
    cancel() {
      this.canceled = (this.canceled || 0) + 1;
    },
    release() {
      this.released = true;
    },
  };
  const context = {
    resolve: (target) => panels[target],
    read: (output) => output.value,
    write(output, text) {
      writes.push(text);
      output.value = text;
    },
  };
  const live = createLiveSession({
    context,
    audio,
    delay: (ctx) =>
      new Promise((resolve) => {
        signals.push(ctx.signal);
        waits.push(resolve);
      }),
    ...options,
  });
  const state = () => live.snapshot();
  const input = (text, extra = {}) =>
    live.input({
      id: state().id,
      epoch: state().epoch,
      seq: ++seq,
      type: 'final',
      source: 'typed',
      text,
      ...extra,
    });
  const ticket = (i = 0) => ({ ...state().tasks[i], id: state().id, epoch: state().epoch });
  const flush = async () => {
    waits.splice(0).forEach((resolve) => resolve());
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { live, state, input, ticket, flush, writes, panels, signals, audio, chunks, context };
}

test('local demo isolates playback, queries and task cancellation', async () => {
  const { live, input, ticket, flush, writes, signals, state, audio, chunks } = setup();
  input('draft Team update');
  live.approve(ticket());
  input('checklist Release');
  live.approve(ticket(1));
  input('status');
  assert.match(state().notice, /draft · Running.*checklist · Running/);
  live.play();
  live.interrupt();
  live.play();
  chunks[0](new Error('late callback'));
  assert(state().speaking);
  live.interrupt();
  assert.equal(audio.canceled, 2);
  assert(signals.every((s) => !s.aborted));
  live.stop(ticket(1));
  assert(signals[1].aborted && !signals[0].aborted);
  await flush();
  assert.deepEqual(writes, ['Team update']);
  assert.deepEqual(
    state().tasks.map((t) => t.state),
    ['Completed', 'Stopped'],
  );
  live.end();
  assert(audio.released);
});

test('partial captions never dispatch, repeated finals and untrusted routes do nothing', async () => {
  const { live, input, state, ticket, flush, writes } = setup();
  const speech = { source: 'speech', turn: 7 };
  input('draft stop all', { ...speech, type: 'partial' });
  assert.equal(state().tasks.length, 0);
  assert(input('draft stop all', speech));
  assert(!input('checklist', speech));
  assert(!input('checklist', { seq: 1, source: 'speech', turn: 8 }));
  for (const event of [
    { source: 'page' },
    { id: 'other-window' },
    { type: 'approve' },
    { epoch: 0 },
  ])
    assert(!input('draft', event));
  assert(!input('approve', { ...speech, turn: 9 }));
  assert(!input('z'.repeat(181)));
  assert.deepEqual(writes, []);
  live.approve(ticket());
  await flush();
  assert.deepEqual(writes, ['stop all']);
  assert.equal(state().tasks.length, 1);
  live.end();
});

test('retarget cancels running revision and requires fresh approval', async () => {
  const { live, input, ticket, flush, writes } = setup();
  input('draft First');
  const old = ticket();
  assert(live.approve(old));
  assert(live.revise(old, 'checklist', 'Release'));
  assert(!live.approve(old));
  assert(!live.approve({ ...ticket(), revision: old.revision }));
  assert(!live.revise(ticket(), 'shell', 'launch'));
  await flush();
  assert.deepEqual(writes, []);
  assert(live.approve(ticket()));
  await flush();
  assert.deepEqual(writes, ['Prepare Release\nReview Release\nConfirm Release']);
  live.end();
});

test('takeover, removal and replacement invalidate even identical-looking targets', async () => {
  for (const phase of ['review', 'running', 'missing']) {
    const { live, input, ticket, flush, panels, writes } = setup();
    input('draft Do not apply');
    if (phase === 'review') {
      panels.draft.value = 'Manual edit';
      assert(!live.approve(ticket()));
    } else {
      live.approve(ticket());
      panels.draft = phase === 'missing' ? null : { value: '' };
    }
    await flush();
    assert.deepEqual(writes, []);
    live.end();
  }
});

test('contention and capacity have no hidden queue', async () => {
  const { live, input, state, ticket, flush, writes } = setup();
  input('draft');
  assert(!input('draft Duplicate'));
  assert.match(state().notice, /busy/);
  input('checklist');
  assert(!input('draft Excess'));
  assert.match(state().notice, /Two tasks/);
  live.approve(ticket());
  assert(!live.revise(ticket(), 'checklist', 'Busy'));
  await flush();
  assert.deepEqual(writes, []);
  assert.equal(state().tasks.length, 2);
  live.end();
});

test('Stop during write or verification preserves observed results and unknown effects', async () => {
  for (const phase of ['write', 'verify', 'failed']) {
    const { live, input, ticket, flush, writes, context, panels, state } = setup();
    const original = context.write;
    context.write = (output, value) => {
      original(output, value);
      if (phase === 'write') live.stop(ticket());
      if (phase === 'verify') queueMicrotask(() => live.stopAll());
      if (phase === 'failed') throw new Error('uncertain');
    };
    input('draft Already done');
    live.approve(ticket());
    await flush();
    assert.equal(panels.draft.value, 'Already done');
    assert.equal(writes.length, 1);
    assert.equal(state().tasks[0].state, phase === 'failed' ? 'Unknown' : 'Completed');
    live.end();
  }
});

test('stop all fences both tasks before abort callbacks and closes old event epochs', async () => {
  const { live, input, ticket, flush, writes, signals, state } = setup();
  input('draft First');
  input('checklist Second');
  live.approve(ticket());
  live.approve(ticket(1));
  const old = ticket(1);
  signals[0].addEventListener('abort', () => assert.notEqual(state().epoch, old.epoch));
  live.stopAll();
  assert(!input('draft late', { epoch: old.epoch }));
  assert(!live.approve(old));
  assert(signals.every((s) => s.aborted));
  await flush();
  assert.deepEqual(writes, []);
  live.end();
});

test('app close, restart, muted input and unavailable playback keep typed work isolated', async () => {
  const { live, input, ticket, flush, writes, state, audio, chunks } = setup();
  live.play();
  chunks[0](new Error('device unavailable'));
  assert.match(state().notice, /unavailable/);
  live.mute();
  assert(!input('draft', { source: 'speech', turn: 1 }));
  input('draft');
  const old = ticket();
  live.approve(old);
  live.play();
  live.end();
  chunks[1]();
  assert(audio.released && !state().speaking);
  assert(!input('draft'));
  await flush();
  assert.deepEqual(writes, []);
  const fresh = setup();
  assert(!fresh.input('draft', { id: old.id }));
  assert(!fresh.live.approve(old));
  assert.deepEqual(fresh.state().tasks, []);
  fresh.live.end();
});

test('monotonic fixture measurements (no hardware or model)', async (t) => {
  const samples = { output: [], silence: [], block: [], verify: [], interrupted: [] };
  const measure = (name, value) => samples[name].push(value);
  for (let i = 0; i < 50; i++) {
    const { live, input, ticket, flush, writes } = setup({ measure });
    live.play();
    const speech = { source: 'speech', turn: 1 };
    input('draft', { ...speech, type: 'partial' });
    assert.equal(writes.length, 0);
    input('draft Test', speech);
    live.approve(ticket());
    input('checklist');
    live.approve(ticket(1));
    live.stop(ticket(1));
    await flush();
    assert.deepEqual(writes, ['Test']);
    live.end();
  }
  for (const [name, values] of Object.entries(samples)) {
    values.sort((a, b) => a - b);
    if (name === 'interrupted') {
      assert.equal(values.length, 50);
      t.diagnostic(
        'Interrupted 50 replies. No premature writes or false triggers in 50 partial turns.',
      );
    } else {
      const percentile = (p) => values[Math.ceil(p * values.length) - 1].toFixed(4);
      t.diagnostic(
        name + ' n=' + values.length + ' ms p50=' + percentile(0.5) + ' p95=' + percentile(0.95),
      );
    }
  }
});
