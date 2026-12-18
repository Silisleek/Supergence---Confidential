import { TaskScheduler, createFixtureExecutor } from './task-scheduler.js';

const active = (job) => ['Review', 'Running', 'Verifying'].includes(job.state);

function plan(command) {
  const match = /^(draft|checklist)(?:\s+(.+))?$/i.exec(command);
  if (!match) return null;
  const target = match[1].toLowerCase();
  const topic = match[2] || 'Project update';
  const text =
    target === 'draft'
      ? topic
      : ['Prepare', 'Review', 'Confirm'].map((verb) => verb + ' ' + topic).join('\n');
  return Object.freeze({
    target,
    topic,
    text,
    capability: 'replace-local-text',
    resourceKey: 'live:' + target,
  });
}

// One renderer owns this capability. No message bus, model or speech event can approve.
export function createLiveSession({
  context,
  audio,
  render = () => {},
  measure = () => {},
  delay = createFixtureExecutor({ durationMs: 12000, steps: 1 }),
  now = () => performance.now(),
}) {
  const scheduler = new TaskScheduler({ maxConcurrent: 2 });
  const id = globalThis.crypto.randomUUID();
  const tasks = new Map();
  const grants = new Map();
  const sequences = { typed: 0, speech: 0 };
  let epoch = 1;
  let closed = false;
  let muted = false;
  let speaking = false;
  let generation = 0;
  let caption = '';
  let notice = '';
  let lastTurn = 0;
  let inputMode = 'typed';
  let capture = 'off';
  const snapshot = () => ({
    id,
    epoch,
    closed,
    muted,
    speaking,
    generation,
    caption,
    notice:
      notice ??
      ([...tasks.values()].map((t) => t.scope.target + ' · ' + t.state).join(' / ') ||
        'No tasks yet.'),
    inputMode,
    capture,
    tasks: [...tasks.values()].map(({ scope, revision, taskId, state, outcome }) => ({
      taskId,
      revision,
      state,
      outcome,
      ...scope,
    })),
  });
  const publish = () => render(snapshot());
  function feedback(text) {
    notice = text;
    publish();
    return false;
  }

  function current(ticket) {
    if (closed || ticket?.id !== id || ticket.epoch !== epoch) return null;
    const job = tasks.get(ticket.taskId);
    return job && job.revision === ticket.revision ? job : null;
  }

  function revoke(job) {
    grants.delete(job.taskId);
    if (job.state === 'Verifying') return;
    job.state = 'Stopped';
    job.outcome = 'Stopped before writing.';
    scheduler.cancel(job.taskId);
  }

  function finish(job, state, outcome) {
    grants.delete(job.taskId);
    job.state = state;
    job.outcome = outcome;
    if (!closed && tasks.get(job.taskId) === job) publish();
  }

  async function execute(job, ctx) {
    const { target, text, resourceKey, capability } = job.scope;
    let started;
    try {
      await delay(ctx);
      if (job.state !== 'Running') return;
      const destination = context.resolve(target);
      const grant = grants.get(job.taskId);
      if (
        !destination ||
        destination !== job.destination ||
        context.read(destination) !== job.before ||
        closed ||
        ctx.signal.aborted ||
        tasks.get(job.taskId) !== job ||
        !grant ||
        grant.id !== id ||
        grant.epoch !== epoch ||
        grant.revision !== job.revision ||
        grant.scope !== job.scope ||
        capability !== 'replace-local-text' ||
        resourceKey !== 'live:' + target
      ) {
        finish(job, 'Failed', 'Target changed. Nothing written. Review a new command.');
        return;
      }

      // One synchronous write. From this point Stop only allows a read-back.
      grants.delete(job.taskId);
      job.state = 'Verifying';
      started = now();
      context.write(destination, text);
      if (!closed) publish();
      await Promise.resolve();
      const verified =
        context.resolve(target) === destination && context.read(destination) === text;
      measure('verify', now() - started);
      finish(
        job,
        verified ? 'Completed' : 'Unknown',
        verified ? 'Verified in the panel.' : 'Write attempted. Result could not be verified.',
      );
    } catch {
      if (started !== undefined)
        finish(job, 'Unknown', 'Write attempted. Result could not be verified.');
      else if (job.state === 'Running') finish(job, 'Failed', 'Task failed. Nothing written.');
    }
  }

  function propose(scope, previous = null) {
    const { target, resourceKey, text } = scope;
    const other = [...tasks.values()].filter(active);
    if (other.length >= 2)
      return feedback('Two tasks are active. Stop one before starting another.');
    if (other.some((job) => job.scope.resourceKey === resourceKey))
      return feedback('That panel is busy. Stop its task or wait for it to finish.');
    const destination = context.resolve(target);
    if (!destination) return feedback('Target unavailable. Nothing written.');
    for (const job of tasks.values()) {
      if (job === previous || (!active(job) && job.scope.target === target)) {
        scheduler.forget(job.taskId);
        tasks.delete(job.taskId);
      }
    }
    const job = {
      scope,
      destination,
      before: context.read(destination),
      state: 'Review',
      outcome: 'No changes yet.',
      revision: (previous?.revision || 0) + 1,
    };
    const queued = scheduler.enqueue({
      conversationId: id,
      voiceSessionId: id,
      turnId: job.revision,
      resourceKey,
      target,
      requiresApproval: true,
      effectDescription: text,
      executor: (ctx) => execute(job, ctx),
    });
    job.taskId = queued.taskId;
    tasks.set(job.taskId, job);
    notice = previous ? 'Previous version stopped. Review the new preview.' : '';
    publish();
    return true;
  }

  function approve(ticket) {
    const job = current(ticket);
    if (!job || job.state !== 'Review') return false;
    const { target, text } = job.scope;
    if (
      context.resolve(target) !== job.destination ||
      context.read(job.destination) !== job.before
    ) {
      revoke(job);
      return feedback('Target changed. Enter the command again.');
    }
    grants.set(job.taskId, { id, epoch, revision: job.revision, scope: job.scope });
    job.state = 'Running';
    const result = scheduler.approve(job.taskId, {
      source: 'trusted-ui',
      verified: true,
      target,
      effectDescription: text,
    });
    if (!result.ok) {
      revoke(job);
      return feedback('Approval expired. Enter the command again.');
    }
    notice = '';
    publish();
    return true;
  }

  function revise(ticket, target, topic) {
    const job = current(ticket);
    if (
      !job ||
      !['Review', 'Running'].includes(job.state) ||
      !['draft', 'checklist'].includes(target) ||
      typeof topic !== 'string' ||
      topic.length > 180 ||
      !topic.trim()
    )
      return false;
    const scope = plan(target + ' ' + topic.trim());
    if (!scope) return false;
    revoke(job);
    return propose(scope, job);
  }

  function stop(ticket) {
    const job = current(ticket);
    if (!job || !active(job)) return false;
    const start = now();
    revoke(job);
    measure('block', now() - start);
    notice = job.state === 'Verifying' ? 'Write already attempted. Checking the result.' : '';
    publish();
    return true;
  }

  function stopSpeaking() {
    generation++;
    if (!speaking) return;
    speaking = false;
    audio.cancel();
    measure('interrupted', 1);
  }

  function play() {
    if (closed || capture !== 'off') return;
    stopSpeaking();
    const token = ++generation;
    speaking = true;
    notice = '';
    publish();
    audio.play((error) => {
      if (closed || generation !== token || !speaking) return;
      speaking = false;
      if (error) notice = 'Local playback unavailable. Typed controls still work.';
      publish();
    });
  }

  function stopAll(end = false) {
    if (closed) return;
    const start = now();
    closed = end;
    epoch++;
    grants.clear();
    measure('block', now() - start);
    stopSpeaking();
    if (end) muted = true;
    capture = 'off';
    audio.release();
    caption = '';
    for (const job of tasks.values()) if (active(job)) revoke(job);
    if (end) scheduler.shutdown();
    notice = end ? 'Session ended.' : 'Stopped pending work. Existing results are unchanged.';
    publish();
  }

  function input(event) {
    if (closed || event?.id !== id || event.epoch !== epoch) return false;
    const { source, seq, turn, type, text } = event;
    const speech = source === 'speech';
    if (
      (!speech && source !== 'typed') ||
      (speech && muted) ||
      !Number.isSafeInteger(seq) ||
      seq <= sequences[source] ||
      typeof text !== 'string' ||
      text.length > 180 ||
      (type !== 'final' && !(speech && type === 'partial')) ||
      (speech && (!Number.isSafeInteger(turn) || turn <= lastTurn))
    )
      return false;
    sequences[source] = seq;
    const start = now();
    inputMode = source;
    if (speech && speaking) {
      stopSpeaking();
      measure('silence', now() - start);
    }
    if (type === 'partial') {
      caption = text;
      publish();
      return true;
    }
    if (speech) lastTurn = turn;
    caption = '';
    const command = text.trim();
    let ok = true;
    if (/^status\??$/i.test(command)) {
      notice = null;
      publish();
    } else {
      const scope = plan(command);
      ok = scope
        ? propose(scope)
        : feedback('Try “draft Launch notes”, “checklist Launch” or “status”.');
    }
    if (speech) measure('output', now() - start);
    return ok;
  }

  return {
    snapshot,
    input,
    approve,
    revise,
    stop,
    play,
    captureState(state, message = '') {
      if (closed || (muted && state !== 'off')) return;
      capture = state;
      notice = message;
      publish();
    },
    interrupt() {
      if (!closed) {
        stopSpeaking();
        publish();
      }
    },
    mute() {
      if (closed) return;
      muted = !muted;
      caption = '';
      if (muted) {
        capture = 'off';
        audio.release();
      }
      publish();
    },
    stopAll: () => stopAll(false),
    end: () => stopAll(true),
  };
}
