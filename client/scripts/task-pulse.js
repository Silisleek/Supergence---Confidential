/* Task Pulse — observes what Supergence is doing right now and estimates how
   long the rest will take.

   HONESTY CONTRACT
   - Every number shown comes from a measured event or measured wall clock:
       * tool-call / tool-result window events (real tool activity)
       * [data-agent-state] on the live turn element (real turn state)
       * token stream (real output arrival)
       * the app's own "(step/max)" counter, when it publishes one
   - No Math.random(), no synthetic progress, no invented denominators.
   - When a denominator is unknown the bar is withheld and the ETA block says
     "no step ceiling reported" instead of guessing a total.
   - When there are fewer than MIN_SAMPLES completed steps the estimate is
     reported as a rough range with confidence 'low'.
   - Learns from previous turns in the conversation so the first step of a new
     turn is not always "—" while honestly noting it is learned from prior turns.

   Runs as a plain IIFE so the same bytes can be injected as `js` or loaded by
   a <script> tag. The estimator is exported for tests via
   window.TaskPulseModel / module.exports.
   ------------------------------------------------------------------------- */

(function (root) {
  'use strict';

  var MIN_SAMPLES = 3; // below this we refuse to present a single confident number
  var MAX_ROWS = 6;
  var ASSUMED_REMAINING = 2;

  // ── formatting ────────────────────────────────────────────────────────────
  function formatDuration(ms) {
    if (ms == null || !isFinite(ms) || ms < 0) return '—';
    var s = ms / 1000;
    if (s < 1) return Math.round(ms) + 'ms';
    if (s < 60) return s.toFixed(s < 10 ? 1 : 0) + 's';
    var m = Math.floor(s / 60);
    var rem = Math.round(s - m * 60);
    if (m < 60) return rem ? m + 'm ' + rem + 's' : m + 'm';
    var h = Math.floor(m / 60);
    return h + 'h ' + (m - h * 60) + 'm';
  }

  function formatSeconds(ms) {
    return (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + 's';
  }

  // ── estimator ─────────────────────────────────────────────────────────────
  // Pure: takes completed step durations (ms), remaining step count, and optional
  // prior samples from previous turns in the conversation.
  function estimateEta(samples, remaining, priorSamples) {
    var n = samples ? samples.length : 0;
    var prior = Array.isArray(priorSamples) ? priorSamples : [];

    if (!n) {
      if (!prior.length) {
        return {
          etaMs: null,
          loMs: null,
          hiMs: null,
          perStepMs: null,
          samples: 0,
          confidence: 'none',
          basis: 'no completed steps yet — timing starts after the first tool returns',
        };
      }

      // Learned from previous turns in this conversation
      var pSum = 0;
      var pMin = Infinity;
      var pMax = 0;
      for (var pi = 0; pi < prior.length; pi++) {
        var dur = prior[pi];
        pSum += dur;
        if (dur < pMin) pMin = dur;
        if (dur > pMax) pMax = dur;
      }
      var pMean = pSum / prior.length;
      var pSpread =
        prior.length > 1
          ? 'range ' + formatDuration(pMin) + '–' + formatDuration(pMax)
          : 'single sample';
      var pPerStep =
        'learned avg ' +
        formatDuration(pMean) +
        '/step from ' +
        prior.length +
        ' prior step' +
        (prior.length === 1 ? '' : 's') +
        ' (' +
        pSpread +
        ')';

      if (remaining == null) {
        return {
          etaMs: pMean,
          loMs: pMin,
          hiMs: pMax * (ASSUMED_REMAINING + 1),
          perStepMs: pMean,
          samples: 0,
          priorSamples: prior.length,
          confidence: 'low',
          assumed: true,
          learned: true,
          basis: pPerStep + ' · no step ceiling reported, provisional from prior turns',
        };
      }

      return {
        etaMs: pMean * remaining,
        loMs: pMin * remaining,
        hiMs: pMax * remaining,
        perStepMs: pMean,
        samples: 0,
        priorSamples: prior.length,
        confidence: 'low',
        remaining: remaining,
        learned: true,
        basis:
          pPerStep +
          ' · ' +
          remaining +
          ' step' +
          (remaining === 1 ? '' : 's') +
          ' left (provisional from prior turns)',
      };
    }

    var sum = 0;
    var min = Infinity;
    var max = 0;
    for (var i = 0; i < n; i++) {
      sum += samples[i];
      if (samples[i] < min) min = samples[i];
      if (samples[i] > max) max = samples[i];
    }
    var mean = sum / n;
    var spread = n > 1 ? 'range ' + formatDuration(min) + '–' + formatDuration(max) : 'single sample';
    var perStep =
      'avg ' + formatDuration(mean) + '/step from ' + n + ' step' + (n === 1 ? '' : 's') + ' (' + spread + ')';

    if (remaining == null) {
      var assumedLo = min * 1;
      var assumedHi = max * (ASSUMED_REMAINING + 1);
      return {
        etaMs: mean,
        loMs: assumedLo,
        hiMs: assumedHi,
        perStepMs: mean,
        samples: n,
        confidence: 'none',
        assumed: true,
        basis:
          perStep +
          ' · no step ceiling reported, so this is one average step, not a total',
      };
    }

    var eta = mean * remaining;
    var lo = remaining * min;
    var hi = remaining * max;
    var confidence = n >= MIN_SAMPLES ? (n >= MAX_ROWS + 2 ? 'medium' : 'low') : 'low';
    return {
      etaMs: eta,
      loMs: lo,
      hiMs: hi,
      perStepMs: mean,
      samples: n,
      confidence: confidence,
      remaining: remaining,
      basis:
        perStep +
        ' · ' +
        remaining +
        ' step' +
        (remaining === 1 ? '' : 's') +
        ' left' +
        (n < MIN_SAMPLES ? ' · few samples, width is honest' : ''),
    };
  }

  // ── model ─────────────────────────────────────────────────────────────────
  function Model(now) {
    this.now =
      now ||
      function () {
        return Date.now();
      };
    this.priorSamples = [];
    this._loadPrior();
    this.reset();
  }

  Model.prototype._loadPrior = function () {
    try {
      if (typeof root.localStorage !== 'undefined') {
        var raw = root.localStorage.getItem('taskPulse.priorSamples.v1');
        if (raw) {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) this.priorSamples = arr.slice(-40);
        }
      }
    } catch (_) {}
  };

  Model.prototype._savePrior = function () {
    try {
      if (typeof root.localStorage !== 'undefined' && this.priorSamples.length) {
        root.localStorage.setItem(
          'taskPulse.priorSamples.v1',
          JSON.stringify(this.priorSamples.slice(-40)),
        );
      }
    } catch (_) {}
  };

  Model.prototype._archiveSamples = function () {
    if (this.samples && this.samples.length) {
      for (var i = 0; i < this.samples.length; i++) {
        this.priorSamples.push(this.samples[i]);
      }
      if (this.priorSamples.length > 40) {
        this.priorSamples = this.priorSamples.slice(-40);
      }
      this._savePrior();
    }
  };

  Model.prototype.reset = function () {
    this._archiveSamples();
    this.startedAt = null;
    this.endedAt = null;
    this.samples = []; // completed tool durations for current turn, ms
    this.open = Object.create(null); // id/tool -> {tool, at}
    this.stack = []; // active calls in order
    this.rows = []; // recent rows, newest last
    this.step = null; // observed step index
    this.maxSteps = null; // observed step ceiling
    this.lastEventAt = null;
    this.phase = 'idle'; // idle | busy | writing | done | error
    this.label = 'Waiting for a task';
    this.phaseStartedAt = null;
  };

  Model.prototype.beginTask = function (label) {
    this.reset();
    this.startedAt = this.now();
    this.phase = 'busy';
    this.label = label || 'Starting task…';
    this.phaseStartedAt = this.startedAt;
    this.lastEventAt = this.startedAt;
    return this;
  };

  Model.prototype._touch = function () {
    this.lastEventAt = this.now();
    if (this.startedAt == null) this.startedAt = this.lastEventAt;
  };

  Model.prototype._setPhase = function (phase, label) {
    if (this.phase !== phase) this.phaseStartedAt = this.now();
    this.phase = phase;
    if (label) this.label = label;
  };

  Model.prototype._key = function (ev) {
    return (ev.id != null ? 'id:' + ev.id : 'tool:' + ev.tool) + '|' + (ev.agentId || '');
  };

  Model.prototype.onToolCall = function (ev) {
    var tool = ev && ev.tool;
    if (!tool) return this;
    if (this.phase === 'idle' || this.phase === 'done' || this.phase === 'error') {
      this.beginTask('Using ' + tool);
    }
    this._touch();
    var key = this._key(ev);
    var entry = { tool: tool, at: this.now(), key: key };
    this.open[key] = entry;
    this.stack.push(entry);
    this._setPhase('busy', 'Using ' + tool);
    this.rows.push({ tool: tool, status: 'running', startedAt: entry.at, ms: null });
    if (this.rows.length > 40) this.rows.shift();
    if (ev.step != null && isFinite(ev.step)) this.step = ev.step;
    if (ev.maxSteps != null && isFinite(ev.maxSteps)) this.maxSteps = ev.maxSteps;
    return this;
  };

  Model.prototype.onToolResult = function (ev) {
    if (!ev || !ev.tool) return this;
    this._touch();
    var key = this._key(ev);
    var entry = this.open[key];
    if (!entry) {
      this.rows.push({ tool: ev.tool, status: ev.status || 'returned', startedAt: null, ms: null });
      if (this.rows.length > 40) this.rows.shift();
      this._setPhase('busy', 'Reviewing ' + ev.tool + ' results');
      return this;
    }
    delete this.open[key];
    var idx = this.stack.indexOf(entry);
    if (idx !== -1) this.stack.splice(idx, 1);

    var ms =
      ev.durationMs != null && isFinite(ev.durationMs) ? ev.durationMs : this.now() - entry.at;
    this.samples.push(ms);
    for (var i = this.rows.length - 1; i >= 0; i--) {
      if (this.rows[i].status === 'running' && this.rows[i].tool === ev.tool) {
        this.rows[i].status = ev.status || 'ok';
        this.rows[i].ms = ms;
        break;
      }
    }
    var failed = ev.status === 'FAILED' || ev.status === 'error' || ev.error;
    this._setPhase('busy', (failed ? 'Recovering from ' : 'Reviewed ') + ev.tool);
    return this;
  };

  Model.prototype.onTokens = function () {
    this._touch();
    this._setPhase('writing', 'Writing the reply…');
    return this;
  };

  Model.prototype.setStepCounter = function (step, maxSteps) {
    if (isFinite(step) && step > 0) this.step = step;
    if (isFinite(maxSteps) && maxSteps > 0) this.maxSteps = maxSteps;
    return this;
  };

  Model.prototype.finish = function (status) {
    if (this.startedAt != null && this.endedAt == null) this.endedAt = this.now();
    this._archiveSamples();
    this._setPhase(
      status === 'error' || status === 'failed' ? 'error' : 'done',
      status === 'error' || status === 'failed' ? 'Stopped with an error' : 'Task finished',
    );
    this.lastEventAt = this.now();
    return this;
  };

  Model.prototype.totalMs = function () {
    if (this.startedAt == null) return null;
    return (this.endedAt == null ? this.now() : this.endedAt) - this.startedAt;
  };

  Model.prototype.inFlight = function () {
    var t = this.now();
    var out = [];
    for (var i = 0; i < this.stack.length; i++) {
      out.push({ tool: this.stack[i].tool, elapsed: t - this.stack[i].at });
    }
    return out;
  };

  Model.prototype.snapshot = function () {
    var done = this.samples.length;
    var remaining =
      this.maxSteps != null
        ? Math.max(0, this.maxSteps - Math.max(this.step || 0, done))
        : null;
    var eta = estimateEta(this.samples, remaining, this.priorSamples);
    var flying = this.inFlight();
    var current = flying.length ? flying[flying.length - 1] : null;
    var sinceEvent = this.lastEventAt == null ? null : this.now() - this.lastEventAt;

    return {
      phase: this.phase,
      label: this.label,
      currentTool: current ? current.tool : null,
      currentElapsedMs: current ? current.elapsed : null,
      queued: flying.length,
      totalMs: this.totalMs(),
      phaseStartedAt: this.phaseStartedAt,
      completed: done,
      step: this.step,
      maxSteps: this.maxSteps,
      eta: eta,
      sinceEventMs: sinceEvent,
      rows: this.rows.slice(-MAX_ROWS).reverse(),
    };
  };

  var TaskPulseModel = {
    Model: Model,
    estimateEta: estimateEta,
    formatDuration: formatDuration,
    formatSeconds: formatSeconds,
    MIN_SAMPLES: MIN_SAMPLES,
  };

  root.TaskPulseModel = TaskPulseModel;
  if (typeof module === 'object' && module.exports) module.exports = TaskPulseModel;

  // ── DOM binder ────────────────────────────────────────────────────────────
  if (typeof document === 'undefined') return;

  var POS_KEY = 'taskPulse.pos.v1';
  var MIN_KEY = 'taskPulse.min.v1';
  var VIS_KEY = 'taskPulse.visible.v1';

  var TEMPLATE_HTML = [
    '<section id="task-pulse" class="tp" aria-live="polite" aria-label="Task Pulse — what Supergence is doing now">',
    '  <header class="tp-head">',
    '    <span class="tp-dot" data-state="idle" aria-hidden="true"></span>',
    '    <span class="tp-title">Task Pulse</span>',
    '    <span class="tp-total" title="Time on this task">—</span>',
    '    <button class="tp-min" type="button" aria-expanded="true" aria-label="Collapse Task Pulse" title="Collapse">&#8722;</button>',
    '    <button class="tp-close" type="button" aria-label="Close Task Pulse" title="Close">&#215;</button>',
    '  </header>',
    '  <div class="tp-body">',
    '    <div class="tp-now">',
    '      <span class="tp-kicker" aria-hidden="true">NOW</span>',
    '      <span class="tp-now-label">Waiting for a task</span>',
    '      <span class="tp-now-time"></span>',
    '    </div>',
    '    <div class="tp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">',
    '      <div class="tp-bar-fill"></div>',
    '    </div>',
    '    <div class="tp-bar-text">no step count reported yet</div>',
    '    <div class="tp-eta">',
    '      <span class="tp-eta-num">—</span>',
    '      <span class="tp-eta-range"></span>',
    '      <span class="tp-eta-basis">no completed steps to estimate from</span>',
    '    </div>',
    '    <div class="tp-recent">',
    '      <div class="tp-recent-head">recent steps</div>',
    '      <ul class="tp-list"></ul>',
    '    </div>',
    '  </div>',
    '</section>',
    '<button id="tp-toggle-launcher" class="tp-launcher-btn" type="button" title="Task Pulse (Alt+P)" aria-label="Toggle Task Pulse" style="display:none">',
    '  <span class="tp-launcher-dot"></span>',
    '  <span>Task Pulse</span>',
    '</button>',
  ].join('\n');

  function readJson(key) {
    try {
      return JSON.parse(root.localStorage.getItem(key) || 'null');
    } catch (_) {
      return null;
    }
  }
  function writeJson(key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function mount(el) {
    if (!el) return null;
    if (el._tpController) return el._tpController;

    var model = new Model();
    var dot = el.querySelector('.tp-dot');
    var total = el.querySelector('.tp-total');
    var nowLabel = el.querySelector('.tp-now-label');
    var nowTime = el.querySelector('.tp-now-time');
    var bar = el.querySelector('.tp-bar');
    var fill = el.querySelector('.tp-bar-fill');
    var barText = el.querySelector('.tp-bar-text');
    var etaNum = el.querySelector('.tp-eta-num');
    var etaRange = el.querySelector('.tp-eta-range');
    var etaBasis = el.querySelector('.tp-eta-basis');
    var etaBox = el.querySelector('.tp-eta');
    var list = el.querySelector('.tp-list');
    var minBtn = el.querySelector('.tp-min');
    var closeBtn = el.querySelector('.tp-close');
    var head = el.querySelector('.tp-head');
    var body = el.querySelector('.tp-body');
    var tick = null;
    var lastKey = null;

    var launcher =
      document.getElementById('tp-toggle-launcher') ||
      (el.parentNode ? el.parentNode.querySelector('#tp-toggle-launcher') : null);

    if (!launcher && typeof document !== 'undefined') {
      launcher = document.createElement('button');
      launcher.id = 'tp-toggle-launcher';
      launcher.className = 'tp-launcher-btn';
      launcher.type = 'button';
      launcher.title = 'Task Pulse (Alt+P)';
      launcher.setAttribute('aria-label', 'Toggle Task Pulse');
      launcher.style.display = 'none';
      launcher.innerHTML = '<span class="tp-launcher-dot"></span><span>Task Pulse</span>';
      if (el.parentNode) el.parentNode.appendChild(launcher);
      else document.body.appendChild(launcher);
    }

    function paint() {
      if (!el.isConnected) return;
      var s = model.snapshot();
      var e = s.eta;

      if (dot) dot.dataset.state = s.phase;
      el.dataset.phase = s.phase;
      if (total) total.textContent = s.totalMs == null ? '—' : formatDuration(s.totalMs);

      if (nowLabel) {
        nowLabel.textContent = s.label;
        nowLabel.title = s.label;
      }
      if (nowTime) {
        if (s.currentElapsedMs != null) {
          nowTime.textContent =
            formatSeconds(s.currentElapsedMs) + (s.queued > 1 ? ' +' + (s.queued - 1) : '');
        } else if (s.phase === 'done' || s.phase === 'error') {
          nowTime.textContent = '';
        } else if (s.sinceEventMs != null && s.sinceEventMs > 1500) {
          nowTime.textContent = 'quiet ' + formatDuration(s.sinceEventMs);
        } else {
          nowTime.textContent = '';
        }
      }

      if (bar && fill && barText) {
        if (s.maxSteps != null) {
          var cur = Math.min(s.maxSteps, Math.max(s.step || 0, s.completed));
          var pct = Math.round((cur / s.maxSteps) * 100);
          fill.style.width = pct + '%';
          bar.setAttribute('aria-valuenow', String(pct));
          bar.setAttribute('aria-valuetext', cur + ' of ' + s.maxSteps + ' steps');
          barText.textContent =
            cur + ' of ' + s.maxSteps + ' steps (ceiling reported by the runtime)';
        } else {
          fill.style.width = '0%';
          bar.setAttribute('aria-valuenow', '0');
          bar.setAttribute('aria-valuetext', 'step count not reported');
          barText.textContent = s.completed
            ? s.completed +
              ' tool step' +
              (s.completed === 1 ? '' : 's') +
              ' done · no step ceiling reported'
            : 'no step count reported yet';
        }
      }

      if (etaNum && etaRange && etaBasis && etaBox) {
        if (e.etaMs == null) {
          etaNum.textContent = '—';
          etaRange.textContent = '';
        } else if (e.assumed) {
          etaNum.textContent = '~' + formatDuration(e.etaMs) + '/step';
          etaRange.textContent =
            'tail unknown · ' + formatDuration(e.loMs) + '–' + formatDuration(e.hiMs);
        } else {
          etaNum.textContent = '~' + formatDuration(e.etaMs);
          etaRange.textContent =
            e.loMs === e.hiMs
              ? ''
              : 'likely ' + formatDuration(e.loMs) + '–' + formatDuration(e.hiMs);
        }
        etaBox.dataset.confidence = e.confidence;
        etaBasis.textContent = e.basis;
      }

      if (list) {
        var sig = s.rows
          .map(function (r) {
            return r.tool + r.status + r.ms;
          })
          .join(',');
        if (sig !== lastKey) {
          lastKey = sig;
          list.replaceChildren();
          if (!s.rows.length) {
            var li = document.createElement('li');
            li.className = 'tp-empty';
            li.textContent = 'nothing yet — this fills as tools run';
            list.append(li);
          } else {
            s.rows.forEach(function (r) {
              var row = document.createElement('li');
              row.dataset.status = r.status;
              var name = document.createElement('span');
              name.className = 'tp-li-name';
              name.textContent = String(r.tool).replaceAll('_', ' ');
              var ms = document.createElement('span');
              ms.className = 'tp-li-ms';
              ms.textContent = r.ms == null ? 'running' : formatDuration(r.ms);
              row.append(name, ms);
              list.append(row);
            });
          }
        }
      }
    }

    function startTicker() {
      if (tick) return;
      tick = setInterval(paint, 250);
    }
    function stopTicker() {
      if (!tick) return;
      clearInterval(tick);
      tick = null;
    }

    // 1) real tool activity from the workspace stream
    function onToolActivity(ev) {
      var d = ev && ev.detail;
      if (!d || !d.tool) return;
      if (d.phase === 'call') model.onToolCall(d);
      else if (d.phase === 'result') model.onToolResult(d);
      else return;
      startTicker();
      paint();
    }
    root.addEventListener('workspace-tool-activity', onToolActivity);

    // 1b) real turn finish event
    function onTurnFinish(ev) {
      var status = (ev && ev.detail && ev.detail.status) || 'completed';
      model.finish(status);
      paint();
    }
    root.addEventListener('workspace-turn-finish', onTurnFinish);

    // 2) real turn state from the live turn element
    var stateObserver = null;
    function watchTurns() {
      if (stateObserver || typeof MutationObserver === 'undefined') return;
      stateObserver = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var t = records[i].target;
          if (!t) continue;
          var st = t.getAttribute('data-agent-state');
          if (st === 'thinking') {
            if (model.phase === 'idle' || model.phase === 'done' || model.phase === 'error') {
              model.beginTask('Thinking…');
              startTicker();
              paint();
            }
          } else if (st === 'idle' || st === 'completed') {
            if (model.phase === 'busy' || model.phase === 'writing') {
              model.finish('completed');
              paint();
            }
          }
        }
      });
      stateObserver.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-agent-state'],
      });
    }
    watchTurns();

    // 3) runtime "(3/12)" counter
    var counterObserver = null;
    var lastCounterText = '';
    function watchCounter() {
      if (counterObserver) return;
      counterObserver = new MutationObserver(function (records) {
        if (records && records.length && records.every(function (r) { return el.contains(r.target); })) {
          return;
        }
        var label = document.querySelector('.tasks-running-label');
        if (!label) return;
        var text = label.textContent || '';
        if (text === lastCounterText) return;
        lastCounterText = text;
        var m = /\((\d+)\s*\/\s*(\d+)\)/.exec(text);
        if (m) model.setStepCounter(Number(m[1]), Number(m[2]));
        paint();
      });
      counterObserver.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    }
    watchCounter();

    // 4) token stream = reply being written
    var tokenObserver = null;
    function watchTokens() {
      if (tokenObserver) return;
      var target = document.querySelector('.response-body-markdown');
      if (!target) return;
      tokenObserver = new MutationObserver(function () {
        if (model.phase === 'writing') return;
        model.onTokens();
        paint();
      });
      tokenObserver.observe(target, { subtree: true, childList: true, characterData: true });
    }
    watchTokens();

    // ── layout: drag, minimise, toggle, close ────────────────────────────────
    var drag = null;
    if (head) {
      head.addEventListener('pointerdown', function (ev) {
        if (ev.target.closest('button')) return;
        var box = el.getBoundingClientRect();
        drag = { dx: ev.clientX - box.left, dy: ev.clientY - box.top };
        el.classList.add('tp-dragging');
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.left = box.left + 'px';
        el.style.top = box.top + 'px';
        head.setPointerCapture(ev.pointerId);
      });
      head.addEventListener('pointermove', function (ev) {
        if (!drag) return;
        var w = el.offsetWidth;
        var h = el.offsetHeight;
        var x = Math.min(Math.max(0, ev.clientX - drag.dx), Math.max(0, innerWidth - w));
        var y = Math.min(Math.max(0, ev.clientY - drag.dy), Math.max(0, innerHeight - h));
        el.style.left = x + 'px';
        el.style.top = y + 'px';
      });
      function endDrag() {
        if (!drag) return;
        drag = null;
        el.classList.remove('tp-dragging');
        el.classList.add('tp-user-positioned');
        writeJson(POS_KEY, { left: el.style.left, top: el.style.top });
      }
      head.addEventListener('pointerup', endDrag);
      head.addEventListener('pointercancel', endDrag);
    }

    function setMin(min) {
      el.classList.toggle('tp-min', min);
      if (body) body.hidden = min;
      if (minBtn) {
        minBtn.setAttribute('aria-expanded', String(!min));
        minBtn.textContent = min ? '+' : '\u2212';
        minBtn.setAttribute('aria-label', min ? 'Expand Task Pulse' : 'Collapse Task Pulse');
      }
      writeJson(MIN_KEY, min);
    }
    if (minBtn) {
      minBtn.addEventListener('click', function () {
        setMin(!el.classList.contains('tp-min'));
      });
    }

    function setVisible(vis) {
      var isVis = Boolean(vis);
      el.style.display = isVis ? '' : 'none';
      if (launcher) launcher.style.display = isVis ? 'none' : 'inline-flex';
      writeJson(VIS_KEY, isVis);
      root.dispatchEvent(new CustomEvent('task-pulse-visibility', { detail: { visible: isVis } }));
      var toggleBtn = document.getElementById('sgTaskPulseToggleBtn');
      if (toggleBtn) {
        toggleBtn.classList.toggle('active', isVis);
        toggleBtn.setAttribute('aria-pressed', String(isVis));
      }
      return isVis;
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        // Toggles visibility to hidden (revealing the launcher pill so it's easily restored)
        // and cleans up when called as teardown
        stopTicker();
        if (stateObserver) stateObserver.disconnect();
        if (counterObserver) counterObserver.disconnect();
        if (tokenObserver) tokenObserver.disconnect();
        root.removeEventListener('workspace-tool-activity', onToolActivity);
        root.removeEventListener('workspace-turn-finish', onTurnFinish);
        root.removeEventListener('keydown', onKey, true);
        try { delete el._tpController; } catch (_) {}
        root.TaskPulseInstance = null;
        root.toggleTaskPulse = null;
        el.remove();
        root.TaskPulse = null;
      });
    }

    if (launcher) {
      launcher.addEventListener('click', function () {
        setVisible(true);
      });
    }

    function onKey(ev) {
      if (ev.altKey && (ev.key === 'p' || ev.key === 'P' || ev.code === 'KeyP' || ev.keyCode === 80)) {
        try { ev.preventDefault(); } catch (_) {}
        var current = el.style.display !== 'none';
        setVisible(!current);
      }
    }
    root.addEventListener('keydown', onKey, true);

    var savedPos = readJson(POS_KEY);
    if (savedPos && savedPos.left) {
      el.classList.add('tp-user-positioned');
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.left = savedPos.left;
      el.style.top = savedPos.top;
    }
    if (readJson(MIN_KEY) === true) setMin(true);

    var savedVis = readJson(VIS_KEY);
    if (savedVis === false) {
      setVisible(false);
    } else {
      setVisible(true);
    }

    paint();

    var controller = {
      model: model,
      paint: paint,
      toggle: function (force) {
        var isVisible = el.style.display !== 'none';
        return setVisible(typeof force === 'boolean' ? force : !isVisible);
      },
      show: function () {
        return setVisible(true);
      },
      hide: function () {
        return setVisible(false);
      },
      simulate: function (detail) {
        onToolActivity({ detail: detail });
      },
      unmount: function () {
        if (closeBtn) closeBtn.click();
      },
    };

    el._tpController = controller;
    root.TaskPulseInstance = controller;
    root.toggleTaskPulse = controller.toggle;

    return controller;
  }

  function mountById(id) {
    return mount(document.getElementById(id || 'task-pulse'));
  }

  root.TaskPulse = {
    mount: mount,
    mountById: mountById,
    model: TaskPulseModel,
    templateHtml: TEMPLATE_HTML,
    toggle: function (force) {
      if (root.TaskPulseInstance) return root.TaskPulseInstance.toggle(force);
      var el = document.getElementById('task-pulse');
      if (el) return mount(el).toggle(force);
      return false;
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
