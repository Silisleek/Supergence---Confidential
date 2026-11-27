// UI-only behavior. Chat, history, previews, and agents remain owned by the
// workspace controller; this shell calls those existing entry points.
(() => {
  const input = document.getElementById('workspaceInp');
  const send = document.getElementById('workspaceSendBtn');
  const menu = document.getElementById('composerToolsMenu');
  const menuButton = document.getElementById('composerToolsButton');
  const preferences = document.getElementById('workspacePreferences');
  const shortcuts = document.getElementById('workspaceShortcuts');
  const sounds = document.getElementById('shellSoundsPreference');
  const compact = document.getElementById('shellCompactPreference');

  function closeMenu() {
    menu.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
  }

  const actions = {
    'creation-studio': () => window.openCreationStudio(),
    room: () => window.SupergenceRoom?.toggle(),
    'focus-chat': () => input.focus(),
    conversations: () => window.toggleConversationsSidebar(),
    'new-chat': () => window.startNewWorkspaceThread(),
    agents: () => window.toggleAgentBrowsersModal(),
    memory: () => window.toggleWorkspaceTreeModal(true, 'memory'),
    artifacts: () => window.openArtifactsVaultModal(),
    mastery: () => window.toggleMasteryModal(true),
    features: () => window.toggleFiftyFeaturesModal(true),
    learning: () => (window.LearningPanel ? window.LearningPanel.show() : null),
    suggestions: () => document.querySelector('.proactive-open')?.click(),
    preferences: () =>
      window.openStylesWindow ? window.openStylesWindow('general') : preferences.showModal(),
    styles: () =>
      window.openStylesWindow ? window.openStylesWindow('styles') : preferences.showModal(),
    help: () => shortcuts.showModal(),
  };

  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-shell-action]')?.dataset.shellAction;
    if (action && actions[action]) {
      closeMenu();
      actions[action]();
    }
    const starter = event.target.closest('[data-compose-prompt]');
    if (starter) {
      input.value = starter.dataset.composePrompt;
      input.dispatchEvent(new Event('input'));
      input.focus();
    }
    if (!event.target.closest('.workspace-composer-inner')) closeMenu();
  });

  menuButton.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    menuButton.setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) menu.querySelector('button').focus();
  });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (window.SupergenceLiquidGlass) {
        window.SupergenceLiquidGlass.toggleDrawer(true);
        window.SupergenceConversationSidebar?.focusSearch();
        return;
      }
      const sidebar = document.getElementById('workspaceConversationsSidebar');
      sidebar.classList.remove('collapsed');
      if (window.matchMedia('(max-width: 800px)').matches) sidebar.classList.add('mobile-open');
      window.SupergenceConversationSidebar?.focusSearch();
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      actions['new-chat']();
    }
    if (event.key === 'Escape') closeMenu();
  });

  const theme = document.getElementById('shellThemePreference');
  const storedTheme = localStorage.getItem('sis-ui-theme');
  const validThemes = ['obsidian', 'warm', 'midnight', 'cyber'];
  const activeTheme = validThemes.includes(storedTheme) ? storedTheme : 'warm';
  if (theme) theme.value = activeTheme;
  document.body.dataset.theme = activeTheme;
  if (theme) {
    theme.addEventListener('change', () => {
      document.body.dataset.theme = theme.value;
      localStorage.setItem('sis-ui-theme', theme.value);
    });
  }

  // Load and apply typography preference
  const validFonts = ['editorial', 'sans', 'mono', 'grotesk', 'inter'];
  const storedFont = localStorage.getItem('sis-ui-font');
  const activeFont = validFonts.includes(storedFont) ? storedFont : 'editorial';
  document.body.dataset.font = activeFont;
  sounds.checked = localStorage.getItem('sis-ui-sounds') === 'true';
  compact.checked = localStorage.getItem('sis-ui-compact') === 'true';
  document.body.dataset.compact = String(compact.checked);
  sounds.addEventListener('change', () =>
    localStorage.setItem('sis-ui-sounds', String(sounds.checked)),
  );
  compact.addEventListener('change', () => {
    document.body.dataset.compact = String(compact.checked);
    localStorage.setItem('sis-ui-compact', String(compact.checked));
  });

  const autostart = document.getElementById('shellAutostartPreference');
  const autostartSubtitle = document.getElementById('shellAutostartSubtitle');

  async function updateAutostartUi() {
    if (!autostart) return;
    try {
      let status;
      if (window.electronAPI?.getAutostartStatus) {
        status = await window.electronAPI.getAutostartStatus();
      } else {
        const res = await fetch('/api/autostart/status', { credentials: 'include' });
        if (res.ok) status = await res.json();
      }
      if (status) {
        autostart.checked = Boolean(status.enabled);
        if (autostartSubtitle && status.details) {
          autostartSubtitle.textContent = status.details;
        }
      }
    } catch (_) {}
  }

  if (autostart) {
    updateAutostartUi();
    autostart.addEventListener('change', async () => {
      const willEnable = autostart.checked;
      try {
        if (window.electronAPI?.setAutostartStatus) {
          await window.electronAPI.setAutostartStatus(willEnable);
        } else {
          await fetch(willEnable ? '/api/autostart/enable' : '/api/autostart/disable', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
          });
        }
      } catch (_) {}
      await updateAutostartUi();
    });
  }

  for (const dialog of [preferences, shortcuts]) {
    dialog.addEventListener('click', (event) => {
      const rect = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom)
      )
        dialog.close();
    });
  }

  import('./supergence-motion.js')
    .then(({ bindMotionToggle }) => {
      bindMotionToggle(document.getElementById('shellMotionPreference'));
    })
    .catch((error) => console.warn('Ambient motion unavailable:', error.message));
  import('./supergence-icons.js').then(({ hydrateIcons }) => hydrateIcons());

  let serverOnline = true;
  async function pingHealth() {
    try {
      const res = await fetch('/api/health', { credentials: 'include' });
      serverOnline = res.ok;
    } catch {
      serverOnline = false;
    }
  }
  pingHealth();
  setInterval(pingHealth, 10000);

  function updateConnection() {
    const socket = typeof agentBrowserWs === 'undefined' ? null : agentBrowserWs;
    const isSocketOpen = socket?.readyState === WebSocket.OPEN;
    const isSocketConnecting = socket?.readyState === WebSocket.CONNECTING;
    const state =
      isSocketOpen || serverOnline ? 'connected' : isSocketConnecting ? 'connecting' : 'offline';
    const connEl = document.getElementById('shellConnection');
    if (connEl) connEl.dataset.state = state;
    const labelEl = document.getElementById('shellConnectionLabel');
    if (labelEl) {
      labelEl.textContent =
        state === 'connected'
          ? 'Connected to SIS'
          : state === 'connecting'
            ? 'Connecting'
            : 'Disconnected';
    }
    send.classList.toggle('is-ready', Boolean(input.value.trim()));
  }
  input.addEventListener('input', updateConnection);
  updateConnection();
  const statusTimer = setInterval(updateConnection, 1500);
  window.addEventListener('pagehide', () => clearInterval(statusTimer));

  // Reuse the existing microphone implementation with the workspace composer.
  import('./voice-input.js')
    .then(({ VoiceInput }) => {
      const voice = new VoiceInput(window.audio, {
        inputId: 'workspaceInp',
        autoSubmit: false,
        onStateChange: (state) => {
          const status = document.getElementById('shellComposerStatus');
          if (!status) return;
          status.textContent =
            state === 'listening'
              ? 'Listening. Click the microphone to stop.'
              : state === 'transcribing'
                ? 'Transcribing voice…'
                : state === 'idle'
                  ? 'A workspace for ideas, research, and building.'
                  : `Microphone: ${state}`;
        },
      });
      voice.init();
      window.workspaceVoiceInput = voice;
    })
    .catch(() => {
      const button = document.getElementById('sbt-btn-dictate');
      if (button) {
        button.title = 'Microphone dictation ready';
      }
    });
})();
