// Supergence Screen Live HUD — Immediate Actions, Text Input, Region Capture & Auto-Disappearing Overlay
// No ellipsis (...) loaders, no CSS animations; uses configured default model from Supergence settings.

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
    '<div class="sg-screen-toast-title" id="sgToastTitle">Supergence</div>' +
    '<div class="sg-screen-toast-body" id="sgToastBody"></div>';

  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'sg-screen-hud-launcher';
  launcher.id = 'sgScreenHudLauncher';
  launcher.setAttribute('aria-label', 'Toggle Screen Live HUD');
  launcher.textContent = 'Screen Live';

  const panel = document.createElement('section');
  panel.className = 'sg-screen-hud';
  panel.id = 'sgScreenHudPanel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Supergence Screen Live');
  panel.innerHTML = [
    '<div class="sg-screen-hud-header">',
    '  <div class="sg-screen-hud-title">',
    '    <span>Screen Live</span>',
    '    <span class="sg-screen-hud-badge" id="sgHudModel">Default model</span>',
    '  </div>',
    '  <div class="sg-screen-hud-actions">',
    '    <span class="sg-screen-hud-status" id="sgHudStatus">Ready</span>',
    '    <button type="button" class="sg-hud-btn" id="sgHudStop" hidden>Stop</button>',
    '    <button type="button" class="sg-hud-btn" id="sgHudClose" aria-label="Close Screen Live">Close</button>',
    '  </div>',
    '</div>',
    '<form class="sg-screen-hud-form" id="sgHudForm">',
    '  <input type="text" class="sg-screen-hud-input" id="sgHudInput" placeholder="Write instruction, question, or action" autocomplete="off" />',
    '  <button type="button" class="sg-hud-btn" id="sgHudPickRegion" title="Select screen region to inspect">Region</button>',
    '  <button type="submit" class="sg-hud-btn sg-hud-btn-primary" id="sgHudRun">Run</button>',
    '</form>',
    '<div class="sg-screen-hud-region" id="sgHudRegionRow" hidden>',
    '  <input type="number" id="sgRegX" placeholder="X" aria-label="Region X" />',
    '  <input type="number" id="sgRegY" placeholder="Y" aria-label="Region Y" />',
    '  <input type="number" id="sgRegW" placeholder="W" aria-label="Region Width" />',
    '  <input type="number" id="sgRegH" placeholder="H" aria-label="Region Height" />',
    '</div>',
    '<div class="sg-screen-hud-reply" id="sgHudReply" hidden></div>',
  ].join('\n');

  root.appendChild(toast);
  root.appendChild(launcher);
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
        statusEl.textContent = `Acting (${running.steps?.length || 0})`;
        stopBtn.hidden = false;
      } else if (activeRunId) {
        const finished = (data.runs || []).find((r) => r.runId === activeRunId);
        if (finished) {
          activeRunId = null;
          stopBtn.hidden = true;
          statusEl.textContent = finished.status === 'failed' ? 'Failed' : 'Done';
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

  function setOpen(nextOpen) {
    panel.hidden = !nextOpen;
    const topBtn = document.getElementById('workspaceBtnLiveWorker');
    if (topBtn) topBtn.setAttribute('data-active', String(nextOpen));
    if (nextOpen) {
      void refreshStatus();
      input.focus();
    }
  }

  launcher.addEventListener('click', () => {
    setOpen(panel.hidden);
  });

  closeBtn.addEventListener('click', () => {
    setOpen(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      setOpen(panel.hidden);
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
    statusEl.textContent = 'Stopped';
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
      statusEl.textContent = 'Inspecting';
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
        statusEl.textContent = data.success ? 'Done' : 'Failed';
        showReply(data.reply || data.error || 'No reply');
        if (data.reply) showToast('Region Reply', data.reply, 7000);
      } catch (err) {
        statusEl.textContent = 'Failed';
        showReply(err.message);
      }
      return;
    }

    statusEl.textContent = 'Acting';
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
        statusEl.textContent = 'Failed';
        showReply(data.error || 'Could not start action.');
        return;
      }
      activeRunId = data.runId;
      stopBtn.hidden = false;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(refreshStatus, 1200);
    } catch (err) {
      statusEl.textContent = 'Failed';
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

      statusEl.textContent = 'Inspecting';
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
        statusEl.textContent = data.success ? 'Done' : 'Failed';
        showReply(data.reply || data.error || 'No reply');
        if (data.reply) showToast('Region Reply', data.reply, 7000);
      } catch (err) {
        statusEl.textContent = 'Failed';
        showReply(err.message);
      }
    });

    backdrop.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') cleanup();
    });
  });

  // Expose public hook for WebSocket overlay messages and top workspace Live button
  window.__sgScreenHud = {
    toggle: () => setOpen(panel.hidden),
    open: () => setOpen(true),
    close: () => setOpen(false),
    showToast,
    showReply,
    refreshStatus,
  };
})();
