// Supergence Screen Live HUD — Immediate Actions, Text Input, Region Capture & Auto-Disappearing Overlay
// Aligned to Supergence brand tokens (#050608 / #07080b / #0c0e12 / #5c3a24); no ellipsis loaders.

(function initScreenHud() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('sgScreenHudRoot')) return;

  const root = document.createElement('div');
  root.id = 'sgScreenHudRoot';

  const toast = document.createElement('div');
  toast.id = 'sgScreenToast';
  toast.className = 'sg-screen-toast';
  toast.hidden = true;
  toast.innerHTML =
    '<div class="sg-screen-toast-header">' +
    '  <span class="sg-screen-toast-dot" aria-hidden="true"></span>' +
    '  <span class="sg-screen-toast-title" id="sgToastTitle">Supergence</span>' +
    '</div>' +
    '<div class="sg-screen-toast-body" id="sgToastBody"></div>';

  const panel = document.createElement('section');
  panel.className = 'sg-screen-hud';
  panel.id = 'sgScreenHudPanel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Supergence Screen Live');
  panel.innerHTML = [
    '<div class="sg-screen-hud-header">',
    '  <div class="sg-screen-hud-title">',
    '    <span class="sg-live-top-beacon" aria-hidden="true"></span>',
    '    <span class="sg-screen-hud-wordmark">Supergence Live</span>',
    '    <span class="sg-screen-hud-model" id="sgHudModel">Default model</span>',
    '  </div>',
    '  <div class="sg-screen-hud-actions">',
    '    <span class="sg-screen-hud-status" id="sgHudStatus" data-state="ready">Ready</span>',
    '    <button type="button" class="sg-hud-btn" id="sgHudStop" hidden>Stop</button>',
    '    <button type="button" class="sg-hud-btn sg-hud-btn-icon" id="sgHudClose" aria-label="Close Screen Live" title="Close (Esc)">',
    '      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    '    </button>',
    '  </div>',
    '</div>',
    '<form class="sg-screen-hud-form" id="sgHudForm">',
    '  <input type="text" class="sg-screen-hud-input" id="sgHudInput" placeholder="Tell Supergence what to see, click, or do" autocomplete="off" />',
    '  <button type="button" class="sg-hud-btn" id="sgHudPickRegion" title="Capture a specific screen region">',
    '    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7V4h3M20 7V4h-3M4 17v3h3M20 17v3h-3"/></svg>',
    '    <span>Region</span>',
    '  </button>',
    '  <button type="submit" class="sg-hud-btn sg-hud-btn-primary" id="sgHudRun" aria-label="Run action">',
    '    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    '  </button>',
    '</form>',
    '<div class="sg-screen-hud-region" id="sgHudRegionRow" hidden>',
    '  <label class="sg-region-field"><span>X</span><input type="number" id="sgRegX" aria-label="Region X" /></label>',
    '  <label class="sg-region-field"><span>Y</span><input type="number" id="sgRegY" aria-label="Region Y" /></label>',
    '  <label class="sg-region-field"><span>W</span><input type="number" id="sgRegW" aria-label="Region Width" /></label>',
    '  <label class="sg-region-field"><span>H</span><input type="number" id="sgRegH" aria-label="Region Height" /></label>',
    '</div>',
    '<div class="sg-screen-hud-reply" id="sgHudReply" hidden></div>',
  ].join('\n');

  root.appendChild(toast);
  root.appendChild(panel);
  document.body.appendChild(root);

  const $ = (id) => document.getElementById(id);
  const modelBadge = $('sgHudModel');
  const statusEl = $('sgHudStatus');
  const stopBtn = $('sgHudStop');
  const closeBtn = $('sgHudClose');
  const form = $('sgHudForm');
  const input = $('sgHudInput');
  const pickRegionBtn = $('sgHudPickRegion');
  const regionRow = $('sgHudRegionRow');
  const replyEl = $('sgHudReply');
  const toastTitle = $('sgToastTitle');
  const toastBody = $('sgToastBody');

  let activeRunId = null;
  let toastTimer = null;
  let pollTimer = null;

  function setStatus(label, state = 'ready') {
    statusEl.textContent = label;
    statusEl.setAttribute('data-state', state);
  }

  function showToast(title, text, durationMs = 5000) {
    if (toastTimer) clearTimeout(toastTimer);
    toastTitle.textContent = title || 'Supergence';
    toastBody.textContent = text || '';
    toast.hidden = false;
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, Math.max(1000, Math.min(30000, Number(durationMs) || 5000)));
  }

  function showReply(text) {
    if (!text) {
      replyEl.hidden = true;
      replyEl.textContent = '';
      return;
    }
    replyEl.textContent = text;
    replyEl.hidden = false;
  }

  async function refreshStatus() {
    try {
      const res = await fetch('/api/screen/status');
      if (!res.ok) return;
      const data = await res.json();
      if (data.model) modelBadge.textContent = data.model;
      const running = (data.runs || []).find((r) => r.status === 'running');
      if (running) {
        activeRunId = running.runId;
        setStatus(`Acting (${running.steps?.length || 0})`, 'acting');
        stopBtn.hidden = false;
      } else if (activeRunId) {
        const finished = (data.runs || []).find((r) => r.runId === activeRunId);
        if (finished) {
          activeRunId = null;
          stopBtn.hidden = true;
          setStatus(finished.status === 'failed' ? 'Failed' : 'Done', finished.status === 'failed' ? 'failed' : 'ready');
          const last = finished.steps?.[finished.steps.length - 1];
          if (finished.error) showReply(finished.error);
          else if (finished.reply) showReply(finished.reply);
          else if (last?.result?.message) showReply(last.result.message);
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        }
      }
    } catch {}
  }

  function mountTopLiveButton() {
    if (document.getElementById('workspaceBtnLiveWorker')) return true;
    const actions = document.querySelector('.sg-top-dynamic-island .sg-session-actions');
    if (!actions) return false;
    const btn = document.createElement('button');
    btn.id = 'workspaceBtnLiveWorker';
    btn.type = 'button';
    btn.className = 'sg-live-top-btn';
    btn.setAttribute('aria-label', 'Activate Live Worker');
    btn.title = 'Activate Live Worker (Alt+Shift+S)';
    btn.innerHTML = '<span class="sg-live-top-beacon" aria-hidden="true"></span><span>Live</span>';
    btn.addEventListener('click', () => setOpen(panel.hidden));
    const wsSwitch = actions.querySelector('.sg-workspace-switch');
    if (wsSwitch) actions.insertBefore(btn, wsSwitch);
    else actions.prepend(btn);
    return true;
  }

  if (!mountTopLiveButton()) {
    const obs = new MutationObserver(() => {
      if (mountTopLiveButton()) obs.disconnect();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  function setOpen(nextOpen) {
    panel.hidden = !nextOpen;
    const topBtn = document.getElementById('workspaceBtnLiveWorker');
    if (topBtn) topBtn.setAttribute('data-active', String(nextOpen));
    if (nextOpen) {
      void refreshStatus();
      input.focus();
    }
  }

  closeBtn.addEventListener('click', () => {
    setOpen(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      setOpen(panel.hidden);
    } else if (e.key === 'Escape' && !panel.hidden && document.activeElement === input) {
      setOpen(false);
    }
  });

  stopBtn.addEventListener('click', async () => {
    await fetch('/api/screen/autopilot/stop', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ runId: activeRunId }),
    }).catch(() => {});
    activeRunId = null;
    stopBtn.hidden = true;
    setStatus('Stopped', 'ready');
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const instruction = input.value.trim();
    if (!instruction) return;

    const rx = Number($('sgRegX').value);
    const ry = Number($('sgRegY').value);
    const rw = Number($('sgRegW').value);
    const rh = Number($('sgRegH').value);
    const hasRegion = !regionRow.hidden && rw > 15 && rh > 15;

    if (hasRegion) {
      setStatus('Inspecting', 'inspecting');
      try {
        const res = await fetch('/api/screen/inspect-region', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            question: instruction,
            writeToScreen: true,
            durationMs: 7000,
          }),
        });
        const data = await res.json();
        setStatus(data.success ? 'Done' : 'Failed', data.success ? 'ready' : 'failed');
        showReply(data.reply || data.error || 'No reply');
        if (data.reply) showToast('Region Reply', data.reply, 7000);
      } catch (err) {
        setStatus('Failed', 'failed');
        showReply(err.message);
      }
      return;
    }

    setStatus('Acting', 'acting');
    showReply('');
    try {
      const res = await fetch('/api/screen/autopilot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          instruction,
          delayMs: 2500,
          maxSteps: 8,
          writeToScreen: true,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setStatus('Failed', 'failed');
        showReply(data.error || 'Could not start action.');
        return;
      }
      activeRunId = data.runId;
      stopBtn.hidden = false;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(refreshStatus, 1200);
    } catch (err) {
      setStatus('Failed', 'failed');
      showReply(err.message);
    }
  });

  pickRegionBtn.addEventListener('click', () => {
    regionRow.hidden = false;
    const backdrop = document.createElement('div');
    backdrop.className = 'sg-region-selector-backdrop';
    const box = document.createElement('div');
    box.className = 'sg-region-selector-box';
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);

    let startX = 0;
    let startY = 0;
    let dragging = false;

    const cleanup = () => {
      backdrop.remove();
    };

    backdrop.addEventListener('mousedown', (ev) => {
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
      box.style.left = startX + 'px';
      box.style.top = startY + 'px';
      box.style.width = '0px';
      box.style.height = '0px';
    });

    backdrop.addEventListener('mousemove', (ev) => {
      if (!dragging) return;
      const x = Math.min(startX, ev.clientX);
      const y = Math.min(startY, ev.clientY);
      const w = Math.abs(ev.clientX - startX);
      const h = Math.abs(ev.clientY - startY);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.width = w + 'px';
      box.style.height = h + 'px';
    });

    backdrop.addEventListener('mouseup', async (ev) => {
      if (!dragging) return;
      dragging = false;
      const x = Math.round(Math.min(startX, ev.clientX) + (window.screenX || 0));
      const y = Math.round(Math.min(startY, ev.clientY) + (window.screenY || 0));
      const w = Math.round(Math.abs(ev.clientX - startX));
      const h = Math.round(Math.abs(ev.clientY - startY));
      cleanup();
      if (w < 16 || h < 16) return;

      $('sgRegX').value = String(x);
      $('sgRegY').value = String(y);
      $('sgRegW').value = String(w);
      $('sgRegH').value = String(h);

      setStatus('Inspecting', 'inspecting');
      const question = input.value.trim() || 'Describe what is inside this selected screen region.';
      try {
        const res = await fetch('/api/screen/inspect-region', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            x,
            y,
            width: w,
            height: h,
            question,
            writeToScreen: true,
            durationMs: 7000,
          }),
        });
        const data = await res.json();
        setStatus(data.success ? 'Done' : 'Failed', data.success ? 'ready' : 'failed');
        showReply(data.reply || data.error || 'No reply');
        if (data.reply) showToast('Region Reply', data.reply, 7000);
      } catch (err) {
        setStatus('Failed', 'failed');
        showReply(err.message);
      }
    });

    backdrop.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') cleanup();
    });
  });

  window.__sgScreenHud = {
    toggle: () => setOpen(panel.hidden),
    open: () => setOpen(true),
    close: () => setOpen(false),
    showToast,
    showReply,
    refreshStatus,
  };
})();
