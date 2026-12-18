// SIS 1.0 — Futuristic Borderless Model & Multi-Provider Switcher
(() => {
  const { markup: icon } = window.SupergencePanelIcons;
  let modalOverlay = null;
  let activeProfile = null;
  let profilesList = [];
  let isTesting = false;
  let profileMutation = false;
  let editingProfileId = null;
  let profileRequest = 0;
  let previousFocus = null;

  const PRESETS = {
    openrouter: {
      name: 'OpenRouter Primary',
      baseURL: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4o-mini',
    },
    openai: {
      name: 'OpenAI Direct',
      baseURL: 'https://api.openai.com/v1',
      model: 'gpt-4o',
    },
    ollama: {
      name: 'Ollama (Local Offline)',
      baseURL: 'http://127.0.0.1:11434/v1',
      model: 'llama3.2',
    },
    custom: {
      name: 'Custom Inference',
      baseURL: '',
      model: '',
    },
  };

  function createModal() {
    if (modalOverlay) return modalOverlay;

    modalOverlay = document.createElement('div');
    modalOverlay.className = 'sis-model-modal-overlay';
    modalOverlay.id = 'sisModelSwitcherModalOverlay';
    modalOverlay.setAttribute('role', 'dialog');
    modalOverlay.setAttribute('aria-labelledby', 'sisModelSwitcherTitle');
    modalOverlay.setAttribute('aria-modal', 'true');
    modalOverlay.inert = true;

    modalOverlay.innerHTML = `
      <div class="sis-model-modal">
        <header class="sis-modal-header">
          <div>
            <h2 class="sis-modal-title" id="sisModelSwitcherTitle">Models &amp; providers</h2>
            <p class="sis-modal-desc">Switch the model Supergence uses or connect a provider.</p>
          </div>
          <button type="button" class="sis-modal-close" id="sisCloseModelModal" aria-label="Close model switcher">
            ${icon('close', 18)}
          </button>
        </header>

        <!-- Active Model Highlight -->
        <div class="sis-active-core-card" id="sisActiveCoreCard">
          <div class="sis-active-core-left">
            <span class="sis-current-label">Current provider</span>
            <div class="sis-active-core-meta">
              <span class="sis-active-provider-title" id="sisActiveCoreTitle">Loading...</span>
            </div>
            <div class="sis-active-model-name" id="sisActiveCoreModel">Loading...</div>
            <div class="sis-active-url" id="sisActiveCoreUrl">-</div>
          </div>
          <button type="button" class="sis-btn-ping" id="sisPingActiveBtn" title="Test endpoint latency">
            ${icon('activity', 16)}
            <span id="sisPingLabel">Test connection</span>
          </button>
        </div>

        <!-- Add New Provider Drawer -->
        <div class="sis-add-provider-card">
          <button type="button" class="sis-drawer-toggle" id="sisToggleAddDrawer" aria-expanded="false" aria-controls="sisAddProviderForm">
            <span id="sisProviderFormTitle">Add provider</span>
            ${icon('down', 16)}
          </button>

          <form class="sis-drawer-content" id="sisAddProviderForm" hidden>
            <!-- Presets -->
            <div class="sis-quick-presets">
              <button type="button" class="sis-quick-preset-btn is-selected" data-preset="openrouter">OpenRouter</button>
              <button type="button" class="sis-quick-preset-btn" data-preset="openai">OpenAI</button>
              <button type="button" class="sis-quick-preset-btn" data-preset="ollama">Ollama</button>
              <button type="button" class="sis-quick-preset-btn" data-preset="custom">Custom Inference</button>
            </div>

            <div class="sis-form-row">
              <div class="sis-field">
                <label for="sisNewName">Profile Label <span style="opacity:0.6;font-weight:400;">(Optional)</span></label>
                <input type="text" id="sisNewName" placeholder="Auto-filled from URL">
              </div>
              <div class="sis-field">
                <label for="sisNewModel">Default Model ID</label>
                <input type="text" id="sisNewModel" placeholder="e.g. openai/gpt-4o-mini" required>
              </div>
            </div>

            <div class="sis-field">
              <label for="sisNewBaseUrl">Provider Base URL</label>
              <input type="url" id="sisNewBaseUrl" placeholder="https://openrouter.ai/api/v1" required>
            </div>

            <div class="sis-field">
              <label for="sisNewApiKey">API Key</label>
              <input type="password" id="sisNewApiKey" placeholder="Enter API key (optional for local)" autocomplete="new-password">
            </div>

            <div class="sis-form-actions">
              <button type="button" class="sis-btn-secondary" id="sisTestNewBtn">Test Connection</button>
              <button type="submit" class="sis-btn-primary" id="sisSaveNewBtn">Save &amp; Switch</button>
            </div>

            <div class="sis-status-toast" id="sisDrawerStatus" role="status"></div>
          </form>
        </div>

        <!-- Saved Profiles List -->
        <div class="sis-section-header">
          <h3 class="sis-section-title">Provider profiles</h3>
          <span id="sisProfileCount" aria-live="polite"></span>
        </div>

        <div class="sis-profiles-grid" id="sisProfilesGrid">
          <div style="padding:16px; text-align:center; color:rgba(255,255,255,0.4);">Loading profiles...</div>
        </div>
        <div class="sis-status-toast" id="sisSwitchStatus" role="status" hidden></div>
      </div>
    `;

    document.body.appendChild(modalOverlay);

    // Event listeners for close
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeModal();
    });
    modalOverlay.querySelector('#sisCloseModelModal')?.addEventListener('click', closeModal);

    // Drawer toggle
    const toggleBtn = modalOverlay.querySelector('#sisToggleAddDrawer');
    const drawerContent = modalOverlay.querySelector('#sisAddProviderForm');
    toggleBtn?.addEventListener('click', () => {
      if (drawerContent.hidden) prepareProviderForm();
      drawerContent.hidden = !drawerContent.hidden;
      toggleBtn.setAttribute('aria-expanded', String(!drawerContent.hidden));
    });

    // Preset clicks
    modalOverlay.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modalOverlay
          .querySelectorAll('[data-preset]')
          .forEach((b) => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        const presetKey = btn.dataset.preset;
        const config = PRESETS[presetKey];
        if (config) {
          modalOverlay.querySelector('#sisNewName').value = config.name;
          modalOverlay.querySelector('#sisNewBaseUrl').value = config.baseURL;
          modalOverlay.querySelector('#sisNewModel').value = config.model;
        }
      });
    });

    // Ping active core
    modalOverlay.querySelector('#sisPingActiveBtn')?.addEventListener('click', pingActiveCore);

    // Test new provider
    modalOverlay.querySelector('#sisTestNewBtn')?.addEventListener('click', testNewProvider);

    // Form submit
    drawerContent?.addEventListener('submit', (e) => {
      e.preventDefault();
      saveNewProvider();
    });

    return modalOverlay;
  }

  async function loadProfiles() {
    const request = ++profileRequest;
    const grid = modalOverlay?.querySelector('#sisProfilesGrid');
    const finish = window.showWorkspaceSkeleton(grid, 'Loading model profiles');
    try {
      const res = await fetch('/api/provider/profiles', { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error('Could not load provider profiles.');
      const data = await res.json();
      if (request !== profileRequest) return false;
      const previous = activeProfile;
      activeProfile = data.active || null;
      profilesList = data.profiles || [];

      updateTriggerPill();
      finish();
      renderProfiles();
      if (previous?.id !== activeProfile?.id || previous?.model !== activeProfile?.model) {
        window.dispatchEvent(new CustomEvent('sis-model-changed', { detail: { active: activeProfile } }));
      }
      return true;
    } catch (err) {
      if (request !== profileRequest) return;
      finish();
      if (grid && !profilesList.length) {
        grid.textContent = 'Could not load profiles. Reopen this window to try again.';
        modalOverlay.querySelector('#sisActiveCoreTitle').textContent =
          'Provider status unavailable';
        modalOverlay.querySelector('#sisActiveCoreModel').textContent = '';
        modalOverlay.querySelector('#sisPingActiveBtn').disabled = true;
      }
      console.warn('[SisModelSwitcher] Profile load error:', err.message);
      return false;
    } finally {
      finish();
    }
  }

  function updateTriggerPill() {
    const activeModelNameEl = document.getElementById('sisActiveModelName');
    const activeProviderNameEl = document.getElementById('sisActiveProviderName');
    const pulseDot = document.querySelector('.sis-model-pulse-dot');

    if (activeProfile) {
      if (activeModelNameEl) activeModelNameEl.textContent = activeProfile.model || 'Setup required';
      if (activeProviderNameEl)
        activeProviderNameEl.textContent = activeProfile.name || 'AI Engine';
      if (pulseDot) pulseDot.classList.toggle('is-offline', !activeProfile.baseURL);
    }
  }

  function renderProfiles() {
    if (!modalOverlay) return;

    // Active Card
    const titleEl = modalOverlay.querySelector('#sisActiveCoreTitle');
    const modelEl = modalOverlay.querySelector('#sisActiveCoreModel');
    const urlEl = modalOverlay.querySelector('#sisActiveCoreUrl');

    titleEl.textContent = activeProfile?.name || 'No active provider';
    modelEl.textContent = activeProfile?.model || 'Select or connect a provider below';
    urlEl.textContent = activeProfile?.baseURL || '';
    modalOverlay.querySelector('#sisPingActiveBtn').disabled = !activeProfile?.baseURL;

    // Profiles List
    const grid = modalOverlay.querySelector('#sisProfilesGrid');
    const countEl = modalOverlay.querySelector('#sisProfileCount');
    if (!grid) return;

    if (countEl) countEl.textContent = String(profilesList.length);

    grid.innerHTML = profilesList
      .map((p) => {
        const isActive = p.id === activeProfile?.id;
        const models = Array.isArray(p.models) && p.models.length ? p.models : [p.model].filter(Boolean);
        const modelOptions = models
          .map(
            (m) =>
              `<option value="${escapeHTML(m)}" ${m === p.model ? 'selected' : ''}>${escapeHTML(m)}</option>`,
          )
          .join('');

        return `
          <div class="sis-profile-tile ${isActive ? 'is-active-tile' : ''}" data-profile-id="${escapeHTML(p.id)}">
            <div class="sis-profile-info">
              <span class="sis-profile-title">${escapeHTML(p.name || p.model)}</span>
              <span class="sis-profile-sub sis-profile-endpoint">${escapeHTML(p.baseURL)}</span>
              ${
                models.length > 0
                  ? `<div class="sis-profile-model-row">
                       <select class="sis-profile-model-select" data-model-select="${escapeHTML(p.id)}" aria-label="Select model for ${escapeHTML(p.name || p.model)}">${modelOptions}</select>
                       ${
                         p.editable
                           ? `<button type="button" class="sis-btn-add-model" data-add-model-toggle="${escapeHTML(p.id)}" title="Add another model ID">${icon('plus', 14)}<span>Add model</span></button>`
                           : ''
                       }
                     </div>`
                  : ''
              }
              ${
                p.editable
                  ? `<div class="sis-add-model-inline" data-add-model-box="${escapeHTML(p.id)}" hidden>
                       <input type="text" class="sis-add-model-input" placeholder="Enter model ID (e.g. gpt-4o)" data-add-model-input="${escapeHTML(p.id)}" />
                       <button type="button" class="sis-btn-switch" data-add-model-save="${escapeHTML(p.id)}">Add</button>
                     </div>`
                  : ''
              }
              ${p.issue ? `<span class="sis-profile-sub">${escapeHTML(p.issue)}</span>` : ''}
            </div>
            <div class="sis-profile-actions">
              ${
                isActive
                  ? `<span class="sis-active-badge">
                       <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#34d399;"></span>
                       Active
                     </span>`
                  : p.issue && p.editable
                    ? `<button type="button" class="sis-btn-switch" data-edit-id="${escapeHTML(p.id)}">Set up</button>`
                    : `<button type="button" class="sis-btn-switch" data-switch-id="${escapeHTML(p.id)}">Switch</button>`
              }
              ${
                p.editable && (isActive || !p.issue)
                  ? `<button type="button" class="sis-btn-del" data-edit-id="${escapeHTML(p.id)}" aria-label="Edit ${escapeHTML(p.name || p.model)}" title="Edit profile">
                       ${icon('pencil', 16)}
                     </button>`
                  : ''
              }
              ${
                !isActive && p.editable
                  ? `<button type="button" class="sis-btn-del" data-delete-id="${escapeHTML(p.id)}" aria-label="Delete ${escapeHTML(p.name || p.model)}" title="Delete profile">
                       ${icon('trash', 16)}
                     </button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');
    if (!profilesList.length) grid.textContent = 'No saved provider profiles yet.';

    // Wire per-provider model selector
    grid.querySelectorAll('[data-model-select]').forEach((sel) => {
      sel.addEventListener('change', () => {
        switchProfile(sel.dataset.modelSelect, sel.value);
      });
    });

    // Wire "+ Model" inline add toggle & save
    grid.querySelectorAll('[data-add-model-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = grid.querySelector(`[data-add-model-box="${CSS.escape(btn.dataset.addModelToggle)}"]`);
        if (!box) return;
        box.hidden = !box.hidden;
        if (!box.hidden) box.querySelector('input')?.focus();
      });
    });
    grid.querySelectorAll('[data-add-model-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.addModelSave;
        const input = grid.querySelector(`[data-add-model-input="${CSS.escape(id)}"]`);
        if (input?.value.trim()) addModelToProfile(id, input.value.trim());
      });
    });
    grid.querySelectorAll('[data-add-model-input]').forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (input.value.trim()) addModelToProfile(input.dataset.addModelInput, input.value.trim());
        }
      });
    });

    // Wire switch buttons
    grid.querySelectorAll('[data-switch-id]').forEach((btn) => {
      btn.addEventListener('click', () => switchProfile(btn.dataset.switchId));
    });
    grid.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (profileMutation) return;
        const profile = profilesList.find((entry) => entry.id === btn.dataset.editId);
        if (!profile) return;
        prepareProviderForm(profile);
        modalOverlay.querySelector('#sisAddProviderForm').hidden = false;
        modalOverlay.querySelector('#sisToggleAddDrawer').setAttribute('aria-expanded', 'true');
        modalOverlay
          .querySelector(profile.issue && !profile.hasKey ? '#sisNewApiKey' : '#sisNewBaseUrl')
          .focus();
      });
    });

    // Wire delete buttons
    grid.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => deleteProfile(btn.dataset.deleteId));
    });
  }

  function prepareProviderForm(profile = null) {
    editingProfileId = profile?.id || null;
    modalOverlay.querySelector('#sisAddProviderForm').reset();
    modalOverlay.querySelector('#sisProviderFormTitle').textContent = profile
      ? `Edit ${profile.name || profile.model}`
      : 'Add provider';
    modalOverlay.querySelector('#sisNewName').value = profile?.name || '';
    modalOverlay.querySelector('#sisNewBaseUrl').value = profile?.baseURL || '';
    modalOverlay.querySelector('#sisNewModel').value = profile?.model || '';
    modalOverlay.querySelector('#sisNewApiKey').placeholder = profile?.hasKey
      ? 'Leave blank to keep the saved key'
      : 'Enter API key';
    modalOverlay.querySelector('#sisDrawerStatus').style.display = 'none';
    modalOverlay
      .querySelectorAll('[data-preset]')
      .forEach((btn) => btn.classList.remove('is-selected'));
  }

  function showSwitchStatus(message, type) {
    const notice = modalOverlay?.querySelector('#sisSwitchStatus');
    if (!notice) return;
    notice.hidden = !message;
    notice.className = `sis-status-toast is-${type}`;
    notice.textContent = message;
    notice.style.display = message ? 'flex' : 'none';
  }

  function applyActiveProfile(active) {
    activeProfile = active;
    updateTriggerPill();
    renderProfiles();
    window.dispatchEvent(new CustomEvent('sis-model-changed', { detail: { active } }));
  }

  async function switchProfile(id, model = null) {
    if (profileMutation) return { success: false, error: 'A model change is already in progress.' };
    profileMutation = true;
    showSwitchStatus(model ? `Switching model to ${model}…` : 'Switching provider…', 'loading');
    try {
      const res = await fetch('/api/provider/profiles/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(model ? { id, model } : { id }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to switch provider profile.');
      }

      ++profileRequest;
      if (Array.isArray(data.profiles)) profilesList = data.profiles;
      applyActiveProfile(data.active);
      showSwitchStatus(`Now using ${data.active.name} · ${data.active.model}`, 'success');
      return { success: true };
    } catch (err) {
      showSwitchStatus(err.message, 'error');
      return { success: false, error: err.message };
    } finally {
      profileMutation = false;
    }
  }

  function mountQuickPicker(trigger, picker) {
    const title = picker.querySelector('h2');
    const search = picker.querySelector('input[type="search"]');
    const list = picker.querySelector('.sg-quick-model-list');
    const empty = picker.querySelector('.sg-quick-model-empty');
    const status = picker.querySelector('.sg-quick-model-status');
    const manage = picker.querySelector('.sg-quick-model-manage');
    let switching = false;
    let opened = 0;

    function placePicker() {
      const triggerBounds = trigger.getBoundingClientRect();
      const width = Math.min(352, document.documentElement.clientWidth - 24);
      const right = Math.max(width + 12, Math.min(triggerBounds.right, innerWidth - 12));
      picker.style.width = `${width}px`;
      picker.style.left = `${right - width}px`;
      picker.style.bottom = `${innerHeight - triggerBounds.top + 8}px`;
      picker.style.maxHeight = `${Math.max(0, Math.min(480, triggerBounds.top - 20))}px`;
    }

    function renderChoices() {
      list.replaceChildren();
      const query = search.value.trim().toLowerCase();
      const providers = [...profilesList].sort(
        (a, b) => Number(b.id === activeProfile?.id) - Number(a.id === activeProfile?.id),
      );
      for (const profile of providers) {
        const models = Array.isArray(profile.models) ? profile.models : [];
        const current = profile.id === activeProfile?.id ? activeProfile?.model : profile.model;
        const choices = [...new Set([current, profile.model, ...models].filter(Boolean))].filter(
          (model) => `${model} ${profile.name || ''}`.toLowerCase().includes(query),
        );
        if (!choices.length) continue;
        const group = document.createElement('section');
        const provider = document.createElement('h3');
        provider.textContent = profile.name || 'Provider';
        group.append(provider);
        for (const model of choices) {
          const selected = profile.id === activeProfile?.id && model === activeProfile?.model;
          const choice = document.createElement('button');
          choice.type = 'button';
          choice.dataset.profileId = profile.id;
          choice.dataset.model = model;
          choice.setAttribute('aria-pressed', String(selected));
          const label = document.createElement('span');
          label.textContent = model;
          choice.append(label);
          if (selected) choice.insertAdjacentHTML('beforeend', icon('check', 16));
          group.append(choice);
        }
        list.append(group);
      }
      empty.hidden = !query || Boolean(list.children.length);
    }

    search.addEventListener('input', renderChoices);
    picker.addEventListener('beforetoggle', ({ newState }) => {
      if (newState === 'open') placePicker();
    });
    picker.addEventListener('toggle', async ({ newState }) => {
      const opening = newState === 'open';
      const request = ++opened;
      trigger.setAttribute('aria-expanded', String(opening));
      if (!opening) {
        window.removeEventListener('resize', placePicker);
        return;
      }
      window.addEventListener('resize', placePicker);
      search.value = '';
      renderChoices();
      (matchMedia('(pointer: fine)').matches ? search : title).focus();
      status.textContent = list.children.length ? '' : 'Loading models…';
      const loaded = await loadProfiles();
      if (request !== opened || switching || !picker.matches(':popover-open')) return;
      const focus = list.contains(document.activeElement) ? document.activeElement.dataset : null;
      renderChoices();
      if (focus) {
        const replacement = [...list.querySelectorAll('button[data-model]')].find(
          (choice) => choice.dataset.profileId === focus.profileId && choice.dataset.model === focus.model,
        );
        (replacement || title).focus({ preventScroll: true });
      }
      status.textContent = profilesList.length
        ? ''
        : loaded ? 'No models configured.' : 'Models are unavailable. Reopen the picker to try again.';
    });

    list.addEventListener('click', async (event) => {
      const choice = event.target.closest('button[data-model]');
      if (!choice || switching) return;
      if (choice.getAttribute('aria-pressed') !== 'true') {
        switching = true;
        list.setAttribute('aria-busy', 'true');
        status.textContent = 'Switching model…';
        const result = await switchProfile(choice.dataset.profileId, choice.dataset.model);
        switching = false;
        list.removeAttribute('aria-busy');
        if (!picker.matches(':popover-open')) return;
        if (!result.success) {
          status.textContent = result.error;
          return;
        }
      }
      picker.hidePopover();
      trigger.focus();
    });
    manage.addEventListener('click', () => {
      picker.hidePopover();
      trigger.focus();
      window.openStylesWindow?.('provider');
    });
  }

  async function addModelToProfile(id, model) {
    if (profileMutation) return;
    profileMutation = true;
    showSwitchStatus(`Adding ${model}…`, 'loading');
    try {
      const res = await fetch(`/api/provider/profiles/${encodeURIComponent(id)}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, activate: true }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add model.');
      }
      ++profileRequest;
      if (Array.isArray(data.profiles)) profilesList = data.profiles;
      applyActiveProfile(data.active);
      showSwitchStatus(`Added & switched to ${model}`, 'success');
    } catch (err) {
      showSwitchStatus(err.message, 'error');
    } finally {
      profileMutation = false;
    }
  }

  async function deleteProfile(id) {
    try {
      const res = await fetch(`/api/provider/profiles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete provider profile.');
      }
      await loadProfiles();
      if (typeof window.showToast === 'function') {
        window.showToast('Provider profile removed', 'success');
      }
    } catch (err) {
      if (typeof window.showToast === 'function') {
        window.showToast(err.message, 'error');
      } else {
        alert(err.message);
      }
    }
  }

  async function pingActiveCore() {
    const pingBtn = modalOverlay?.querySelector('#sisPingActiveBtn');
    const label = modalOverlay?.querySelector('#sisPingLabel');
    if (!pingBtn || !label) return;

    pingBtn.disabled = true;
    label.textContent = 'Pinging...';

    try {
      const start = Date.now();
      const res = await fetch('/api/config/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseURL: activeProfile?.baseURL,
          model: activeProfile?.model,
          ...(activeProfile?.id !== 'active' ? { profileId: activeProfile?.id } : {}),
        }),
      });
      const data = await res.json();
      const latency = Date.now() - start;

      if (data.success) {
        label.textContent = `Online (${latency}ms)`;
        pingBtn.style.color = '#34d399';
      } else {
        label.textContent = data.error?.slice(0, 20) || 'Error';
        pingBtn.style.color = '#f87171';
      }
    } catch (err) {
      label.textContent = 'Unreachable';
      pingBtn.style.color = '#f87171';
    } finally {
      setTimeout(() => {
        if (pingBtn) {
          pingBtn.disabled = false;
          label.textContent = 'Test connection';
          pingBtn.style.color = '';
        }
      }, 3000);
    }
  }

  async function testNewProvider() {
    if (!modalOverlay || isTesting) return;
    const toast = modalOverlay.querySelector('#sisDrawerStatus');
    const name = modalOverlay.querySelector('#sisNewName')?.value.trim();
    const baseURL = modalOverlay.querySelector('#sisNewBaseUrl')?.value.trim();
    const model = modalOverlay.querySelector('#sisNewModel')?.value.trim();
    const apiKey = modalOverlay.querySelector('#sisNewApiKey')?.value.trim();

    if (!baseURL || !model) {
      showDrawerStatus('Enter both an Endpoint Base URL and Model ID to test.', 'error');
      return;
    }

    isTesting = true;
    showDrawerStatus('Connecting and testing endpoint response...', 'loading');

    try {
      const start = Date.now();
      const res = await fetch('/api/config/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseURL, model, apiKey, profileId: editingProfileId || '' }),
      });
      const data = await res.json();
      const latency = Date.now() - start;

      if (data.success) {
        showDrawerStatus(`Connection verified (${latency}ms) · Model response OK`, 'success');
      } else {
        showDrawerStatus(
          `✗ Connection failed: ${data.error || 'Check endpoint or credentials.'}`,
          'error',
        );
      }
    } catch (err) {
      showDrawerStatus(`✗ Network error: ${err.message}`, 'error');
    } finally {
      isTesting = false;
    }
  }

  async function saveNewProvider() {
    if (!modalOverlay || profileMutation) return;
    const name = modalOverlay.querySelector('#sisNewName')?.value.trim();
    const baseURL = modalOverlay.querySelector('#sisNewBaseUrl')?.value.trim();
    const model = modalOverlay.querySelector('#sisNewModel')?.value.trim();
    const apiKey = modalOverlay.querySelector('#sisNewApiKey')?.value.trim();

    if (!baseURL || !model) {
      showDrawerStatus('Endpoint Base URL and Model ID are required.', 'error');
      return;
    }

    profileMutation = true;
    const saveButton = modalOverlay.querySelector('#sisSaveNewBtn');
    saveButton.disabled = true;
    showDrawerStatus('Saving profile and switching provider…', 'loading');

    try {
      const res = await fetch('/api/provider/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name || new URL(baseURL).hostname,
          ...(editingProfileId ? { id: editingProfileId } : {}),
          baseURL,
          model,
          apiKey,
          activate: true,
        }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save provider profile.');
      }

      ++profileRequest;
      profilesList = data.profiles;
      applyActiveProfile(data.active);
      prepareProviderForm();
      modalOverlay.querySelector('#sisAddProviderForm').hidden = true;
      modalOverlay.querySelector('#sisToggleAddDrawer').setAttribute('aria-expanded', 'false');
      const detectNote =
        data.detectedCount > 0
          ? ` · Auto-detected ${data.detectedCount} model${data.detectedCount === 1 ? '' : 's'}`
          : ' · No models auto-detected (use + Model to add)';
      showSwitchStatus(`Now using ${data.active.name} · ${data.active.model}${detectNote}`, 'success');
    } catch (err) {
      showDrawerStatus(err.message, 'error');
    } finally {
      profileMutation = false;
      saveButton.disabled = false;
    }
  }

  function showDrawerStatus(msg, type) {
    if (!modalOverlay) return;
    const toast = modalOverlay.querySelector('#sisDrawerStatus');
    if (!toast) return;
    toast.className = `sis-status-toast is-${type}`;
    toast.textContent = msg;
    toast.style.display = 'flex';
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openModal() {
    createModal();
    if (modalOverlay.classList.contains('is-embedded')) {
      document.body.append(modalOverlay);
      modalOverlay.classList.remove('is-embedded');
      modalOverlay.setAttribute('role', 'dialog');
      modalOverlay.setAttribute('aria-labelledby', 'sisModelSwitcherTitle');
      modalOverlay.setAttribute('aria-modal', 'true');
    }
    void loadProfiles();
    if (modalOverlay.classList.contains('is-open')) return;
    previousFocus = document.activeElement;
    modalOverlay.inert = false;
    modalOverlay.classList.add('is-open');
    modalOverlay.querySelector('#sisCloseModelModal').focus();
    document.getElementById('workspaceModelSwitcherBtn')?.setAttribute('aria-expanded', 'true');
  }

  function closeModal() {
    if (!modalOverlay?.classList.contains('is-open')) return;
    modalOverlay.classList.remove('is-open');
    modalOverlay.inert = true;
    previousFocus?.focus();
    previousFocus = null;
    document.getElementById('workspaceModelSwitcherBtn')?.setAttribute('aria-expanded', 'false');
  }

  function toggleModal() {
    if (modalOverlay && modalOverlay.classList.contains('is-open')) {
      closeModal();
    } else {
      openModal();
    }
  }

  function mountInSettings(container) {
    createModal();
    if (modalOverlay.classList.contains('is-open')) closeModal();
    container.append(modalOverlay);
    modalOverlay.inert = false;
    modalOverlay.classList.add('is-embedded');
    modalOverlay.setAttribute('role', 'region');
    modalOverlay.setAttribute('aria-labelledby', 'swHeading-provider');
    modalOverlay.removeAttribute('aria-modal');
    void loadProfiles();
  }

  // Keyboard shortcut: Esc to close
  document.addEventListener('keydown', (e) => {
    if (!modalOverlay?.classList.contains('is-open')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
    } else if (e.key === 'Tab') {
      const controls = [
        ...modalOverlay.querySelectorAll('button:not(:disabled), input:not(:disabled)'),
      ].filter((control) => control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls.at(-1);
      const active = document.activeElement;
      if (!modalOverlay.contains(active) || active === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    }
  });

  // Export public interface
  window.SisModelSwitcher = {
    open: openModal,
    close: closeModal,
    toggle: toggleModal,
    mountInSettings,
    mountQuickPicker,
    refresh: loadProfiles,
    switchProfile,
    addModelToProfile,
    deleteProfile,
    getActive: () => activeProfile,
    getProfiles: () => profilesList.slice(),
  };

  // Auto-init on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      createModal();
      void loadProfiles();
    });
  } else {
    createModal();
    void loadProfiles();
  }
})();
