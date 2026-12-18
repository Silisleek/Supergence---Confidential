const ACTIVE_STATES = new Set(['queued', 'awaiting_approval', 'running', 'verifying']);
const TERMINAL_STATES = new Set(['succeeded', 'failed', 'canceled', 'interrupted', 'unknown']);

const WORD_TO_NUM = {
  one: 1,
  first: 1,
  '1': 1,
  two: 2,
  second: 2,
  '2': 2,
  three: 3,
  third: 3,
  '3': 3,
  four: 4,
  fourth: 4,
  '4': 4,
  five: 5,
  fifth: 5,
  '5': 5,
};

function parseTaskOrdinal(text) {
  const m = String(text || '').match(/\b(?:task|job)\s+(one|two|three|four|five|first|second|third|fourth|fifth|\d+)\b/i);
  if (!m) return null;
  const token = m[1].toLowerCase();
  return WORD_TO_NUM[token] || Number.parseInt(token, 10) || null;
}

export function createFixtureExecutor({
  durationMs = 2400,
  steps = 6,
  recordPartialEffectAtStep = null,
  effectLabel = 'fixture-checkpoint',
  shouldFail = false,
} = {}) {
  return async (ctx) => {
    const stepMs = Math.max(20, Math.floor(durationMs / Math.max(1, steps)));
    for (let i = 1; i <= steps; i++) {
      if (ctx.signal.aborted) {
        return { canceled: true };
      }
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, stepMs);
        ctx.signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(ctx.signal.reason || new Error('Task canceled'));
          },
          { once: true },
        );
      });
      if (recordPartialEffectAtStep && i === recordPartialEffectAtStep) {
        ctx.recordEffect(`${effectLabel} (step ${i}/${steps})`);
      }
      const pct = Math.round((i / steps) * 100);
      ctx.updateProgress(pct, `Step ${i} of ${steps}`);
    }
    if (shouldFail) {
      throw new Error('Fixture task failed as requested.');
    }
    return { summary: `Completed ${steps} steps cleanly.` };
  };
}

export class TaskScheduler {
  constructor({ maxConcurrent = 2 } = {}) {
    this.maxConcurrent = Math.max(1, Number(maxConcurrent) || 2);
    this.tasks = new Map();
    this.ordinalByConv = new Map();
    this.resourceLocks = new Map();
    this.listeners = new Set();
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(eventType, task) {
    const snapshot = this._snapshot(task);
    for (const fn of this.listeners) {
      try {
        fn({ type: eventType, task: snapshot, ts: Date.now() });
      } catch {
        /* listener errors do not disrupt scheduling */
      }
    }
  }

  _nextOrdinal(conversationId) {
    const key = conversationId || 'global';
    const next = (this.ordinalByConv.get(key) || 0) + 1;
    this.ordinalByConv.set(key, next);
    return next;
  }

  _snapshot(task) {
    if (!task) return null;
    const nowMs = performance.now();
    const elapsedMs =
      task.startedAtMs != null
        ? Math.round((task.finishedAtMs ?? nowMs) - task.startedAtMs)
        : 0;
    return {
      taskId: task.taskId,
      ordinal: task.ordinal,
      label: task.label,
      title: task.title,
      kind: task.kind,
      conversationId: task.conversationId,
      voiceSessionId: task.voiceSessionId,
      turnId: task.turnId,
      resourceKey: task.resourceKey,
      status: task.status,
      progress: task.progress,
      statusMessage: task.statusMessage,
      requiresApproval: task.requiresApproval,
      target: task.target,
      effectDescription: task.effectDescription,
      effects: [...task.effects],
      effectSummary: task.effectSummary,
      result: task.result,
      error: task.error,
      createdAt: task.createdAt,
      createdAtMs: task.createdAtMs,
      startedAtMs: task.startedAtMs,
      finishedAtMs: task.finishedAtMs,
      elapsedMs,
    };
  }

  enqueue({
    conversationId = 'global',
    voiceSessionId = null,
    turnId = null,
    title = 'Background task',
    kind = 'fixture',
    resourceKey = null,
    requiresApproval = false,
    approvalGrant = null,
    target = null,
    effectDescription = null,
    deadlineMs = 60000,
    executor = null,
  } = {}) {
    if (typeof executor !== 'function') {
      throw new Error('Task executor function is required.');
    }

    const taskId = `task-${globalThis.crypto.randomUUID().slice(0, 8)}`;
    const ordinal = this._nextOrdinal(conversationId);
    const hasValidGrant =
      !requiresApproval ||
      Boolean(
        approvalGrant &&
          approvalGrant.verified === true &&
          approvalGrant.source === 'trusted-ui' &&
          (!target || approvalGrant.target === target) &&
          (!effectDescription || approvalGrant.effectDescription === effectDescription),
      );

    const task = {
      taskId,
      ordinal,
      label: `Task ${ordinal}`,
      title: String(title || `Task ${ordinal}`).slice(0, 120),
      kind,
      conversationId,
      voiceSessionId,
      turnId,
      resourceKey: resourceKey ? String(resourceKey) : null,
      requiresApproval: Boolean(requiresApproval),
      target: target || null,
      effectDescription: effectDescription || null,
      deadlineMs: Math.max(100, Number(deadlineMs) || 60000),
      executor,
      controller: new AbortController(),
      status: hasValidGrant ? 'queued' : 'awaiting_approval',
      progress: 0,
      statusMessage: hasValidGrant ? 'Queued' : 'Awaiting trusted UI approval',
      effects: [],
      effectSummary: 'No side effects yet.',
      result: null,
      error: null,
      createdAt: Date.now(),
      createdAtMs: performance.now(),
      startedAtMs: null,
      finishedAtMs: null,
      deadlineTimer: null,
    };

    this.tasks.set(taskId, task);
    this._emit('task-created', task);

    if (hasValidGrant) {
      this._drainQueue();
    }

    return this._snapshot(task);
  }

  approve(taskId, grant) {
    const task = this.tasks.get(taskId);
    if (!task) return { ok: false, error: 'Task not found.' };
    if (task.status !== 'awaiting_approval') {
      return { ok: false, error: `Task is ${task.status}, not awaiting approval.` };
    }
    const valid =
      grant &&
      grant.verified === true &&
      grant.source === 'trusted-ui' &&
      (!task.target || grant.target === task.target) &&
      (!task.effectDescription || grant.effectDescription === task.effectDescription);

    if (!valid) {
      return { ok: false, error: 'Approval grant failed revalidation.' };
    }

    task.status = 'queued';
    task.statusMessage = 'Approved and queued';
    this._emit('task-updated', task);
    this._drainQueue();
    return { ok: true, task: this._snapshot(task) };
  }

  _drainQueue() {
    let runningCount = 0;
    for (const t of this.tasks.values()) {
      if (t.status === 'running' || t.status === 'verifying') runningCount += 1;
    }

    if (runningCount >= this.maxConcurrent) return;

    for (const task of this.tasks.values()) {
      if (runningCount >= this.maxConcurrent) break;
      if (task.status !== 'queued') continue;
      if (task.resourceKey && this.resourceLocks.has(task.resourceKey)) continue;

      if (task.resourceKey) {
        this.resourceLocks.set(task.resourceKey, task.taskId);
      }
      runningCount += 1;
      void this._runTask(task);
    }
  }

  async _runTask(task) {
    task.status = 'running';
    task.startedAtMs = performance.now();
    task.statusMessage = 'Running';
    this._emit('task-started', task);

    task.deadlineTimer = setTimeout(() => {
      if (ACTIVE_STATES.has(task.status)) {
        task.controller.abort(new Error(`Task exceeded deadline (${task.deadlineMs}ms)`));
      }
    }, task.deadlineMs);

    const ctx = {
      taskId: task.taskId,
      signal: task.controller.signal,
      isCanceled: () => task.controller.signal.aborted,
      updateProgress: (pct, msg) => {
        if (!ACTIVE_STATES.has(task.status)) return;
        if (typeof pct === 'number' && Number.isFinite(pct)) {
          task.progress = Math.max(0, Math.min(100, Math.round(pct)));
        }
        if (msg) task.statusMessage = String(msg).slice(0, 160);
        this._emit('task-progress', task);
      },
      recordEffect: (effect) => {
        if (effect) {
          task.effects.push(String(effect));
          task.effectSummary = `Verified effects: ${task.effects.join('; ')}`;
        }
      },
    };

    try {
      const output = await task.executor(ctx);
      clearTimeout(task.deadlineTimer);
      task.deadlineTimer = null;

      if (task.controller.signal.aborted || TERMINAL_STATES.has(task.status)) {
        if (task.status === 'running' || task.status === 'verifying') {
          task.status = 'canceled';
          task.finishedAtMs = performance.now();
          task.effectSummary =
            task.effects.length > 0
              ? `Canceled after partial effects: ${task.effects.join('; ')}`
              : 'Canceled with no verified side effects.';
          this._emit('task-canceled', task);
        }
      } else {
        task.status = 'verifying';
        task.progress = 100;
        task.statusMessage = 'Verifying outcome';
        this._emit('task-verifying', task);

        task.status = 'succeeded';
        task.result = output || { summary: 'Done.' };
        task.statusMessage = output?.summary || 'Completed';
        task.finishedAtMs = performance.now();
        this._emit('task-succeeded', task);
      }
    } catch (err) {
      clearTimeout(task.deadlineTimer);
      task.deadlineTimer = null;
      task.finishedAtMs = performance.now();

      if (task.controller.signal.aborted || task.status === 'canceled') {
        task.status = 'canceled';
        task.statusMessage = 'Canceled';
        task.effectSummary =
          task.effects.length > 0
            ? `Canceled after partial effects: ${task.effects.join('; ')}`
            : 'Canceled with no verified side effects.';
        this._emit('task-canceled', task);
      } else if (task.status === 'interrupted') {
        task.statusMessage = 'Interrupted';
        this._emit('task-interrupted', task);
      } else {
        task.status = 'failed';
        task.error = err?.message || 'Task failed';
        task.statusMessage = task.error;
        this._emit('task-failed', task);
      }
    } finally {
      if (task.resourceKey && this.resourceLocks.get(task.resourceKey) === task.taskId) {
        this.resourceLocks.delete(task.resourceKey);
      }
      this._drainQueue();
    }
  }

  cancel(taskId, reason = 'Stopped by user') {
    const task = this.tasks.get(taskId);
    if (!task) return { ok: false, error: 'Task not found.' };

    if (TERMINAL_STATES.has(task.status)) {
      return { ok: true, alreadyTerminal: true, task: this._snapshot(task) };
    }

    if (task.status === 'queued' || task.status === 'awaiting_approval') {
      task.status = 'canceled';
      task.statusMessage = 'Canceled before dispatch';
      task.effectSummary = 'Canceled before dispatch (no side effects).';
      task.finishedAtMs = performance.now();
      this._emit('task-canceled', task);
      return { ok: true, canceledBeforeDispatch: true, task: this._snapshot(task) };
    }

    // Running or verifying
    task.status = 'canceled';
    task.statusMessage = 'Stopping…';
    task.finishedAtMs = performance.now();
    task.effectSummary =
      task.effects.length > 0
        ? `Stopped after partial effects: ${task.effects.join('; ')}`
        : 'Stopped; no verified side effects recorded.';
    task.controller.abort(new Error(reason));
    if (task.resourceKey && this.resourceLocks.get(task.resourceKey) === task.taskId) {
      this.resourceLocks.delete(task.resourceKey);
    }
    this._emit('task-canceled', task);
    this._drainQueue();
    return { ok: true, canceledBeforeDispatch: false, task: this._snapshot(task) };
  }

  cancelAll(conversationId = null) {
    const canceled = [];
    for (const task of this.tasks.values()) {
      if (conversationId && task.conversationId !== conversationId) continue;
      if (ACTIVE_STATES.has(task.status)) {
        const res = this.cancel(task.taskId, 'Stopped all tasks');
        if (res.ok) canceled.push(res.task);
      }
    }
    return canceled;
  }

  list(conversationId = null) {
    const out = [];
    for (const task of this.tasks.values()) {
      if (conversationId && task.conversationId !== conversationId) continue;
      out.push(this._snapshot(task));
    }
    return out.sort((a, b) => a.ordinal - b.ordinal);
  }

  get(taskId) {
    return this._snapshot(this.tasks.get(taskId));
  }

  forget(taskId) {
    if (TERMINAL_STATES.has(this.tasks.get(taskId)?.status)) this.tasks.delete(taskId);
  }

  getStatusSummary(conversationId = null, targetText = null) {
    const all = this.list(conversationId);
    const ordinal = targetText ? parseTaskOrdinal(targetText) : null;

    if (ordinal !== null) {
      const match = all.find((t) => t.ordinal === ordinal);
      if (!match) {
        return {
          found: false,
          tasks: all,
          spoken: `I could not find Task ${ordinal}.`,
        };
      }
      const detail =
        match.status === 'running'
          ? `${match.label} (${match.title}) is running at ${match.progress}%.`
          : match.status === 'queued'
            ? `${match.label} (${match.title}) is queued${match.resourceKey ? ` waiting on ${match.resourceKey}` : ''}.`
            : `${match.label} (${match.title}) is ${match.status}. ${match.effectSummary || ''}`.trim();
      return { found: true, task: match, tasks: all, spoken: detail };
    }

    if (all.length === 0) {
      return { found: false, tasks: [], spoken: 'There are no tasks in this session.' };
    }

    const active = all.filter((t) => ACTIVE_STATES.has(t.status));
    const focusList = active.length > 0 ? active : all.slice(-3);
    const parts = focusList.map((t) =>
      t.status === 'running'
        ? `${t.label} is running at ${t.progress}%`
        : `${t.label} is ${t.status}`,
    );
    return {
      found: true,
      tasks: all,
      activeCount: active.length,
      spoken: `${parts.join('. ')}.`,
    };
  }

  resolveVoiceCommand(text, conversationId = null) {
    const raw = String(text || '').trim();
    if (!raw) return { matched: false };
    const lower = raw.toLowerCase().replace(/[?.!,]+$/g, '').trim();
    const all = this.list(conversationId);
    const active = all.filter((t) => ACTIVE_STATES.has(t.status));

    // 1. Stop all
    if (/^(stop|cancel|abort)\s+(all|everything|all tasks|all jobs)$/.test(lower)) {
      const canceled = this.cancelAll(conversationId);
      return {
        matched: true,
        action: 'stop_all',
        canceled,
        tasks: this.list(conversationId),
        spoken:
          canceled.length > 0
            ? `Stopped ${canceled.length} active ${canceled.length === 1 ? 'task' : 'tasks'}.`
            : 'No active tasks were running.',
      };
    }

    // 2. Stop specific task by ordinal ("stop task two", "cancel job 1")
    const stopOrdinalMatch = lower.match(/^(?:stop|cancel|abort)\s+(?:task|job)\s+(one|two|three|four|five|first|second|third|fourth|fifth|\d+)$/);
    if (stopOrdinalMatch) {
      const ord = parseTaskOrdinal(lower);
      const target = all.find((t) => t.ordinal === ord);
      if (!target) {
        return {
          matched: true,
          action: 'not_found',
          tasks: all,
          spoken: `I could not find Task ${ord}.`,
        };
      }
      const res = this.cancel(target.taskId, 'Stopped by voice command');
      const updated = res.task;
      return {
        matched: true,
        action: 'stop_one',
        task: updated,
        tasks: this.list(conversationId),
        spoken: `${updated.label} is canceled. ${updated.effectSummary}`,
      };
    }

    // 3. Ambiguous stop ("stop it", "cancel it", "stop that", "stop the task")
    if (/^(?:stop|cancel|abort)\s+(?:it|that|this|the task|the job|task|job)$/.test(lower)) {
      if (active.length === 0) {
        return {
          matched: true,
          action: 'none_active',
          tasks: all,
          spoken: 'There are no active tasks to stop.',
        };
      }
      if (active.length === 1) {
        const res = this.cancel(active[0].taskId, 'Stopped by voice command');
        return {
          matched: true,
          action: 'stop_one',
          task: res.task,
          tasks: this.list(conversationId),
          spoken: `Stopped ${res.task.label}. ${res.task.effectSummary}`,
        };
      }
      const names = active.map((t) => `${t.label} (${t.title})`).join(', or ');
      return {
        matched: true,
        action: 'clarify_stop',
        candidates: active,
        tasks: all,
        spoken: `Multiple tasks are active: ${names}. Which one should I stop?`,
      };
    }

    // 4. Status query ("how's task one going?", "status", "what's running?")
    if (
      /\b(?:how(?:'s| is)\s+(?:task|job)|status\s+of\s+(?:task|job)|what(?:'s| is)\s+running|task\s+status|how\s+are\s+(?:the\s+)?tasks)\b/.test(
        lower,
      ) ||
      lower === 'status'
    ) {
      const summary = this.getStatusSummary(conversationId, lower);
      return {
        matched: true,
        action: 'status',
        ...summary,
      };
    }

    return { matched: false };
  }

  shutdown() {
    for (const task of this.tasks.values()) {
      if (task.deadlineTimer) {
        clearTimeout(task.deadlineTimer);
        task.deadlineTimer = null;
      }
      if (task.status === 'running' || task.status === 'verifying') {
        task.status = 'interrupted';
        task.statusMessage = 'Interrupted by app shutdown';
        task.finishedAtMs = performance.now();
        task.controller.abort(new Error('App shutdown'));
        this._emit('task-interrupted', task);
      } else if (task.status === 'queued' || task.status === 'awaiting_approval') {
        task.status = 'canceled';
        task.statusMessage = 'Canceled on app shutdown';
        task.effectSummary = 'Canceled before dispatch (no side effects).';
        task.finishedAtMs = performance.now();
        this._emit('task-canceled', task);
      }
    }
    this.resourceLocks.clear();
  }
}
