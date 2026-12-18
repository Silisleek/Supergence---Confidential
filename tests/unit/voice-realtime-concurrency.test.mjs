import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TaskScheduler, createFixtureExecutor } from '../../server/services/taskScheduler.js';
import {
  VoiceSessionController,
  formatSpeechChunks,
  selectSpeechVoice,
  isLikelyTtsEcho,
} from '../../client/scripts/voice-session.js';

describe('Realtime Voice & Concurrent Task Scheduler', () => {
  it('runs two independent fixture jobs concurrently with overlapping timestamps and distinct outcomes', async () => {
    const scheduler = new TaskScheduler({ maxConcurrent: 2 });
    const convId = 'conv-overlap-1';

    const t1 = scheduler.enqueue({
      conversationId: convId,
      title: 'Index workspace docs',
      resourceKey: 'fixture:docs',
      executor: createFixtureExecutor({ durationMs: 180, steps: 3 }),
    });
    const t2 = scheduler.enqueue({
      conversationId: convId,
      title: 'Check test fixtures',
      resourceKey: 'fixture:tests',
      executor: createFixtureExecutor({ durationMs: 180, steps: 3 }),
    });

    assert.strictEqual(t1.label, 'Task 1');
    assert.strictEqual(t2.label, 'Task 2');

    // Deterministic status query while both are active
    const status = scheduler.resolveVoiceCommand("How's task one going?", convId);
    assert.strictEqual(status.matched, true);
    assert.strictEqual(status.action, 'status');
    assert.ok(status.spoken.includes('Task 1'), `Expected Task 1 in status: ${status.spoken}`);

    await new Promise((r) => setTimeout(r, 280));
    const list = scheduler.list(convId);
    assert.strictEqual(list.length, 2);
    assert.strictEqual(list[0].status, 'succeeded');
    assert.strictEqual(list[1].status, 'succeeded');
    assert.ok(
      list[0].startedAtMs < list[1].finishedAtMs && list[1].startedAtMs < list[0].finishedAtMs,
      'Expected overlapping execution timestamps for independent tasks',
    );
  });

  it('queues two jobs sharing the same resource lock and supports queued cancellation', async () => {
    const scheduler = new TaskScheduler({ maxConcurrent: 2 });
    const convId = 'conv-lock-1';

    const t1 = scheduler.enqueue({
      conversationId: convId,
      title: 'Edit desktop config',
      resourceKey: 'desktop:foreground',
      executor: createFixtureExecutor({ durationMs: 200, steps: 4 }),
    });
    const t2 = scheduler.enqueue({
      conversationId: convId,
      title: 'Write desktop window',
      resourceKey: 'desktop:foreground',
      executor: createFixtureExecutor({ durationMs: 120, steps: 2 }),
    });

    const beforeCancel = scheduler.list(convId);
    assert.strictEqual(beforeCancel[0].status, 'running');
    assert.strictEqual(beforeCancel[1].status, 'queued');

    const cancelRes = scheduler.cancel(t2.taskId, 'Canceled while queued');
    assert.strictEqual(cancelRes.ok, true);
    assert.strictEqual(cancelRes.canceledBeforeDispatch, true);
    assert.strictEqual(cancelRes.task.status, 'canceled');
    assert.deepStrictEqual(cancelRes.task.effects, []);

    await new Promise((r) => setTimeout(r, 260));
    assert.strictEqual(scheduler.get(t1.taskId).status, 'succeeded');
    assert.strictEqual(scheduler.get(t2.taskId).status, 'canceled');
  });

  it('stops only Task 2 on "Stop task two" while Task 1 continues, and asks clarification on "Stop it"', async () => {
    const scheduler = new TaskScheduler({ maxConcurrent: 2 });
    const convId = 'conv-stop-1';

    const t1 = scheduler.enqueue({
      conversationId: convId,
      title: 'Scan logs',
      resourceKey: 'res:logs',
      executor: createFixtureExecutor({ durationMs: 260, steps: 4 }),
    });
    const t2 = scheduler.enqueue({
      conversationId: convId,
      title: 'Build summary',
      resourceKey: 'res:summary',
      executor: createFixtureExecutor({
        durationMs: 260,
        steps: 4,
        recordPartialEffectAtStep: 1,
      }),
    });

    // Ambiguous "stop it" with 2 active tasks must ask for clarification
    const ambiguous = scheduler.resolveVoiceCommand('stop it', convId);
    assert.strictEqual(ambiguous.matched, true);
    assert.strictEqual(ambiguous.action, 'clarify_stop');
    assert.strictEqual(ambiguous.candidates.length, 2);
    assert.strictEqual(scheduler.get(t1.taskId).status, 'running');
    assert.strictEqual(scheduler.get(t2.taskId).status, 'running');

    // Wait enough for step 1 partial effect on Task 2
    await new Promise((r) => setTimeout(r, 90));

    const stopTwo = scheduler.resolveVoiceCommand('Stop task two', convId);
    assert.strictEqual(stopTwo.matched, true);
    assert.strictEqual(stopTwo.action, 'stop_one');
    assert.strictEqual(stopTwo.task.taskId, t2.taskId);
    assert.strictEqual(stopTwo.task.status, 'canceled');

    await new Promise((r) => setTimeout(r, 240));
    assert.strictEqual(scheduler.get(t1.taskId).status, 'succeeded');
    assert.strictEqual(scheduler.get(t2.taskId).status, 'canceled');
  });

  it('requires trusted UI approval grant and rejects unverified or mismatched grants', () => {
    const scheduler = new TaskScheduler({ maxConcurrent: 2 });
    const convId = 'conv-approval-1';

    const task = scheduler.enqueue({
      conversationId: convId,
      title: 'Delete temp folder',
      requiresApproval: true,
      target: 'C:/temp/demo',
      effectDescription: 'Delete demo folder',
      executor: createFixtureExecutor({ durationMs: 60, steps: 1 }),
    });
    assert.strictEqual(task.status, 'awaiting_approval');

    const badGrant = scheduler.approve(task.taskId, {
      verified: true,
      source: 'voice-transcript',
      target: 'C:/temp/demo',
      effectDescription: 'Delete demo folder',
    });
    assert.strictEqual(badGrant.ok, false);

    const mismatchedTarget = scheduler.approve(task.taskId, {
      verified: true,
      source: 'trusted-ui',
      target: 'C:/other',
      effectDescription: 'Delete demo folder',
    });
    assert.strictEqual(mismatchedTarget.ok, false);

    const goodGrant = scheduler.approve(task.taskId, {
      verified: true,
      source: 'trusted-ui',
      target: 'C:/temp/demo',
      effectDescription: 'Delete demo folder',
    });
    assert.strictEqual(goodGrant.ok, true);
    assert.ok(['queued', 'running', 'succeeded'].includes(goodGrant.task.status));
  });

  it('interrupts playback on credible speech, drops stale/duplicate/echo events, and keeps tasks alive', () => {
    let canceledCount = 0;
    const activeChunks = [];
    const ttsAdapter = {
      cancel() {
        canceledCount += 1;
      },
      speakChunk(chunk, handlers) {
        activeChunks.push({ chunk, handlers });
      },
    };

    const vs = new VoiceSessionController({ ttsAdapter });
    const sessionId = vs.startSession();
    const recGen = vs.recognitionGeneration;
    vs.setListening(true);
    vs.setTasks([{ taskId: 'task-1', status: 'running' }]);

    let doneResult = null;
    vs.speak('First sentence. Second sentence.', {
      onDone: (res) => {
        doneResult = res;
      },
    });
    assert.strictEqual(vs.speaking, true);
    assert.strictEqual(activeChunks.length, 1);

    // 1. TTS echo should be dropped and NOT interrupt
    const echoVerdict = vs.handleRecognitionEvent({
      text: 'First sentence',
      isFinal: true,
      sessionId,
      recGen,
    });
    assert.strictEqual(echoVerdict.dropped, true);
    assert.strictEqual(echoVerdict.reason, 'tts-echo');
    assert.strictEqual(vs.speaking, true);

    // 2. Credible user speech interrupts playback immediately
    const bargeVerdict = vs.handleRecognitionEvent({
      text: 'Stop task two',
      isFinal: true,
      sessionId,
      recGen,
    });
    assert.strictEqual(bargeVerdict.dropped, false);
    assert.strictEqual(bargeVerdict.interrupted, true);
    assert.strictEqual(vs.speaking, false);
    assert.strictEqual(vs.working, true);
    assert.ok(canceledCount >= 1);

    // 3. Late chunk completion from old generation does NOT resume playback
    activeChunks[0].handlers.onEnd();
    assert.strictEqual(activeChunks.length, 1);
    assert.strictEqual(doneResult.interrupted, true);

    // 4. Duplicate final utterance is dropped
    const dupVerdict = vs.handleRecognitionEvent({
      text: 'Stop task two',
      isFinal: true,
      sessionId,
      recGen,
    });
    assert.strictEqual(dupVerdict.dropped, true);
    assert.strictEqual(dupVerdict.reason, 'duplicate-final');

    // 5. Stale session event is dropped
    const staleVerdict = vs.handleRecognitionEvent({
      text: 'Hello',
      isFinal: true,
      sessionId: 'vs-old',
      recGen,
    });
    assert.strictEqual(staleVerdict.dropped, true);
    assert.strictEqual(staleVerdict.reason, 'stale-session');
  });

  it('formats natural speech chunks and enforces local voice preference when networked is disallowed', () => {
    const chunks = formatSpeechChunks(
      'Here is 50% progress & results.\n```js\nconsole.log(1);\n```\nSee https://example.com/docs for details.',
    );
    assert.ok(chunks.length >= 2);
    const joined = chunks.join(' ');
    assert.ok(joined.includes('50 percent'));
    assert.ok(joined.includes('and results'));
    assert.ok(joined.includes('code snippet in the transcript'));
    assert.ok(joined.includes('link in transcript'));
    assert.ok(!joined.includes('console.log'));

    const voices = [
      { name: 'Google US English', lang: 'en-US', localService: false },
      { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
    ];
    const localOnly = selectSpeechVoice(voices, 'natural', { allowNetworked: false });
    assert.strictEqual(localOnly.isLocal, true);
    assert.strictEqual(localOnly.voice.name, 'Microsoft David - English (United States)');

    assert.strictEqual(
      isLikelyTtsEcho('progress and results', [{ text: 'Here is 50 percent progress and results.', ts: Date.now() }]),
      true,
    );
  });

  it('marks active tasks interrupted and queued tasks canceled on shutdown', () => {
    const scheduler = new TaskScheduler({ maxConcurrent: 1 });
    const t1 = scheduler.enqueue({
      conversationId: 'conv-shut',
      title: 'Running job',
      executor: createFixtureExecutor({ durationMs: 2000, steps: 10 }),
    });
    const t2 = scheduler.enqueue({
      conversationId: 'conv-shut',
      title: 'Queued job',
      executor: createFixtureExecutor({ durationMs: 2000, steps: 10 }),
    });

    scheduler.shutdown();
    assert.strictEqual(scheduler.get(t1.taskId).status, 'interrupted');
    assert.strictEqual(scheduler.get(t2.taskId).status, 'canceled');
  });
});
