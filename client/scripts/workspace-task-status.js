(() => {
  const terminal = {
    completed: 'Task finished',
    blocked: 'Needs attention',
    cancelled: 'Task stopped',
    error: 'Could not finish',
    interrupted: 'Task interrupted. Reopen this conversation to check for recovery.',
    unavailable: 'Saved task progress is unavailable.',
  };

  function mount(turn, ids) {
    const control = document.createElement('div');
    control.className = 'task-progress-control supergence-tasks-running';
    const label = document.createElement('span');
    label.className = 'tasks-running-status-wrap';
    label.setAttribute('role', 'status');
    const dot = document.createElement('span');
    dot.className = 'tasks-running-dot';
    dot.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'tasks-running-label';
    const timer = document.createElement('span');
    timer.className = 'tasks-running-timer';
    timer.setAttribute('aria-hidden', 'true');
    label.append(dot, text, timer);
    let orbState = 'working';
    let orbFrame = 0;
    function show(message, state = '') {
      orbState = /search|brows|look up/i.test(message) ? 'searching' :
        /writ.*reply|compos/i.test(message) ? 'composing' : 'working';
      dot.className = ['tasks-running-dot', state].filter(Boolean).join(' ');
      if (text.dataset.message === message) return;
      text.dataset.message = message;
      text.replaceChildren();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let index = 0;
      for (const part of message.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          text.append(part);
          continue;
        }
        const word = document.createElement('span');
        word.className = reduce ? 'sg-word is-in' : 'sg-word';
        word.textContent = part;
        if (!reduce) word.style.animationDelay = `${index * 0.06}s`;
        text.append(word);
        index += 1;
      }
    }
    const startedAt = Date.now();
    const formatElapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(0)}s`;
    timer.textContent = '0s';
    const timerHandle = setInterval(() => {
      if (!finished) timer.textContent = formatElapsed();
    }, 200);
    show('Thinking…');

    const stop = document.createElement('button');
    stop.type = 'button';
    stop.className = 'tasks-running-stop-btn';
    stop.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="6" width="12" height="12" rx="2"/></svg><span>Stop task</span>`;

    control.append(label, stop);
    const mainChat = Boolean(turn.closest('#sgCardMessages'));
    const response = turn.querySelector('.response-synthesis-card');
    if (mainChat && response) response.before(control);
    else turn.append(control);
    let stopping = false;
    let finished = false;
    if (mainChat) {
      void import('/vendor/thinking-orbs/engine.es.js').then(({ MODE_DRAWS, resolvePreset }) => {
        if (finished || !control.isConnected) return;
        const canvas = document.createElement('canvas');
        canvas.className = 'sg-task-orb';
        canvas.setAttribute('aria-hidden', 'true');
        const size = 20;
        const density = window.devicePixelRatio || 1;
        canvas.width = Math.round(size * density);
        canvas.height = Math.round(size * density);
        const context = canvas.getContext('2d');
        if (!context) return;
        context.scale(density, density);
        dot.before(canvas);
        dot.hidden = true;
        const reduce = matchMedia('(prefers-reduced-motion: reduce)');
        const presets = Object.fromEntries(['working', 'searching', 'composing'].map(
          (state) => [state, resolvePreset(state, size)],
        ));
        function draw(time) {
          if (finished || !control.isConnected) return;
          const { mode, speed, opts } = presets[orbState];
          if (!document.hidden) {
            context.clearRect(0, 0, size, size);
            MODE_DRAWS[mode](context, size, reduce.matches ? 0 : time / 1000 * speed,
              !document.body.classList.contains('light-mode'), opts);
          }
          if (!reduce.matches) orbFrame = requestAnimationFrame(draw);
        }
        draw(performance.now());
      }).catch((error) => console.warn('[Task status] Orb unavailable:', error.message));
    }

    function finish(status = 'completed') {
      if (finished) return;
      finished = true;
      clearInterval(timerHandle);
      cancelAnimationFrame(orbFrame);
      label.querySelector('.sg-task-orb')?.remove();
      dot.hidden = false;
      timer.textContent = formatElapsed();
      try {
        window.dispatchEvent(new CustomEvent('workspace-turn-finish', { detail: { status } }));
      } catch (_) {}
      const dotClass = status === 'completed' ? 'done' : status === 'error' ? 'error' : 'paused';
      show(terminal[status] || terminal.unavailable, dotClass);
      if (stop === document.activeElement) {
        label.tabIndex = -1;
        label.focus();
      }
      stop.remove();
      if (mainChat && status === 'completed') {
        if (label === document.activeElement) document.getElementById('sgCardInput')?.focus();
        control.remove();
      }
    }

    stop.addEventListener('click', async () => {
      stopping = true;
      stop.disabled = true;
      show('Stopping…', 'paused');
      try {
        const response = await fetch('/api/sis/turn-stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(ids),
        });
        if (!response.ok) throw new Error('Stop request failed.');
        const state = await response.json();
        if (!state.stopped) {
          if (Object.hasOwn(terminal, state.status)) finish(state.status);
          else throw new Error('Stop request was not accepted.');
        }
      } catch {
        if (finished) return;
        stopping = false;
        show('Could not stop the task. Try again.', 'error');
        stop.disabled = false;
      }
    });

    return {
      update(event) {
        if (finished || stopping || !event) return;
        if (event.tool) {
          const tool = String(event.tool);
          const labels = {
            run_command: 'Running a command…',
            superbox_run_command: 'Running a workspace command…',
            read_file: 'Reading a file…',
            write_file: 'Writing a file…',
            web_search: 'Searching the web…',
          };
          show(Object.hasOwn(labels, tool) ? labels[tool] : `Using ${tool.replaceAll('_', ' ')}…`);
          return;
        }
        const raw = String(event.message || event.taskMessage || '').trim();
        const clean = raw.replace(/^- Tasks running:\s*/i, '').trim();
        if (clean) show(clean);
      },
      finish,
    };
  }

  async function reconcile(params, update, { isCurrent = () => true, resume = true } = {}) {
    const started = Date.now();
    let resumeSent = false;
    while (isCurrent() && Date.now() - started < 45 * 60000) {
      try {
        const response = await fetch(
          `/api/sis/turn-status?${new URLSearchParams({ conversationId: params.conversationId, requestId: params.requestId })}`,
          { signal: AbortSignal.timeout(15000) },
        );
        if ([401, 403].includes(response.status)) {
          if (typeof window.ensureSleekSession === 'function') {
            const ok = await window.ensureSleekSession(true);
            if (ok) {
              await new Promise((resolve) => setTimeout(resolve, 500));
              continue;
            }
          }
          return {
            taskStatus: 'error',
            monitoringFailed: true,
            error: 'Sign in to view task progress.',
          };
        }
        if (!response.ok) throw new Error('Progress is temporarily unavailable.');
        const state = await response.json();
        if (!isCurrent()) return null;
        if (
          ['completed', 'blocked', 'cancelled', 'error', 'not-found'].includes(state.status) ||
          (!resume && state.status === 'interrupted')
        )
          return { ...state, success: state.status === 'completed', taskStatus: state.status };
        update(state);
        if (state.status === 'interrupted' && !resumeSent) {
          resumeSent = true;
          // The durable request ID reconciles confirmed actions; it never creates a new task.
          void fetch('/api/sis/unified-turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
          }).catch(() => {});
        }
      } catch {
        update({ message: 'Reconnecting to saved task progress…' });
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (!isCurrent()) return null;
    return {
      success: false,
      taskStatus: 'error',
      monitoringFailed: true,
      error:
        'Progress monitoring timed out. Check the saved conversation before starting another task.',
    };
  }

  window.SupergenceTasks = { mount, reconcile };
})();
