// Isolate workspace styles, media queries and glass rendering from the setup sheet.
// Use setup handlers until the user has an authenticated workspace.
(() => {
  const frame = document.querySelector('.composer-preview iframe');
  const host = frame.parentElement;
  const sheets = [
    'sleek-fonts',
    'workspace',
    'supergence-tokens',
    'supergence-motion',
    'workspace-shell',
    'workspace-liquid-glass',
    'supergence-modern',
    'supergence-glass',
    'workspace-controls',
    'supergence-setup',
    'panel-controls',
    'workspace-workbench',
  ];
  const hint = document.getElementById('draftHint');
  const picker = document.getElementById('draftModels');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let model = '',
    draft = '',
    effort,
    input,
    pill,
    feedbackTimer;
  const animate = (node, frames, duration = 320) => {
    if (!motion.matches) node.animate(frames, { duration, easing: 'cubic-bezier(.16,1,.3,1)' });
  };
  function feedback(message) {
    clearTimeout(feedbackTimer);
    hint.textContent = message;
    feedbackTimer = setTimeout(() => {
      hint.textContent = 'Your draft opens in the workspace, ready to send.';
    }, 2300);
  }
  function pulse() {
    if (motion.matches) return;
    const panel = host.closest('aside');
    for (const effect of panel.getAnimations()) {
      if (effect.id === 'setup-current') effect.cancel();
    }
    panel.animate([{ '--rail-position': '-40%' }, { '--rail-position': '140%' }], {
      id: 'setup-current',
      duration: 920,
      easing: 'cubic-bezier(.25,.55,.42,1)',
    });
    const light = document.getElementById('draftLight');
    light.getAnimations().forEach((a) => a.cancel());
    animate(
      light,
      [
        { opacity: 0, backgroundPosition: '130% 50%' },
        { opacity: 1, offset: 0.32 },
        { opacity: 0, backgroundPosition: '-30% 50%' },
      ],
      680,
    );
  }
  function sync() {
    if (!input) return;
    const doc = input.ownerDocument;
    doc.body.dataset.theme = document.body.dataset.theme;
    doc.body.dataset.font = document.body.dataset.font;
    doc.body.style.setProperty('--preview-width', host.clientWidth + 'px');
    const label = pill.querySelector('.sg-model-name-text');
    label.textContent = model || 'Select model';
    pill.title = model || 'Choose a model';
    resize();
  }
  function resize() {
    if (!input || !host.clientWidth) return;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 106) + 'px';
    const height = Math.ceil(
      input.closest('.sg-card-composer-capsule').getBoundingClientRect().height,
    );
    host.style.height = height + 'px';
    frame.style.height = height + 104 + 'px';
  }
  window.updateComposerPreview = (value) => {
    if (value === model) return;
    model = value;
    sync();
  };
  window.enterDraftWorkspace = () => window.openWithSetupDraft(draft, effort);
  window.configureDraftModels = (presets, navigate) => {
    for (const [id, preset] of Object.entries(presets)) {
      const option = document.createElement('button');
      option.type = 'button';
      option.dataset.choice = id;
      const title = document.createElement('span');
      title.textContent = preset.model || 'Custom model';
      const detail = document.createElement('span');
      detail.textContent = preset.name;
      option.append(title, detail);
      option.addEventListener('click', () => {
        picker.close();
        document.querySelector('[data-setup-preset="' + id + '"]').click();
        if (id === 'custom') {
          navigate(3);
          document.getElementById('setupBaseUrl').focus();
        } else {
          pill.focus();
          feedback(
            id === 'ollama'
              ? 'Local model selected. Start Ollama before chatting.'
              : 'Add your API key in the Model step.',
          );
          pulse();
          animate(pill, [
            { scale: '.94', filter: 'brightness(2)' },
            { scale: '1', filter: 'brightness(1)' },
          ]);
        }
      });
      picker.append(option);
    }
    picker.addEventListener('click', (e) => {
      if (e.target === picker) picker.close();
    });
    picker.addEventListener('close', () => pill.setAttribute('aria-expanded', 'false'));
    host.addEventListener('advance', () => {
      const current = Number(document.body.dataset.step);
      if (current < 4) navigate(current + 1);
      else
        [...document.querySelectorAll('#stepPanel4 .stack :is(button,a)')]
          .find((el) => el.getClientRects().length)
          ?.focus();
      feedback(
        draft ? 'Draft kept. Finish setup to open it.' : 'Complete setup to start chatting.',
      );
      pulse();
    });
  };
  function openPicker() {
    const active = document.querySelector('[data-setup-preset].is-active')?.dataset.setupPreset;
    for (const option of picker.querySelectorAll('[data-choice]')) {
      option.setAttribute('aria-pressed', String(option.dataset.choice === active));
    }
    pill.setAttribute('aria-expanded', 'true');
    picker.showModal();
    const box = host.getBoundingClientRect();
    const x = Math.max(
      12,
      Math.min(innerWidth - picker.offsetWidth - 12, box.right - picker.offsetWidth),
    );
    const above = box.bottom - picker.offsetHeight - 50;
    const y =
      above > 12
        ? above
        : Math.max(12, Math.min(innerHeight - picker.offsetHeight - 12, box.bottom + 8));
    picker.style.left = x + 'px';
    picker.style.top = y + 'px';
    picker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    animate(picker, [
      { opacity: 0, scale: '.96', filter: 'blur(4px)' },
      { opacity: 1, scale: '1', filter: 'blur(0)' },
    ]);
  }
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    input = doc.querySelector('#sgCardInput');
    if (!input) return;
    input.maxLength = 200000;
    window.bindComposerCurrent(input);
    input.value = draft;
    pill = doc.querySelector('#sgComposerModelPill');
    pill.removeAttribute('popovertarget');
    pill.removeAttribute('aria-controls');
    pill.setAttribute('aria-haspopup', 'dialog');
    pill.addEventListener('click', openPicker);
    const submit = doc.querySelector('#sgCardSubmitBtn');
    submit.title = 'Keep draft and continue setup';
    submit.setAttribute('aria-label', submit.title);
    const advance = () => host.dispatchEvent(new Event('advance'));
    submit.addEventListener('click', advance);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.repeat) {
        e.preventDefault();
        advance();
      }
    });
    input.addEventListener('input', () => {
      draft = input.value;
      resize();
      submit.title = draft ? 'Keep draft and continue setup' : 'Continue setup';
      submit.setAttribute('aria-label', submit.title);
    });
    input.addEventListener('focus', () => {
      host.classList.add('is-writing');
      pulse();
    });
    input.addEventListener('blur', () => host.classList.remove('is-writing'));
    for (const el of doc.querySelectorAll('#sgComposerContextButton,#sgComposerDictate')) {
      el.disabled = true;
      el.title = 'Available in the workspace';
    }
    const dial = doc.querySelector('#sgEffortDial');
    window.bindEffortDial(doc, (level, name) => {
      const changed = effort && effort !== level;
      effort = level;
      if (!changed) return;
      feedback(name + ' effort · ' + level + ' of 5');
      pulse();
      animate(dial, [
        { scale: '1.14', filter: 'brightness(1.8)' },
        { scale: '1', filter: 'brightness(1)' },
      ]);
    });
    sync();
    doc.fonts.ready.then(resize);
    // Typing and the picker must work even if the WebGL layer is slow or unavailable.
    const glass = doc.createElement('script');
    glass.type = 'module';
    glass.src = '/scripts/liquid-glass/mount.js';
    doc.head.appendChild(glass);
    pulse();
  });
  new ResizeObserver(sync).observe(host);
  new MutationObserver(() => {
    sync();
    pulse();
  }).observe(document.body, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-font', 'data-step'],
  });
  frame.srcdoc = `<!doctype html><html lang="en" id="preview"><head>
    ${sheets.map((name) => `<link rel="stylesheet" href="/styles/${name}.css">`).join('')}
    <style>
      html#preview, html body.sis-workspace-ui.hud-liquid-glass-pure[data-theme] { background:transparent !important; overflow:hidden !important; margin:0 }
      html::before,html::after,body::before,body::after{display:none !important}
      body #sgActiveConversationCard.sg-conversation-container {
        position:absolute !important; inset:52px auto auto 50% !important;
        transform:translateX(-50%) !important;
        width:var(--preview-width) !important; min-width:0 !important;
        height:auto !important; min-height:0 !important;
        display:block !important; padding:0 !important; margin:0 !important;
        background:transparent !important; overflow:visible !important; border:0 !important; box-shadow:none !important;
      }
      body #sgActiveConversationCard .sg-card-composer-wrap {
        width:100% !important; margin:0 !important; padding:0 !important; inset:auto !important; position:relative !important;
      }
      #sgEffortDial {touch-action:none}
      #sgCardInput {overflow-y:auto;max-height:106px}
      #sgActiveConversationCard :is(#sgComposerContextButton,#sgComposerDictate):disabled {opacity:.45;cursor:default}
      @media(prefers-reduced-motion:no-preference) {
        #sgEffortDial .sg-effort-needle {transition: transform .3s cubic-bezier(.16,1,.3,1)}
        #sgEffortDial .sg-effort-liquid {transition: height .28s ease-out}
      }
    </style>

    </head><body class="sis-workspace-ui hud-liquid-glass-pure">
    <div class="supergence-workspace active" style="display:contents !important"><div id="sgActiveConversationCard" class="sg-conversation-container">
      ${window.renderWorkspaceComposer()}
    </div></div></body></html>`;
})();
