// Shared by the interactive workspace and the interactive first-run composer.
// Keep user-provided values out of this static template.
window.renderWorkspaceComposer = () => `
<!-- Docked Bottom Sleek Capsule Composer -->
<div class="sg-card-composer-wrap">
  <div class="sg-composer-lens-wash" aria-hidden="true"></div>
  <div class="sg-card-composer-capsule">
    <span class="sg-composer-current" aria-hidden="true" data-glass-skip></span>
    <label class="shell-sr-only" for="sgCardInput">Message Supergence</label>
    <textarea rows="1" class="sg-capsule-input" id="sgCardInput" name="message" autocomplete="off" placeholder="Message Supergence…"></textarea>
    <button type="button" class="sg-composer-context-button" id="sgComposerContextButton" aria-controls="sgComposerAddActions" aria-expanded="false" aria-label="Add files and context" title="Add files and context">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
    </button>
  <div class="sg-composer-add-actions" id="sgComposerAddActions" inert role="group" aria-label="Composer actions">
    <div class="sg-composer-add-actions-inner">
    <button type="button" id="sgComposerAttachFiles"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m21 11-8 8a5 5 0 0 1-7-7l9-9a3 3 0 0 1 4 4l-9 9a1 1 0 0 1-2-2l8-8"/></svg>Attach files</button>
    <button type="button" id="sgComposerAddNotes"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6m-6 4h6"/></svg>Add notes</button>
    <button type="button" id="sgComposerMemory" aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M12 7.5v4m0 0-7 4m7-4 7 4"/></svg>Conversation memory</button>
    <button type="button" id="sgComposerWorkspaceFiles"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>Open workspace files</button>
    <button type="button" id="sgComposerAddSpecialist"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m3-12v6m-3-3h6"/></svg>Add a specialist</button>
    </div>
  </div>
  <div class="sg-composer-tools">
    <button type="button" class="sg-composer-dictate" id="sgComposerDictate" aria-label="Dictate" aria-pressed="false" title="Dictate" disabled>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
    </button>
    <span class="sg-composer-context-status" id="sgComposerContextStatus" role="status"></span>
    <span class="sg-composer-voice-status" id="sgComposerVoiceStatus" role="status"></span>
    <button type="button" class="sg-composer-model-pill" id="sgComposerModelPill" popovertarget="sgQuickModelPicker" aria-controls="sgQuickModelPicker" aria-expanded="false">
      <span class="sg-model-name-text">Select model</span>
      <svg class="sg-composer-model-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m7 10 5 5 5-5"/></svg>
    </button>
    <div id="sgQuickModelPicker" class="sg-glass-popover" popover aria-labelledby="sgQuickModelTitle" role="group">
      <h2 id="sgQuickModelTitle" tabindex="-1">Choose a model</h2>
      <label class="shell-sr-only" for="sgQuickModelSearch">Find a model or provider</label>
      <input type="search" id="sgQuickModelSearch" name="model-search" placeholder="Find a model or provider…" autocomplete="off" spellcheck="false">
      <div class="sg-quick-model-list"></div>
      <p class="sg-quick-model-empty" role="status" hidden>No matching models.</p>
      <p class="sg-quick-model-status" role="status"></p>
      <button type="button" class="sg-quick-model-manage">Manage models and providers</button>
    </div>
    <div class="sg-effort">
      <button type="button" class="sg-effort-dial" id="sgEffortDial" role="slider" aria-label="Effort" aria-valuemin="1" aria-valuemax="5" aria-valuenow="3" aria-valuetext="Standard. Everyday work with tools and a moderate budget.">
        <span class="sg-effort-well" aria-hidden="true"><span class="sg-effort-liquid"></span></span>
        <span class="sg-effort-needle" aria-hidden="true"></span>
      </button>
      <span class="sg-effort-name" id="sgEffortName">Standard</span>
    </div>
  </div>
  <button type="button" class="sg-composer-circle-send" id="sgCardSubmitBtn" aria-label="Send message" title="Send message">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 19V5m-6 6 6-6 6 6"></path>
    </svg>
  </button>
  </div>
  <input type="file" id="sgComposerFileInput" multiple hidden>
  <ul class="sg-composer-attachments" id="sgComposerAttachments" aria-label="Files to attach" hidden></ul>
  <dialog class="shell-dialog sg-composer-context-dialog" id="sgComposerContextDialog" aria-labelledby="sgComposerContextTitle">
    <form method="dialog">
      <label id="sgComposerContextTitle" for="sgComposerContextText">Context for your next message</label>
      <textarea id="sgComposerContextText" rows="6" maxlength="12000" placeholder="Paste notes, an excerpt, or background information" autofocus></textarea>
      <div class="sg-composer-context-actions">
        <button type="submit" value="cancel">Cancel</button>
        <button type="submit" value="save">Save context</button>
      </div>
    </form>
  </dialog>
</div>
`;

(() => {
  // Change the speed of the running laps without resetting their position.
  window.bindComposerCurrent = (input) => {
    const rim = input.closest('.sg-card-composer-capsule').querySelector('.sg-composer-current');
    const view = input.ownerDocument.defaultView;
    const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
    let lastInput = 0;
    let previous = 0;
    let strength = 0;
    let laps = [];

    function settle(now) {
      const dt = Math.max(0, now - previous);
      previous = now;
      const active = now - lastInput < 165;
      const target = active ? 1 : 0;
      strength += (target - strength) * (1 - Math.exp(-dt / (active ? 65 : 330)));
      if (!rim.isConnected || reduced.matches || !laps.some(lap => lap.playState === 'running')) strength = 0;
      if (!active && strength < 0.015) strength = 0;
      for (const lap of laps) lap.updatePlaybackRate(1 + strength * 1.35);
      if (strength > 0 || (active && dt === 0)) {
        view.requestAnimationFrame(settle);
      } else {
        laps = [];
      }
    }

    let release;
    input.addEventListener('input', (event) => {
      if (!event.isTrusted || reduced.matches) return;
      lastInput = view.performance.now();
      if (!laps.length) {
        laps = rim.getAnimations({ subtree: true }).filter(a => a.animationName === 'sg-composer-lap');
        if (!laps.length) return;
        previous = lastInput;
        view.requestAnimationFrame(settle);
      }
      rim.classList.add('is-typing');
      view.clearTimeout(release);
      release = view.setTimeout(() => rim.classList.remove('is-typing'), 210);
    });
  };

  const effortStops = [
    {
      name: 'Light',
      summary: 'Short answers. One step. Uses the least tokens.',
      detail: '1k tokens · Direct',
    },
    {
      name: 'Quick',
      summary: 'A few read steps. Faster than a full task.',
      detail: '2k tokens · 3 read steps',
    },
    {
      name: 'Standard',
      summary: 'Everyday work with tools and a moderate budget.',
      detail: '4k tokens · 8 steps',
    },
    {
      name: 'Thorough',
      summary: 'Longer tasks and more tool steps.',
      detail: '8k tokens · 16 steps',
    },
    {
      name: 'Deep',
      summary: 'The full budget. The most complex work this dial allows.',
      detail: '16k tokens · 24 steps',
    },
  ];

  window.bindEffortDial = function (container, onChange) {
    const dial = container.querySelector('#sgEffortDial');
    const name = container.querySelector('#sgEffortName');
    if (!dial || !name) return;
    const storageKey = 'sis_effort_level';
    const readStored = () => {
      try {
        const value = Number(localStorage.getItem(storageKey));
        return Number.isInteger(value) && value >= 1 && value <= 5 ? value : 3;
      } catch {
        return 3;
      }
    };
    const apply = (level) => {
      const stop = effortStops[level - 1];
      dial.setAttribute('aria-valuenow', String(level));
      dial.setAttribute('aria-valuetext', `${stop.name}. ${stop.summary}`);
      dial.title = `Effort: ${stop.name} (${stop.detail}) — Click, drag, or scroll`;
      dial.style.setProperty('--sg-effort-fill', `${level * 20}%`);
      dial.style.setProperty('--sg-effort-angle', `${(level - 3) * 30}deg`);
      name.textContent = stop.name;
      if (onChange) return onChange(level, stop.name);
      try {
        localStorage.setItem(storageKey, String(level));
      } catch {
        /* Private browsing can reject storage. The dial still works for this visit. */
      }
    };
    let level = readStored();
    apply(level);
    if (!onChange)
      window.SupergenceEffort = {
        level: () => Number(dial.getAttribute('aria-valuenow')) || 3,
      };
    const step = (delta) => {
      level = Math.min(5, Math.max(1, level + delta));
      apply(level);
    };
    dial.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        step(1);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        step(-1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        level = 1;
        apply(level);
      } else if (event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        level = 5;
        apply(level);
      }
    });
    dial.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        step(event.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    let drag = null;
    dial.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      dial.setPointerCapture(event.pointerId);
      drag = { y: event.clientY, level, moved: false };
    });
    dial.addEventListener('pointermove', (event) => {
      if (!drag) return;
      if (Math.abs(drag.y - event.clientY) > 4) drag.moved = true;
      const next = Math.min(5, Math.max(1, drag.level + Math.trunc((drag.y - event.clientY) / 14)));
      if (next === level) return;
      level = next;
      apply(level);
    });
    const endDrag = (event) => {
      if (!drag) return;
      const wasClick = !drag.moved && event.type === 'pointerup';
      drag = null;
      if (wasClick) {
        level = level >= 5 ? 1 : level + 1;
        apply(level);
      }
    };
    dial.addEventListener('pointerup', endDrag);
    dial.addEventListener('pointercancel', endDrag);
    dial.addEventListener('click', (event) => {
      if (event.detail === 0) step(level === 5 ? -4 : 1);
    });
  };

  // The fragment carries only a random receipt. Text stays in this tab and
  // is consumed once, after the workspace has mounted its real textarea.
  const key = 'sg-setup-draft';
  window.openWithSetupDraft = (text, effort) => {
    if (effort) localStorage.setItem('sis_effort_level', String(effort));
    if (!text) return location.replace('/');
    const receipt = crypto.randomUUID();
    sessionStorage.setItem(key, JSON.stringify({ receipt, text, expires: Date.now() + 120000 }));
    location.replace('/#draft-' + receipt);
  };
  window.restoreSetupDraft = (input) => {
    if (!input || !location.hash.startsWith('#draft-')) return;
    const receipt = location.hash.slice(7);
    history.replaceState(history.state, '', location.pathname + location.search);
    try {
      const data = JSON.parse(sessionStorage.getItem(key));
      sessionStorage.removeItem(key);
      if (data?.receipt !== receipt || data.expires < Date.now() || typeof data.text !== 'string')
        return;
      input.value = data.text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      requestAnimationFrame(() => {
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
        if (
          !matchMedia('(prefers-reduced-motion: reduce)').matches &&
          document.body.dataset.sgMotion !== 'off'
        ) {
          input.closest('.sg-card-composer-capsule')?.animate(
            [
              { scale: '.985', filter: 'brightness(1.65)' },
              { scale: '1', filter: 'brightness(1)' },
            ],
            { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' },
          );
        }
      });
    } catch {
      /* Ignore unavailable or corrupt transient storage. */
    }
  };
})();
