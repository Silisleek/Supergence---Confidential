(() => {
  const { markup: icon } = window.SupergencePanelIcons;
  let overlay = null;
  let currentStep = 1;
  let pollTimer = null;
  let setupOpener = null;

  function createModal() {
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.className = 'sis-onboarding-overlay';
    overlay.id = 'sisOnboardingModal';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'sisOnboardingTitle');

    const activeTheme = localStorage.getItem('sis-ui-theme') || 'warm';


    overlay.innerHTML = `
      <div class="sis-onboarding-card">
        <header class="sis-ob-header">
          <h2 class="sis-ob-title" id="sisOnboardingTitle">Set up Supergence</h2>
          <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obClose" aria-label="Close setup">${icon('close')}</button>
        </header>

        <nav class="sis-ob-stepper" aria-label="Setup steps">
          <button type="button" class="sis-ob-step is-active" data-ob-step="1" id="obStep1">
            <span class="sis-ob-num">1</span>
            <span>Theme</span>
          </button>
          <button type="button" class="sis-ob-step" data-ob-step="2" id="obStep2">
            <span class="sis-ob-num">2</span>
            <span>Type</span>
          </button>
          <button type="button" class="sis-ob-step" data-ob-step="3" id="obStep3">
            <span class="sis-ob-num">3</span>
            <span>Model</span>
          </button>
          <button type="button" class="sis-ob-step" data-ob-step="4" id="obStep4">
            <span class="sis-ob-num">4</span><span>Tour</span>
          </button>
        </nav>

        <!-- Panel 1: Theme -->
        <section class="sis-ob-panel is-active" id="obPanel1" aria-labelledby="obThemeTitle">
          <h3 class="sis-ob-section-title" id="obThemeTitle" tabindex="-1">Choose a theme</h3>
          <div class="sis-ob-grid" role="radiogroup" aria-label="Choose theme">
            <button type="button" class="sis-ob-card ${activeTheme === 'obsidian' || activeTheme === 'neutral' ? 'is-selected' : ''}" data-theme-choice="obsidian">
              <div class="sis-ob-card-top">
                <span class="sis-ob-card-name">Obsidian</span>
              </div>
              <div class="sis-ob-swatches" data-palette-preview="obsidian" aria-hidden="true">
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
              </div>
              <p class="sis-ob-card-desc">Near-black surfaces.</p>
            </button>

            <button type="button" class="sis-ob-card ${activeTheme === 'warm' ? 'is-selected' : ''}" data-theme-choice="warm">
              <div class="sis-ob-card-top">
                <span class="sis-ob-card-name">Charcoal</span>
              </div>
              <div class="sis-ob-swatches" data-palette-preview="warm" aria-hidden="true">
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
              </div>
              <p class="sis-ob-card-desc">Neutral charcoal surfaces.</p>
            </button>

            <button type="button" class="sis-ob-card ${activeTheme === 'midnight' ? 'is-selected' : ''}" data-theme-choice="midnight">
              <div class="sis-ob-card-top">
                <span class="sis-ob-card-name">Midnight</span>
              </div>
              <div class="sis-ob-swatches" data-palette-preview="midnight" aria-hidden="true">
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
              </div>
              <p class="sis-ob-card-desc">Deep slate surfaces.</p>
            </button>

            <button type="button" class="sis-ob-card ${activeTheme === 'cyber' ? 'is-selected' : ''}" data-theme-choice="cyber">
              <div class="sis-ob-card-top">
                <span class="sis-ob-card-name">Graphite</span>
              </div>
              <div class="sis-ob-swatches" data-palette-preview="cyber" aria-hidden="true">
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
                <span class="sis-ob-swatch"></span>
              </div>
              <p class="sis-ob-card-desc">Cool charcoal surfaces.</p>
            </button>
          </div>

          <div class="sis-ob-actions">
            <div></div>
            <button type="button" class="sis-ob-btn sis-ob-btn-primary" id="obNext1">
              <span>Continue</span>
              ${icon('arrow')}
            </button>
          </div>
        </section>

        <!-- Panel 2: Font -->
        <section class="sis-ob-panel" id="obPanel2" aria-labelledby="obTypeTitle">
          <h3 class="sis-ob-section-title" id="obTypeTitle" tabindex="-1">Choose your typeface</h3>
          <div class="sis-ob-grid" role="radiogroup" aria-label="Choose font">
            ${['editorial','sans','mono','grotesk','inter'].map(value => `
              <button type="button" class="sis-ob-card" data-font-choice="${value}" data-font="${value}">
                <span class="sis-ob-card-name">${value[0].toUpperCase()+value.slice(1)}</span>
                <span class="type-preview">What shall we work on?</span>
              </button>`).join('')}
          </div>

          <div class="sis-ob-actions">
            <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obBack2">
              ${icon('back')}
              <span>Back</span>
            </button>
            <button type="button" class="sis-ob-btn sis-ob-btn-primary" id="obNext2">
              <span>Continue</span>
              ${icon('arrow')}
            </button>
          </div>
        </section>

        <!-- Panel 3: AI Model & Gateway -->
        <section class="sis-ob-panel" id="obPanel3" aria-labelledby="obModelTitle">
          <h3 class="sis-ob-section-title" id="obModelTitle" tabindex="-1">Connect a model</h3>
          <p class="sis-ob-sleek-desc">Use a local model or enter the endpoint and model ID from your provider.</p>
          <form id="obProviderForm" class="sis-ob-provider">
            <label>API endpoint<input id="obProviderURL" type="url" required placeholder="https://openrouter.ai/api/v1" autocomplete="off"></label>
            <label>Model ID<input id="obProviderModel" required placeholder="openai/gpt-4o-mini" autocomplete="off"></label>
            <label>API key<input id="obProviderKey" type="password" placeholder="Optional for local models Ollama" autocomplete="new-password"></label>
            <p>Keys are encrypted on this computer. Local endpoints (Ollama) require no key.</p>
            <button class="sis-ob-btn sis-ob-btn-primary" id="obProviderTest" type="submit">Save &amp; Test Connection</button>
          </form>
          <p id="obProviderStatus" role="status" aria-live="polite">Checking active model status…</p>
          <div class="sis-ob-actions">
            <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obBack3">
              ${icon('back')}
              <span>Back</span>
            </button>
            <button type="button" class="sis-ob-btn sis-ob-btn-primary" id="obNext3">
              <span>Continue</span>
              ${icon('arrow')}
            </button>
          </div>
        </section>

        <!-- Panel 4: System Ready -->
        <section class="sis-ob-panel" id="obPanel4" aria-labelledby="obTourTitle">
          <div class="sis-ob-sleek-box">
            <div class="sis-ob-sleek-icon">
              ${icon('layers', 24)}
            </div>
            <h3 class="sis-ob-sleek-title sis-ob-section-title" id="obTourTitle" tabindex="-1">Start a conversation</h3>
            <p class="sis-ob-sleek-desc" id="obTourDescription">Write a request in the message box. Use New in the sidebar to start a separate conversation.</p>
            <p id="obTourProgress" aria-live="polite">Tour 1 of 4</p>
            <div class="sis-ob-actions">
              <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obTourBack" disabled>Previous</button>
              <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obTourNext">Next tip</button>
            </div>
          </div>

          <div class="sis-ob-actions">
            <button type="button" class="sis-ob-btn sis-ob-btn-secondary" id="obBack4">Back</button>
            <button type="button" class="sis-ob-btn sis-ob-btn-primary" id="obBtnFinish">Open workspace</button>
          </div>
        </section>
      </div>
    `;

    document.body.appendChild(overlay);

    // Event binding
    const steps = [1, 2, 3, 4].map((i) => document.getElementById(`obStep${i}`));
    const panels = [1, 2, 3, 4].map((i) => document.getElementById(`obPanel${i}`));

    function setStep(s) {
      currentStep = s;
      steps.forEach((btn, idx) => {
        btn.classList.toggle('is-active', idx + 1 === s);
        btn.classList.toggle('is-done', idx + 1 < s);
        btn.setAttribute('aria-current', idx + 1 === s ? 'step' : 'false');
      });
      panels.forEach((p, idx) => {
        p.classList.toggle('is-active', idx + 1 === s);
      });
      overlay.querySelector('.sis-onboarding-card').scrollTop = 0;
      if (!overlay.hidden) panels[s - 1].querySelector('h3')?.focus({ preventScroll: true });
    }

    steps.forEach((btn, idx) => btn.addEventListener('click', () => setStep(idx + 1)));
    document.getElementById('obNext1').addEventListener('click', () => setStep(2));
    document.getElementById('obBack2').addEventListener('click', () => setStep(1));
    document.getElementById('obNext2').addEventListener('click', () => setStep(3));
    document.getElementById('obBack3').addEventListener('click', () => setStep(2));
    document.getElementById('obNext3').addEventListener('click', () => setStep(4));
    document.getElementById('obBack4').addEventListener('click', () => setStep(3));

    const providerStatus = document.getElementById('obProviderStatus');
    const providerURL = document.getElementById('obProviderURL');
    const providerModel = document.getElementById('obProviderModel');
    const providerKey = document.getElementById('obProviderKey');
    const providerTest = document.getElementById('obProviderTest');
    providerURL.addEventListener('input', () => { providerKey.value = ''; });
    let providerConfig = null;
    function showProvider(data) {
      providerConfig = data;
      if (data.configured && !providerKey.value && !providerURL.value && !providerModel.value) {
        providerURL.value = data.baseURL || '';
        providerModel.value = data.model || '';
      }
      providerStatus.textContent = data.ready
        ? `Ready: ${data.model} connected and operational.`
        : 'Enter your model details or continue and set them up later.';
    }
    fetch('/api/provider/status')
      .then(async (r) => {
        if (!r.ok) throw new Error('Provider status unavailable');
        showProvider(await r.json());
      })
      .catch((error) => {
        if (providerStatus) providerStatus.textContent = error.message;
      });
    document.getElementById('obProviderForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      providerTest.disabled = true;
      providerStatus.textContent = 'Saving and checking generation and native tool calling…';
      try {
        const unchanged =
          providerConfig?.configured &&
          !providerKey.value &&
          providerURL.value.trim() === providerConfig.baseURL &&
          providerModel.value.trim() === providerConfig.model;
        const requests = unchanged
          ? []
          : [
              [
                '/api/provider/configure',
                {
                  baseURL: providerURL.value.trim(),
                  model: providerModel.value.trim(),
                  apiKey: providerKey.value,
                },
              ],
            ];
        requests.push(['/api/provider/check', {}]);
        for (const [url, body] of requests) {
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Model setup failed.');
          if (url.endsWith('/check')) showProvider(data);
        }
      } catch (error) {
        providerStatus.textContent = error.message;
      } finally {
        providerKey.value = '';
        providerTest.disabled = false;
      }
    });

    function syncChoices() {
      for (const key of ['theme', 'font']) {
        const allowed = key === 'theme' ? ['warm','obsidian','midnight','cyber'] : ['editorial','sans','mono','grotesk','inter'];
        const selected = [document.body.dataset[key], localStorage.getItem('sis-ui-' + key)].find(v=>allowed.includes(v)) || allowed[0];
        const cards = overlay.querySelectorAll('[data-' + key + '-choice]');
        cards.forEach(card => {
          const checked = card.dataset[key+'Choice'] === selected;
          card.classList.toggle('is-selected', checked);
          card.setAttribute('role','radio');
          card.setAttribute('aria-checked', String(checked));
          card.tabIndex = checked ? 0 : -1;
        });
      }
    }
    overlay.syncChoices = syncChoices;
    for (const key of ['theme','font']) {
      const cards = [...overlay.querySelectorAll('[data-' + key + '-choice]')];
      cards.forEach((card,index) => {
        card.addEventListener('click', () => {
          const value = card.dataset[key+'Choice'];
          document.body.dataset[key] = value;
          localStorage.setItem('sis-ui-' + key, value);
          const preference = document.getElementById('shellThemePreference');
          if (key === 'theme' && preference) preference.value = value;
          syncChoices();
        });
        card.addEventListener('keydown', event => {
          const delta = {ArrowUp:-1, ArrowLeft:-1, ArrowDown:1, ArrowRight:1}[event.key];
          if (!delta) return;
          event.preventDefault();
          const next = cards[(index + delta + cards.length) % cards.length];
          next.click();
          next.focus();
        });
      });
    }

    // Connect Sleek in Browser (Optional)
    const btnConnect = document.getElementById('obBtnConnectBrowser');
    const connectText = document.getElementById('obConnectText');
    const statusMsg = document.getElementById('obStatusMsg');
    const statusText = document.getElementById('obStatusText');

    if (btnConnect) {
      btnConnect.addEventListener('click', async () => {
        btnConnect.disabled = true;
        if (connectText) connectText.textContent = 'Opening browser...';
        if (statusMsg) {
          statusMsg.className = 'sis-ob-status-msg is-loading';
          statusMsg.style.display = 'flex';
        }
        if (statusText) statusText.textContent = 'Contacting Sleek authentication gateway...';

        try {
          const res = await fetch('/api/silisleek/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ origin: window.location.origin }),
          });
          const data = await res.json();
          if (!res.ok || !data.url || !data.state) {
            throw new Error(data.message || 'Could not start sign-in.');
          }

          window.open(data.url, '_blank');
          if (statusText)
            statusText.textContent = 'Browser window opened. Authorize Supergence to proceed...';
          if (connectText) connectText.textContent = 'Waiting for browser authorization...';

          if (pollTimer) clearInterval(pollTimer);
          pollTimer = setInterval(async () => {
            try {
              const pollRes = await fetch('/api/silisleek/auth', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ state: data.state }),
              });
              const pollData = await pollRes.json();
              if (pollData.status === 'complete') {
                clearInterval(pollTimer);
                try {
                  localStorage.removeItem('sis_session_token');
                  localStorage.removeItem('sleek_token');
                } catch (_) {}
                if (pollData.user?.sleekId) {
                  localStorage.setItem('sis_sleek_id', pollData.user.sleekId);
                }
                if (statusMsg) statusMsg.className = 'sis-ob-status-msg is-success';
                if (!pollData.user?.sleekId)
                  throw new Error(
                    'Identity was not confirmed. Reconnect with Sleek.',
                  );
                if (statusText)
                  statusText.textContent = pollData.user.freePeriod
                    ? `Connected as ${pollData.user.sleekId}. Free through 29 December 2026.`
                    : `Connected as ${pollData.user.sleekId}.`;
                if (connectText) connectText.textContent = 'Sleek account connected';
                btnConnect.disabled = true;
              } else if (!pollRes.ok || ['failed', 'expired'].includes(pollData.status)) {
                throw new Error(pollData.message || 'Sign-in expired. Start again.');
              }
            } catch (error) {
              clearInterval(pollTimer);
              btnConnect.disabled = false;
              if (connectText) connectText.textContent = 'Retry Browser Connect';
              if (statusMsg) statusMsg.className = 'sis-ob-status-msg is-error';
              if (statusText) statusText.textContent = error.message;
            }
          }, 1500);
        } catch (err) {
          if (statusMsg) statusMsg.className = 'sis-ob-status-msg is-error';
          if (statusText)
            statusText.textContent = err.message || 'Failed to open browser authentication.';
          btnConnect.disabled = false;
          if (connectText) connectText.textContent = 'Retry Browser Connect';
        }
      });
    }

    // Precheck Sleek session
    fetch('/api/silisleek/session', { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated && d.user?.sleekId) {
          if (!statusMsg || !statusText || !connectText) return;
          statusMsg.className = 'sis-ob-status-msg is-success';
          statusMsg.style.display = 'flex';
          statusText.textContent = d.user.freePeriod
            ? `Connected as ${d.user.sleekId}. Free through 29 December 2026.`
            : `Connected as ${d.user.sleekId}.`;
          connectText.textContent = `Connected as ${d.user.sleekId}`;
        }
      })
      .catch(() => {});

    const tour = [
      [
        'Start a conversation',
        'Write a request in the message box. Use New in the sidebar to start a separate conversation.',
      ],
      [
        'Choose a model',
        'Use the model selector near the message box to switch configured providers. Return to AI Model in setup to configure and test a connection.',
      ],
      [
        'Add context and files',
        'Use the plus button beside the message box to add files, notes, workspace content, or specialists to your request.',
      ],
      [
        'Find settings and help',
        'Open Settings in the conversation sidebar to change your preferences. Choose Setup and tour there to revisit these steps.',
      ],
    ];
    let tourIndex = 0;
    function renderTour() {
      document.getElementById('obTourTitle').textContent = tour[tourIndex][0];
      document.getElementById('obTourDescription').textContent = tour[tourIndex][1];
      document.getElementById('obTourProgress').textContent =
        `Tour ${tourIndex + 1} of ${tour.length}`;
      document.getElementById('obTourBack').disabled = tourIndex === 0;
      document.getElementById('obTourNext').disabled = tourIndex === tour.length - 1;
    }
    document.getElementById('obTourBack').addEventListener('click', () => {
      tourIndex--;
      renderTour();
    });
    document.getElementById('obTourNext').addEventListener('click', () => {
      tourIndex++;
      renderTour();
    });

    function closeSetup() {
      localStorage.setItem('sis_setup_completed', 'true');
      localStorage.setItem('sis_model_setup_seen', 'true');
      providerKey.value = '';
      overlay.classList.remove('is-open');
      overlay.hidden = true;
      if (setupOpener?.isConnected) setupOpener.focus();
    }
    document.getElementById('obClose').addEventListener('click', closeSetup);
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSetup();
      } else if (event.key === 'Tab') {
        const controls = [...overlay.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
          .filter((control) => control.getClientRects().length);
        const edge = event.shiftKey ? controls[0] : controls.at(-1);
        if (document.activeElement === edge) {
          event.preventDefault();
          (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
        }
      }
    });

    // Finish
    document.getElementById('obBtnFinish').addEventListener('click', () => {
      closeSetup();
      window.dispatchEvent(new Event('sis-setup-finished'));
    });

    return overlay;
  }

  window.openSupergenceSetup = (step) => {
    const m = createModal();
    setupOpener = document.activeElement;
    m.syncChoices();
    m.hidden = false;
    m.classList.add('is-open');
    if (step) m.querySelector(`#obStep${step}`)?.click();
    else m.querySelector('.sis-ob-panel.is-active h3')?.focus({ preventScroll: true });
  };

  // Setup tour is available on-demand via the sidebar or settings, never force-blocking on startup
  window.addEventListener('DOMContentLoaded', () => {
    createModal();
    document.getElementById('sidebarSetupTour')?.addEventListener('click', () => {
      window.openSupergenceSetup(4);
    });
    localStorage.setItem('sis_setup_completed', 'true');
    localStorage.setItem('sis_model_setup_seen', 'true');
  });
})();
