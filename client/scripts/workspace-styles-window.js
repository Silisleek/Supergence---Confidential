import { mountWorkspaceAppearance } from './workspace-appearance.js?v=workbench-2';
import { mountComponentAppearance } from './workspace-component-appearance.js?v=workbench-2';

(() => {
  let dialog = null;
  let activeTab = 'styles';
  let cachedSettings = null;
  let savedProactive = null;
  let loading = false;
  let activeConnectorCategory = 'All';
  let connectorSearchQuery = '';
  let connectorCatalog = [];
  let connectorStatus = null;

  const getSvg = window.SupergencePanelIcons.markup;

  function mount() {
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.id = 'supergenceStylesWindow';
    dialog.className = 'supergence-styles-dialog';
    dialog.setAttribute('aria-labelledby', 'stylesWindowTitle');

    dialog.innerHTML = `
      <header class="sw-header">
        <h2 class="sw-title" id="stylesWindowTitle">Settings</h2>
        <button type="button" class="sw-close-btn" id="swCloseBtn" aria-label="Close settings window">${getSvg('close')}</button>
      </header>

      <div class="sw-navigation">
        <div class="sw-search">
          ${getSvg('search')}
          <input type="search" id="swSearch" aria-label="Search settings" aria-controls="swSearchResults" placeholder="Find a setting" aria-keyshortcuts="/">
          <kbd class="sw-search-key" aria-hidden="true">/</kbd>
        </div>
        <div class="sw-search-results" id="swSearchResults" hidden></div>
        <nav class="sw-nav" role="tablist" aria-label="Settings categories">
          <button type="button" class="sw-nav-tab" role="tab" data-tab="general" aria-selected="true">${getSvg('general')}<span>General</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="styles" aria-selected="false">${getSvg('styles')}<span>Appearance</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="runtime" aria-selected="false">${getSvg('runtime')}<span>Access &amp; autonomy</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="provider" aria-selected="false">${getSvg('provider')}<span>Models &amp; providers</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="connectors" aria-selected="false">${getSvg('connectors')}<span>Connectors</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="paths" aria-selected="false">${getSvg('paths')}<span>Storage</span></button>
          <button type="button" class="sw-nav-tab" role="tab" data-tab="system" aria-selected="false">${getSvg('system')}<span>System</span></button>
        </nav>

        <div class="sw-mobile-nav">
          <label for="swCategory">Settings section</label>
          <select id="swCategory"></select>
        </div>
      </div>
      <div class="sw-body">
        <section class="sw-pane" id="swPaneGeneral" role="tabpanel">
          <div class="sw-card">
            <h3 class="sw-card-title">Workspace preferences</h3>
            <div id="swGeneralControls"></div>
            <button type="button" class="sw-btn sw-btn-secondary" id="swResetPanels">Reset panel sizes</button>
          </div>
          <div class="sw-card" id="swUpdateCard">
            <h3 class="sw-card-title">App updates</h3>
            <p class="sw-card-desc" id="swUpdateStatus">Checking installed version…</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
              <button type="button" class="sw-btn sw-btn-secondary" id="swCheckUpdatesBtn">Check for updates</button>
              <button type="button" class="sw-btn sw-btn-primary" id="swUpgradeNowBtn">Upgrade app</button>
            </div>
          </div>
          <details class="sw-card" id="swGeneralPins">
            <summary>${getSvg('chevron')}<span>Agent pins</span><span class="sg-agent-pin-count" role="status"></span></summary>
            <div class="sg-agent-pin-list"></div>
          </details>
        </section>
        <section class="sw-pane" id="swPaneStyles" role="tabpanel" hidden>
          <div class="sw-card" id="swWorkspaceAppearance"></div>
          <div class="sw-card">
            <h4 class="sw-card-title">Workspace layout</h4>
            <div class="sw-theme-grid" role="radiogroup" aria-label="UI style selection">
              <button type="button" class="sw-font-btn sw-ui-style-btn" data-ui-style="flow-canvas" role="radio" aria-checked="false">
                <strong style="display:block; font-size:13.5px; margin:4px 0 2px 0;">Agent Flow Canvas</strong>
                <span style="font-size:11px; color:var(--shell-muted);">Multi-agent graph canvas with bezier wires &amp; live cards</span>
              </button>
              <button type="button" class="sw-font-btn sw-ui-style-btn" data-ui-style="obsidian-studio" role="radio" aria-checked="true">
                <strong style="display:block; font-size:13.5px; margin:4px 0 2px 0;">Obsidian Studio</strong>
                <span style="font-size:11px; color:var(--shell-muted);">Deep dark 3D landscape with agent beacons &amp; composer</span>
              </button>
            </div>
          </div>

          <div class="sw-card">
            <h4 class="sw-card-title">Color palette</h4>
            <div class="sw-theme-grid sw-palette-grid" role="radiogroup" aria-label="Theme palette">
              <button type="button" class="sw-theme-btn" data-theme-val="obsidian" role="radio" aria-checked="true">
                <div class="sw-theme-swatches" data-palette-preview="obsidian" aria-hidden="true">
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                </div>
                <strong>Obsidian</strong>
              </button>
              <button type="button" class="sw-theme-btn" data-theme-val="warm" role="radio" aria-checked="false">
                <div class="sw-theme-swatches" data-palette-preview="warm" aria-hidden="true">
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                </div>
                <strong>Charcoal</strong>
              </button>
              <button type="button" class="sw-theme-btn" data-theme-val="midnight" role="radio" aria-checked="false">
                <div class="sw-theme-swatches" data-palette-preview="midnight" aria-hidden="true">
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                </div>
                <strong>Midnight</strong>
              </button>
              <button type="button" class="sw-theme-btn" data-theme-val="cyber" role="radio" aria-checked="false">
                <div class="sw-theme-swatches" data-palette-preview="cyber" aria-hidden="true">
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                  <span class="sw-swatch"></span>
                </div>
                <strong>Graphite</strong>
              </button>
            </div>
          </div>

          <div class="sw-card">
            <h4 class="sw-card-title">Typography</h4>
            <div class="sw-theme-grid">
              <button type="button" class="sw-font-btn" data-font-val="editorial" role="radio" aria-checked="true" style="padding:12px; border-radius:12px; background:var(--shell-surface); border:0; color:inherit; text-align:left; cursor:pointer;">
                <strong style="display:block; font-family:'Instrument Serif', serif; font-size:15px; margin-bottom:4px;">Editorial Luxury</strong>
                <span style="font-size:11px; color:var(--shell-muted);">Instrument Serif + DM Sans</span>
              </button>
              <button type="button" class="sw-font-btn" data-font-val="sans" role="radio" aria-checked="false" style="padding:12px; border-radius:12px; background:var(--shell-surface); border:0; color:inherit; text-align:left; cursor:pointer;">
                <strong style="display:block; font-family:'Manrope', sans-serif; font-size:13px; margin-bottom:4px;">Modern Geometric</strong>
                <span style="font-size:11px; color:var(--shell-muted);">Manrope + Inter Sans</span>
              </button>
              <button type="button" class="sw-font-btn" data-font-val="mono" role="radio" aria-checked="false" style="padding:12px; border-radius:12px; background:var(--shell-surface); border:0; color:inherit; text-align:left; cursor:pointer;">
                <strong style="display:block; font-family:'JetBrains Mono', monospace; font-size:12px; margin-bottom:4px;">Hacker Mono</strong>
                <span style="font-size:11px; color:var(--shell-muted);">JetBrains Monospace</span>
              </button>
              <button type="button" class="sw-font-btn" data-font-val="grotesk" role="radio" aria-checked="false" style="padding:12px; border-radius:12px; background:var(--shell-surface); border:0; color:inherit; text-align:left; cursor:pointer;">
                <strong style="display:block; font-family:'Space Grotesk', sans-serif; font-size:13px; margin-bottom:4px;">Space Grotesk</strong>
                <span style="font-size:11px; color:var(--shell-muted);">Futuristic Neo-Grotesque</span>
              </button>
            </div>
          </div>

          <div class="sw-card">
            <h3 class="sw-card-title">Setup and Sleek account</h3>
            <p class="sw-card-desc">Review your onboarding personalization or reconnect your verified Sleek ID.</p>
            <button type="button" id="swOpenSetupWizardBtn" class="sw-btn sw-btn-secondary" style="margin-top:6px;">
              Open setup
            </button>
          </div>

        </section>

        <section class="sw-pane" id="swPaneProvider" role="tabpanel" hidden>
          <div id="swModelProfiles"></div>
          <details class="sw-card sw-gateway" id="swGateway">
            <summary>${getSvg('chevron')}<span>Advanced gateway settings</span></summary>
            <p class="sw-card-desc">Configure the installation’s default endpoint and fallback model.</p>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swBaseUrl">Endpoint URL</label>
              <input type="text" class="sw-input" id="swBaseUrl" placeholder="https://openrouter.ai/api/v1" autocomplete="off" spellcheck="false">
            </div>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swApiKey">API key</label>
              <div class="sw-input-row">
                <input type="password" class="sw-input" id="swApiKey" placeholder="Enter provider API key (optional for local)" autocomplete="off" spellcheck="false">
                <button type="button" class="sw-btn sw-btn-secondary" id="swToggleKeyVisibility" style="padding:10px 14px;">Show</button>
              </div>
            </div>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swDefaultModel">Default model ID</label>
              <div class="sw-input-row">
                <input type="text" class="sw-input" id="swDefaultModel" placeholder="openai/gpt-4o-mini" autocomplete="off" spellcheck="false">
                <button type="button" class="sw-btn sw-btn-secondary" id="swDetectModelsBtn" style="padding:10px 14px;">Detect models</button>
              </div>
            </div>

            <div class="sw-field-group" id="swDetectedModelsRow" hidden>
              <label class="sw-field-label" for="swDetectedModelsSelect">Detected / Available Models</label>
              <select class="sw-input" id="swDetectedModelsSelect"></select>
            </div>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swFallbackModel">Fallback model ID</label>
              <input type="text" class="sw-input" id="swFallbackModel" placeholder="Optional secondary fallback model" autocomplete="off" spellcheck="false">
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:12px; flex-wrap:wrap;">
              <button type="button" class="sw-btn sw-btn-secondary" id="swTestConnBtn">Test connection</button>
              <span id="swTestBadge" class="sw-status-badge" style="display:none;"></span>
            </div>
          </details>
        </section>

        <section class="sw-pane" id="swPanePaths" role="tabpanel" hidden>
          <div class="sw-card">
            <h3 class="sw-card-title">Local folders</h3>
            <p class="sw-card-desc">Task files are organized in workspaces. Commands run with your operating system permissions and are not OS-isolated.</p>

            <div class="sw-path-item">
              <span class="sw-path-label">Workspace Base</span>
              <span class="sw-path-value" id="swPathWorkspace">workspace/</span>
              <button type="button" class="sw-path-btn" data-folder="workspace" title="Open Workspace folder in Explorer">${getSvg('folder', 14)}<span>Open</span></button>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Chat Sandboxes</span>
              <span class="sw-path-value" id="swPathChats">workspace/chats/</span>
              <button type="button" class="sw-path-btn" data-folder="chats" title="Open Chats folder in Explorer">${getSvg('folder', 14)}<span>Open</span></button>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Data Directory</span>
              <span class="sw-path-value" id="swPathData">data/</span>
              <button type="button" class="sw-path-btn" data-folder="data" title="Open Data folder in Explorer">${getSvg('folder', 14)}<span>Open</span></button>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Project Root</span>
              <span class="sw-path-value" id="swPathProject">-</span>
              <button type="button" class="sw-path-btn" data-folder="root" title="Open Installation folder in Explorer">${getSvg('folder', 14)}<span>Open</span></button>
            </div>
          </div>


        </section>

        <section class="sw-pane" id="swPaneRuntime" role="tabpanel" hidden>
          <div class="sw-card">
            <h3 class="sw-card-title">Tool permissions</h3>
            <div id="swAccessControls"></div>
          </div>

          <div class="sw-card">
            <h3 class="sw-card-title">Project check-ins</h3>
            <label class="sw-toggle-row">
              <div class="sw-toggle-info">
                <span class="sw-toggle-title">Scheduled check-ins</span>
                <span class="sw-toggle-desc">Review your public page and selected folders while Supergence is running.</span>
              </div>
              <input type="checkbox" class="sw-checkbox" role="switch" id="swProactiveEnabled" checked>
            </label>
            <div class="sw-field-group" style="margin-top:6px;">
              <label class="sw-field-label" for="swProactiveInterval">Check every</label>
              <select class="sw-select" id="swProactiveInterval">
                <option value="60">1 hour</option>
                <option value="90" selected>90 minutes</option>
                <option value="120">2 hours</option>
              </select>
            </div>
            <div class="sw-field-group">
              <label class="sw-field-label" for="swReviewPage">Public project page</label>
              <input type="url" class="sw-input" id="swReviewPage" placeholder="https://your-project.com">
              <p class="sw-card-desc">Checks the signed-out page. Findings appear in Notifications and chat history.</p>
            </div>
            <fieldset class="sw-folder-list" id="swProactiveFoldersList">
              <legend>Folders to review</legend>
              <label class="sw-toggle-row">
                <div class="sw-toggle-info">
                  <span class="sw-toggle-title">Workspace</span>
                  <span class="sw-toggle-desc" id="swFolderDescWorkspace">Local project workspace sandbox</span>
                </div>
                <input type="checkbox" class="sw-checkbox" data-folder="workspace" checked>
              </label>
              <label class="sw-toggle-row">
                <div class="sw-toggle-info">
                  <span class="sw-toggle-title">Desktop</span>
                  <span class="sw-toggle-desc" id="swFolderDescDesktop">-</span>
                </div>
                <input type="checkbox" class="sw-checkbox" data-folder="desktop" checked>
              </label>
              <label class="sw-toggle-row">
                <div class="sw-toggle-info">
                  <span class="sw-toggle-title">Documents</span>
                  <span class="sw-toggle-desc" id="swFolderDescDocuments">-</span>
                </div>
                <input type="checkbox" class="sw-checkbox" data-folder="documents" checked>
              </label>
              <label class="sw-toggle-row">
                <div class="sw-toggle-info">
                  <span class="sw-toggle-title">Downloads</span>
                  <span class="sw-toggle-desc" id="swFolderDescDownloads">-</span>
                </div>
                <input type="checkbox" class="sw-checkbox" data-folder="downloads" checked>
              </label>
            </fieldset>
            <label class="sw-toggle-row">
              <div class="sw-toggle-info">
                <span class="sw-toggle-title">Include the foreground window title</span>
                <span class="sw-toggle-desc">Use the active app and window title when suggesting work.</span>
              </div>
              <input type="checkbox" class="sw-checkbox" role="switch" id="swProactiveActivity" checked>
            </label>
            <div style="margin-top:6px;">
              <button type="button" class="sw-btn sw-btn-secondary" id="swTriggerProactiveBtn">Check now</button>
            </div>
          </div>
        </section>

        <section class="sw-pane" id="swPaneConnectors" role="tabpanel" hidden>
          <!-- Connected apps Strip (Shown when connected count > 0) -->
          <div class="sw-active-connected-box" id="swActiveConnectedBox" style="display:none;">
            <div class="sw-active-connected-head">
              <h4 class="sw-active-connected-title">
                <span class="sw-active-check-circle">
                  ${getSvg('check', 14)}
                </span>
                <span>Connected apps</span>
                <span class="sg-brand-badge champagne" id="swActiveConnectedBadge">0 ACTIVE</span>
              </h4>
              <button type="button" class="sw-btn sw-btn-secondary" id="swShowOnlyConnectedBtn" style="border-radius:9999px; padding:5px 12px; font-size:11px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); color:#ede0d4;">
                Show connected apps
              </button>
            </div>
            <div class="sw-connected-cards-grid" id="swActiveConnectedCards">
              <!-- Rendered dynamically -->
            </div>
          </div>

          <div class="sw-card">
            <h3 class="sw-card-title">Connector credentials</h3>
            <p class="sw-card-desc">Configure your Composio project API key. Managed authentication (OAuth) handles token refresh and security automatically.</p>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swComposioKey">Composio Project API Key</label>
              <div class="sw-input-row">
                <input type="password" class="sw-input" id="swComposioKey" placeholder="Enter Composio API key" autocomplete="off" spellcheck="false">
                <button type="button" class="sw-btn sw-btn-secondary" id="swToggleComposioKey" style="padding:10px 14px;">Show</button>
              </div>
            </div>

            <div class="sw-field-group">
              <label class="sw-field-label" for="swComposioUser">User Identifier (Email or User ID)</label>
              <input type="text" class="sw-input" id="swComposioUser" placeholder="default" autocomplete="off" spellcheck="false">
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px; flex-wrap:wrap;">
              <button type="button" class="sw-btn sw-btn-secondary" id="swSaveConnectorConfigBtn">Save &amp; Initialize Session</button>
              <span id="swConnectorStatusBadge" class="sw-status-badge" style="display:inline-flex;">Checking...</span>
            </div>
          </div>

          <div class="sw-card">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <h3 class="sw-card-title">App Directory (1,500+ Integrations)</h3>
                <p class="sw-card-desc">Click Connect to enable any service for your autonomous agent.</p>
              </div>
              <div style="display:flex; gap:8px; align-items:center;">
                <input type="text" class="sw-input" id="swConnectorSearch" placeholder="Search apps (GitHub, Slack, Gmail)..." style="width:240px; padding:8px 12px; font-size:12px;">
              </div>
            </div>

            <div class="sw-category-pills" id="swCategoryPills">
              <button type="button" class="sw-category-pill sw-pill-connected" data-cat="Connected">
                ${getSvg('check', 14)}
                <span>Only Connected (<span id="swConnectedCountPill">0</span>)</span>
              </button>
              <button type="button" class="sw-category-pill active" data-cat="All">All (1,500+)</button>
              <button type="button" class="sw-category-pill" data-cat="Productivity">Productivity</button>
              <button type="button" class="sw-category-pill" data-cat="Developer Tools">Developer Tools</button>
              <button type="button" class="sw-category-pill" data-cat="Communication">Communication</button>
              <button type="button" class="sw-category-pill" data-cat="CRM & Sales">CRM &amp; Sales</button>
              <button type="button" class="sw-category-pill" data-cat="Data & Cloud">Data &amp; Cloud</button>
              <button type="button" class="sw-category-pill" data-cat="Finance">Finance</button>
            </div>

            <div class="sw-connector-grid" id="swConnectorsGrid">
              <!-- Dynamically populated -->
            </div>
          </div>
        </section>

        <section class="sw-pane" id="swPaneSystem" role="tabpanel" hidden>
          <div class="sw-card">
            <h3 class="sw-card-title">System status</h3>

            <div class="sw-path-item">
              <span class="sw-path-label">Server Port</span>
              <span class="sw-path-value" id="swSysPort">-</span>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Node Runtime</span>
              <span class="sw-path-value" id="swSysNode">-</span>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">OS Platform</span>
              <span class="sw-path-value" id="swSysPlatform">-</span>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Process Memory</span>
              <span class="sw-path-value" id="swSysMemory">-</span>
            </div>
            <div class="sw-path-item">
              <span class="sw-path-label">Uptime</span>
              <span class="sw-path-value" id="swSysUptime">-</span>
            </div>
          </div>

          <div class="sw-card" id="swInstancesCard">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px;">
              <h3 class="sw-card-title" style="margin:0;">Installed Supergence instances</h3>
              <button type="button" class="sw-btn sw-btn-secondary" id="swRefreshInstancesBtn">Refresh</button>
            </div>
            <p class="sw-card-desc" style="margin-bottom:10px;">Manage all Supergence installations on this computer, inspect their active localhost ports, rename them, or launch/stop instances.</p>
            <div id="swInstancesList" style="display:flex; flex-direction:column; gap:8px;"></div>
          </div>
        </section>
      </div>

      <footer class="sw-footer">
        <span class="sw-feedback" id="swFeedback" role="status"></span>
        <div class="sw-actions">
          <button type="button" class="sw-btn sw-btn-primary" id="swSaveBtn">${getSvg('check')}<span>Save changes</span></button>
        </div>
      </footer>
    `;

    document.body.appendChild(dialog);
    mountWorkspaceAppearance(dialog.querySelector('#swWorkspaceAppearance'));
    mountComponentAppearance(() => {
      openStylesWindow('styles');
      dialog.querySelector('#swBackground').focus();
    });
    const general = dialog.querySelector('#swGeneralControls');
    for (const id of [
      'shellSoundsPreference',
      'shellCompactPreference',
      'shellMotionPreference',
      'shellAutostartPreference',
    ]) {
      const row = document.getElementById(id)?.closest('label');
      if (row) {
        row.querySelector('input[type="checkbox"]')?.setAttribute('role', 'switch');
        general.append(row);
      }
    }
    setupEvents();
    setupUpdateControls();
    setupInstanceControls();
    return dialog;
  }

  async function refreshAppUpdateStatus() {
    const statusEl = dialog?.querySelector('#swUpdateStatus');
    const upgradeBtn = dialog?.querySelector('#swUpgradeNowBtn');
    const checkBtn = dialog?.querySelector('#swCheckUpdatesBtn');
    if (!statusEl) return;
    if (checkBtn) checkBtn.disabled = true;
    statusEl.textContent = 'Checking for updates…';
    try {
      const res = await fetch('/api/system/update-status');
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not check updates.');
      const cur = data.currentVersion ? `v${data.currentVersion}` : 'Unknown';
      if (data.updateAvailable && data.latestVersion) {
        statusEl.textContent = `Current: ${cur} · Update available: v${data.latestVersion}`;
        if (upgradeBtn) upgradeBtn.textContent = `Upgrade to v${data.latestVersion}`;
      } else {
        statusEl.textContent = `Current: ${cur} · You are on the latest version.`;
        if (upgradeBtn) upgradeBtn.textContent = 'Upgrade app';
      }
    } catch (err) {
      statusEl.textContent = `Update check unavailable: ${err.message}`;
    } finally {
      if (checkBtn) checkBtn.disabled = false;
    }
  }

  async function waitForServerAndReload(statusEl) {
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          if (statusEl) statusEl.textContent = 'Upgrade complete. Reloading…';
          window.location.reload();
          return;
        }
      } catch (_) {}
    }
    if (statusEl) statusEl.textContent = 'Upgrade finished. Refresh the page to load the new version.';
  }

  async function refreshInstalledInstances() {
    const listEl = dialog?.querySelector('#swInstancesList');
    if (!listEl) return;
    let instances = [];
    let current = null;
    try {
      const res = await fetch('/api/instances', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        instances = Array.isArray(data.instances) ? data.instances : [];
        current = data.current || null;
      }
    } catch (_) {}
    if (!instances.length && window.electronAPI?.getInstances) {
      try {
        const ipcData = await window.electronAPI.getInstances();
        instances = Array.isArray(ipcData?.instances) ? ipcData.instances : [];
        current = ipcData?.current || null;
      } catch (_) {}
    }
    const portEl = dialog?.querySelector('#swSysPort');
    if (portEl && (current?.port || window.location.port)) {
      portEl.textContent = String(current?.port || window.location.port);
    }

    listEl.replaceChildren();
    if (!instances.length) {
      const empty = document.createElement('p');
      empty.className = 'sw-card-desc';
      empty.textContent = 'No registered Supergence installations found yet.';
      listEl.appendChild(empty);
      return;
    }

    for (const inst of instances) {
      const row = document.createElement('div');
      row.className = 'sw-path-item';
      row.style.cssText = 'flex-direction:column; align-items:stretch; gap:6px; padding:10px 12px;';

      const top = document.createElement('div');
      top.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;';

      const left = document.createElement('div');
      left.style.cssText = 'display:flex; align-items:center; gap:8px; flex-wrap:wrap;';
      const title = document.createElement('strong');
      title.textContent = inst.name || 'Supergence';
      left.appendChild(title);

      const statusBadge = document.createElement('span');
      const isRunning = inst.status === 'running';
      statusBadge.style.cssText = `font-size:11px; padding:2px 8px; border-radius:999px; border:1px solid rgba(255,255,255,0.14); color:${isRunning ? '#a7f3d0' : 'var(--shell-muted)'};`;
      statusBadge.textContent = isRunning
        ? `Running · localhost:${inst.port || '-'}`
        : 'Stopped';
      left.appendChild(statusBadge);

      if (inst.isCurrent) {
        const curBadge = document.createElement('span');
        curBadge.style.cssText = 'font-size:11px; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.12);';
        curBadge.textContent = 'This window';
        left.appendChild(curBadge);
      }
      top.appendChild(left);

      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'sw-btn sw-btn-secondary';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', async () => {
        const nextName = window.prompt('Enter a new name for this Supergence instance:', inst.name || 'Supergence');
        if (!nextName || !nextName.trim()) return;
        try {
          if (window.electronAPI?.renameInstance) {
            await window.electronAPI.renameInstance(inst.id, nextName.trim());
          } else {
            await fetch(`/api/instances/${encodeURIComponent(inst.id)}/rename`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: nextName.trim() }),
            });
          }
          await refreshInstalledInstances();
        } catch (_) {}
      });
      actions.appendChild(renameBtn);

      if (isRunning && inst.port) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'sw-btn sw-btn-secondary';
        openBtn.textContent = `Open :${inst.port}`;
        openBtn.addEventListener('click', () => {
          window.open(`http://127.0.0.1:${inst.port}`, '_blank', 'noopener');
        });
        actions.appendChild(openBtn);
      }

      if (!isRunning) {
        const launchBtn = document.createElement('button');
        launchBtn.type = 'button';
        launchBtn.className = 'sw-btn sw-btn-primary';
        launchBtn.textContent = 'Launch';
        launchBtn.addEventListener('click', async () => {
          launchBtn.disabled = true;
          try {
            await fetch(`/api/instances/${encodeURIComponent(inst.id)}/launch`, { method: 'POST' });
            setTimeout(() => void refreshInstalledInstances(), 1500);
          } finally {
            launchBtn.disabled = false;
          }
        });
        actions.appendChild(launchBtn);
      } else if (!inst.isCurrent) {
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'sw-btn sw-btn-secondary';
        stopBtn.textContent = 'Stop';
        stopBtn.addEventListener('click', async () => {
          stopBtn.disabled = true;
          try {
            await fetch(`/api/instances/${encodeURIComponent(inst.id)}/stop`, { method: 'POST' });
            setTimeout(() => void refreshInstalledInstances(), 800);
          } finally {
            stopBtn.disabled = false;
          }
        });
        actions.appendChild(stopBtn);
      }

      top.appendChild(actions);
      row.appendChild(top);

      const pathLine = document.createElement('div');
      pathLine.className = 'sw-path-value';
      pathLine.style.fontSize = '11px';
      pathLine.textContent = `${inst.installDir || '-'} · v${inst.version || '1.0.0'}${inst.beaconActive ? ' · Beacon active' : ''}`;
      row.appendChild(pathLine);

      listEl.appendChild(row);
    }
  }

  function setupInstanceControls() {
    const refreshBtn = dialog?.querySelector('#swRefreshInstancesBtn');
    refreshBtn?.addEventListener('click', () => void refreshInstalledInstances());
  }

  function setupUpdateControls() {
    const checkBtn = dialog.querySelector('#swCheckUpdatesBtn');
    const upgradeBtn = dialog.querySelector('#swUpgradeNowBtn');
    const statusEl = dialog.querySelector('#swUpdateStatus');
    checkBtn?.addEventListener('click', () => void refreshAppUpdateStatus());
    upgradeBtn?.addEventListener('click', async () => {
      if (upgradeBtn.disabled) return;
      upgradeBtn.disabled = true;
      if (checkBtn) checkBtn.disabled = true;
      statusEl.textContent = 'Upgrading Supergence…';
      try {
        const res = await fetch('/api/system/upgrade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Upgrade failed.');
        }
        statusEl.textContent = data.message || 'Upgrade complete.';
        if (data.restarting) {
          statusEl.textContent = `${data.message || 'Upgraded.'} Restarting server…`;
          await waitForServerAndReload(statusEl);
          return;
        }
      } catch (err) {
        statusEl.textContent = `Upgrade failed: ${err.message}`;
      } finally {
        upgradeBtn.disabled = false;
        if (checkBtn) checkBtn.disabled = false;
      }
    });
  }

  function bindSettingsSearch(tabs) {
    const search = dialog.querySelector('#swSearch');
    const results = dialog.querySelector('#swSearchResults');
    const navigation = dialog.querySelector('.sw-navigation');
    const entries = [
      ...tabs.map((tab) => [tab.dataset.tab, tab.querySelector('span').textContent, '', null]),
      ['runtime', 'Agent permissions', 'full access approval tools execution', '#workspaceAccessMode'],
      ['runtime', 'Project check-ins', 'suggestions schedule URL interval periodic notifications', '#swProactiveEnabled'],
      ['provider', 'Provider profiles', 'API key model connection inference', '#sisToggleAddDrawer'],
      ['provider', 'Advanced gateway settings', 'fallback base URL endpoint', '#swGateway summary'],
      ['paths', 'Local folders', 'workspace directory installation data', '#swPanePaths .sw-path-btn'],
      ['system', 'Installed Supergence instances', 'multi instance port rename launch stop', '#swInstancesList'],
      ['styles', 'Wallpaper and theme', 'background colors appearance font typography', '#swBackground'],
      ['general', 'Workspace preferences', 'sounds motion compact autostart startup', '#shellSoundsPreference'],
    ];
    function update() {
      const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      results.hidden = !words.length;
      navigation.toggleAttribute('data-searching', Boolean(words.length));
      results.replaceChildren();
      if (!words.length) return;
      for (const [tab, label, keywords, target] of entries) {
        const text = (label + ' ' + keywords).toLowerCase();
        if (!words.every((word) => text.includes(word))) continue;
        const button = document.createElement('button');
        button.type = 'button';
        const title = document.createElement('span');
        title.textContent = label;
        button.append(title);
        const categoryName = tabs.find((button) => button.dataset.tab === tab)?.textContent.trim();
        if (target && categoryName) {
          const category = document.createElement('small');
          category.textContent = categoryName;
          button.append(category);
        }
        button.addEventListener('click', () => {
          search.value = '';
          update();
          switchTab(tab);
          const control = (target && dialog.querySelector(target)) || dialog.querySelector('#swHeading-' + tab);
          control.focus({ preventScroll: true });
          control.scrollIntoView({ block: 'nearest' });
        });
        results.append(button);
      }
      if (!results.childElementCount) {
        const empty = document.createElement('p');
        empty.setAttribute('role', 'status');
        empty.textContent = 'No matching settings.';
        results.append(empty);
      }
    }
    search.addEventListener('input', update);
    search.addEventListener('keydown', (event) => {
      const firstResult = results.querySelector('button');
      if (event.key === 'ArrowDown' && firstResult) {
        event.preventDefault();
        firstResult.focus();
      } else if (event.key === 'Enter' && firstResult) {
        event.preventDefault();
        firstResult.click();
      }
    });
    results.addEventListener('keydown', (event) => {
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      const buttons = [...results.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === 'ArrowUp' ? buttons[index - 1] || search : buttons[index + 1];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });
    dialog.addEventListener('keydown', (event) => {
      const inField = event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (event.key === '/' && !inField && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        search.focus();
      } else if (event.key === 'Escape' && search.value &&
          (event.target === search || results.contains(event.target))) {
        event.preventDefault();
        search.value = '';
        update();
        search.focus();
      }
    });
    dialog.addEventListener('close', () => {
      search.value = '';
      update();
    });
  }

  function setupEvents() {
    dialog.querySelector('#swCloseBtn')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      const key = dialog.querySelector('#swApiKey');
      if (key) {
        key.value = '';
        key.type = 'password';
      }
      const cKey = dialog.querySelector('#swComposioKey');
      if (cKey) {
        cKey.value = '';
        cKey.type = 'password';
      }
      dialog.querySelector('#swToggleKeyVisibility').textContent = 'Show';
      const cToggle = dialog.querySelector('#swToggleComposioKey');
      if (cToggle) cToggle.textContent = 'Show';
    });

    dialog.addEventListener('click', (event) => {
      const rect = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom)
      ) {
        dialog.close();
      }
    });

    const tabs = [...dialog.querySelectorAll('.sw-nav-tab')];
    bindSettingsSearch(tabs);
    const category = dialog.querySelector('#swCategory');
    const gateway = dialog.querySelector('#swGateway');
    category.addEventListener('change', () => switchTab(category.value));
    gateway.addEventListener('toggle', () => {
      if (activeTab === 'provider') updateSettingsSave();
    });
    const vertical = window.matchMedia('(min-width: 720px)');
    const nav = dialog.querySelector('.sw-nav');
    const setOrientation = () =>
      nav.setAttribute('aria-orientation', vertical.matches ? 'vertical' : 'horizontal');
    setOrientation();
    vertical.addEventListener('change', setOrientation);
    tabs.forEach((tabBtn, index) => {
      const tab = tabBtn.dataset.tab;
      const panel = dialog.querySelector(`#swPane${tab[0].toUpperCase()}${tab.slice(1)}`);
      tabBtn.id = `swTab-${tab}`;
      tabBtn.setAttribute('aria-controls', panel.id);
      const name = tabBtn.querySelector('span').textContent;
      category.add(new Option(name, tab));
      const title = document.createElement('h3');
      title.className = 'sw-section-title';
      title.id = 'swHeading-' + tab;
      title.tabIndex = -1;
      title.textContent = name;
      panel.prepend(title);
      panel.setAttribute('aria-labelledby', title.id);
      tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.tab));
      tabBtn.addEventListener('keydown', (event) => {
        const next = {
          ArrowLeft: vertical.matches ? undefined : (index + tabs.length - 1) % tabs.length,
          ArrowRight: vertical.matches ? undefined : (index + 1) % tabs.length,
          ArrowUp: vertical.matches ? (index + tabs.length - 1) % tabs.length : Math.max(0, index - 2),
          ArrowDown: vertical.matches ? (index + 1) % tabs.length : Math.min(tabs.length - 1, index + 2),
          Home: 0,
          End: tabs.length - 1,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        switchTab(tabs[next].dataset.tab);
        tabs[next].focus();
      });
    });
    dialog.querySelector('#swGeneralPins').addEventListener('toggle', (event) => {
      if (event.target.open) window.SupergenceLiquidGlass?.refreshAgentPins();
    });
    dialog.querySelector('#swResetPanels').addEventListener('click', () => {
      if (!window.SupergenceLiquidGlass) return;
      window.SupergenceLiquidGlass.resetPanelSizes();
      dialog.querySelector('#swFeedback').textContent = 'Panel sizes reset.';
    });

    dialog.querySelectorAll('.sw-ui-style-btn').forEach((styleBtn) => {
      styleBtn.addEventListener('click', () => {
        const styleId = styleBtn.dataset.uiStyle;
        dialog
          .querySelectorAll('.sw-ui-style-btn')
          .forEach((b) => b.setAttribute('aria-checked', 'false'));
        styleBtn.setAttribute('aria-checked', 'true');
        if (window.__sisApplyUIStyle) window.__sisApplyUIStyle(styleId);
      });
    });

    dialog.querySelectorAll('.sw-theme-btn').forEach((themeBtn) => {
      themeBtn.addEventListener('click', () => {
        const themeVal = themeBtn.dataset.themeVal;
        selectTheme(themeVal);
      });
    });

    dialog.querySelectorAll('[data-font-val]').forEach((fontBtn) => {
      fontBtn.addEventListener('click', () => {
        const fontVal = fontBtn.dataset.fontVal;
        selectFont(fontVal);
      });
    });

    dialog.querySelector('#swOpenSetupWizardBtn')?.addEventListener('click', () => {
      if (window.openSupergenceSetup) {
        dialog.close();
        window.openSupergenceSetup();
      }
    });

    const keyInput = dialog.querySelector('#swApiKey');
    const toggleKeyBtn = dialog.querySelector('#swToggleKeyVisibility');
    toggleKeyBtn?.addEventListener('click', () => {
      if (!keyInput) return;
      const isPassword = keyInput.type === 'password';
      keyInput.type = isPassword ? 'text' : 'password';
      toggleKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
    });

    dialog.querySelector('#swTestConnBtn')?.addEventListener('click', testConnection);
    dialog.querySelector('#swDetectModelsBtn')?.addEventListener('click', detectModelsInSettings);
    dialog.querySelector('#swDetectedModelsSelect')?.addEventListener('change', (e) => {
      const modelInput = dialog.querySelector('#swDefaultModel');
      if (modelInput && e.target.value) modelInput.value = e.target.value;
    });
    dialog
      .querySelector('#swTriggerProactiveBtn')
      ?.addEventListener('click', triggerProactiveCheck);
    dialog.querySelector('#swSaveBtn')?.addEventListener('click', saveSettings);

    dialog.querySelectorAll('.sw-path-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.folder;
        const label = btn.querySelector('span') || btn;
        const originalText = label.textContent;
        const feedback = dialog.querySelector('#swFeedback');
        btn.disabled = true;
        label.textContent = 'Opening…';
        try {
          const response = await fetch('/api/settings/open-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target }),
            signal: AbortSignal.timeout(10000),
          });
          const result = await response.json();
          if (!response.ok || result.success === false) throw new Error(result.error || 'Could not open this folder.');
          feedback.textContent = 'Sent to the system file manager.';
        } catch (error) {
          feedback.textContent = error.message || 'Could not open this folder.';
        } finally {
          label.textContent = originalText;
          btn.disabled = false;
        }
      });
    });
    window.addEventListener('sis-model-changed', ({ detail }) => {
      const active = detail?.active;
      const provider = cachedSettings?.provider;
      if (!active || !provider) return;
      for (const [selector, field, value] of [
        ['#swBaseUrl', 'baseURL', active.baseURL],
        ['#swDefaultModel', 'defaultModel', active.model],
      ]) {
        const input = dialog.querySelector(selector);
        if (input.value === (provider[field] || '')) input.value = value || '';
        provider[field] = value;
      }
    });

    const compKeyInput = dialog.querySelector('#swComposioKey');
    const toggleCompKeyBtn = dialog.querySelector('#swToggleComposioKey');
    toggleCompKeyBtn?.addEventListener('click', () => {
      if (!compKeyInput) return;
      const isPassword = compKeyInput.type === 'password';
      compKeyInput.type = isPassword ? 'text' : 'password';
      toggleCompKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
    });

    dialog.querySelector('#swSaveConnectorConfigBtn')?.addEventListener('click', async () => {
      const key = dialog.querySelector('#swComposioKey')?.value.trim();
      const user = dialog.querySelector('#swComposioUser')?.value.trim();
      const badge = dialog.querySelector('#swConnectorStatusBadge');
      const btn = dialog.querySelector('#swSaveConnectorConfigBtn');

      if (btn) btn.disabled = true;
      if (badge) {
        badge.dataset.status = 'testing';
        badge.textContent = 'Saving & verifying...';
      }

      try {
        const res = await fetch('/api/connectors/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: key || undefined, userId: user || 'default' }),
        });
        const data = await res.json();
        if (data.success) {
          if (key) dialog.querySelector('#swComposioKey').value = '';
          await loadConnectors();
        } else {
          throw new Error(data.error || 'Failed to save configuration');
        }
      } catch (err) {
        if (badge) {
          badge.dataset.status = 'error';
          badge.textContent = err.message;
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    let searchTimer;
    dialog.querySelector('#swConnectorSearch')?.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        connectorSearchQuery = e.target.value.trim();
        refreshConnectorsGrid();
      }, 200);
    });

    dialog.querySelectorAll('#swCategoryPills .sw-category-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        dialog
          .querySelectorAll('#swCategoryPills .sw-category-pill')
          .forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        activeConnectorCategory = pill.dataset.cat || 'All';
        refreshConnectorsGrid();
      });
    });

    dialog.querySelector('#swShowOnlyConnectedBtn')?.addEventListener('click', () => {
      dialog
        .querySelectorAll('#swCategoryPills .sw-category-pill')
        .forEach((p) => p.classList.remove('active'));
      const connPill = dialog.querySelector('#swCategoryPills .sw-pill-connected');
      if (connPill) connPill.classList.add('active');
      activeConnectorCategory = 'Connected';
      refreshConnectorsGrid();
    });

    document.querySelectorAll('[data-v="settings"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        openStylesWindow();
      });
    });
  }

  function updateSettingsSave() {
    const save = dialog.querySelector('#swSaveBtn');
    const gatewayOpen = activeTab === 'provider' && dialog.querySelector('#swGateway').open;
    save.hidden = !gatewayOpen && activeTab !== 'runtime';
    if (!save.hidden) {
      save.querySelector('span').textContent = gatewayOpen ? 'Save gateway settings' : 'Save check-ins';
    }
  }

  function switchTab(tabId) {
    if (!dialog.querySelector(`#swTab-${tabId}`)) tabId = 'general';
    const changed = activeTab !== tabId;
    activeTab = tabId;
    if (changed) dialog.querySelector('#swFeedback').textContent = '';
    dialog.querySelector('#swCategory').value = tabId;
    dialog.querySelectorAll('.sw-nav-tab').forEach((btn) => {
      const selected = btn.dataset.tab === tabId;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    });

    dialog.querySelectorAll('.sw-pane').forEach((pane) => {
      pane.hidden = pane.id !== `swPane${tabId.charAt(0).toUpperCase() + tabId.slice(1)}`;
    });
    if (changed) dialog.querySelector('.sw-body').scrollTop = 0;
    updateSettingsSave();
    if (tabId === 'provider')
      window.SisModelSwitcher?.mountInSettings(dialog.querySelector('#swModelProfiles'));
    if (tabId === 'runtime')
      window.SupergenceAccess?.mount(dialog.querySelector('#swAccessControls'));
    if (tabId === 'connectors') loadConnectors();
  }

  function selectTheme(themeVal) {
    dialog.querySelectorAll('.sw-theme-btn').forEach((btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.themeVal === themeVal));
    });
    document.body.dataset.theme = themeVal;
    localStorage.setItem('sis-ui-theme', themeVal);
    const selectEl = document.getElementById('shellThemePreference');
    if (selectEl) selectEl.value = themeVal;
  }

  function selectFont(fontVal) {
    dialog.querySelectorAll('[data-font-val]').forEach((btn) => {
      const isSelected = btn.dataset.fontVal === fontVal;
      btn.setAttribute('aria-checked', String(isSelected));
      btn.style.borderColor = isSelected ? 'var(--shell-accent)' : 'var(--shell-border)';
      btn.style.background = isSelected
        ? 'color-mix(in srgb, var(--shell-accent) 12%, var(--shell-surface))'
        : 'var(--shell-surface)';
    });
    document.body.dataset.font = fontVal;
    localStorage.setItem('sis-ui-font', fontVal);
  }

  async function loadSettings() {
    mount();
    cachedSettings = null;
    savedProactive = null;

    const storedTheme = localStorage.getItem('sis-ui-theme');
    selectTheme(
      ['obsidian', 'warm', 'midnight', 'cyber'].includes(storedTheme) ? storedTheme : 'warm',
    );

    const storedFont = localStorage.getItem('sis-ui-font') || 'editorial';
    selectFont(storedFont);

    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        cachedSettings = data;

        if (data.provider) {
          const baseUrlEl = dialog.querySelector('#swBaseUrl');
          const modelEl = dialog.querySelector('#swDefaultModel');
          const fallbackEl = dialog.querySelector('#swFallbackModel');
          if (baseUrlEl) baseUrlEl.value = data.provider.baseURL || '';
          if (modelEl) modelEl.value = data.provider.defaultModel || '';
          if (fallbackEl) fallbackEl.value = data.provider.fallbackModel || '';
        }

        if (data.paths) {
          const wsPathEl = dialog.querySelector('#swPathWorkspace');
          const chatsPathEl = dialog.querySelector('#swPathChats');
          const dataPathEl = dialog.querySelector('#swPathData');
          const projPathEl = dialog.querySelector('#swPathProject');
          if (wsPathEl) wsPathEl.textContent = data.paths.workspaceDir || 'workspace/';
          if (chatsPathEl)
            chatsPathEl.textContent = data.paths.chatsWorkspaceDir || 'workspace/chats/';
          if (dataPathEl) dataPathEl.textContent = data.paths.dataDir || 'data/';
          if (projPathEl) projPathEl.textContent = data.paths.projectRoot || '-';

          if (data.paths.osPaths) {
            const descD = dialog.querySelector('#swFolderDescDesktop');
            const descDoc = dialog.querySelector('#swFolderDescDocuments');
            const descDl = dialog.querySelector('#swFolderDescDownloads');
            if (descD) descD.textContent = data.paths.osPaths.desktop || '-';
            if (descDoc) descDoc.textContent = data.paths.osPaths.documents || '-';
            if (descDl) descDl.textContent = data.paths.osPaths.downloads || '-';
          }
        }

        if (data.system) {
          const portEl = dialog.querySelector('#swSysPort');
          const nodeEl = dialog.querySelector('#swSysNode');
          const platEl = dialog.querySelector('#swSysPlatform');
          const memEl = dialog.querySelector('#swSysMemory');
          const uptimeEl = dialog.querySelector('#swSysUptime');
          if (portEl) portEl.textContent = String(data.provider?.port || 3001);
          if (nodeEl) nodeEl.textContent = data.system.nodeVersion || 'Unavailable';
          if (platEl)
            platEl.textContent = `${data.system.platform || '-'} (${data.system.arch || '-'})`;
          if (memEl)
            memEl.textContent = `RSS: ${data.system.memory?.rssMb || 0} MB · Heap: ${data.system.memory?.heapMb || 0} MB`;
          if (uptimeEl) {
            const sec = data.system.uptime || 0;
            const h = Math.floor(sec / 3600);
            const m = Math.floor((sec % 3600) / 60);
            const s = sec % 60;
            uptimeEl.textContent = `${h}h ${m}m ${s}s`;
          }
        }
      }
    } catch (_) {}

    try {
      await refreshInstalledInstances();
    } catch (_) {}

    try {
      const resP = await fetch('/api/proactive-suggestions');
      if (resP.ok) {
        const pData = await resP.json();
        if (pData?.settings) {
          savedProactive = pData.settings;
          dialog.querySelector('#swReviewPage').value = savedProactive.pageUrl || '';
          const enEl = dialog.querySelector('#swProactiveEnabled');
          const intEl = dialog.querySelector('#swProactiveInterval');
          const actEl = dialog.querySelector('#swProactiveActivity');
          if (enEl) enEl.checked = Boolean(pData.settings.enabled);
          if (intEl) intEl.value = String(pData.settings.intervalMinutes || 90);
          if (actEl) actEl.checked = Boolean(pData.settings.activity);

          if (Array.isArray(pData.settings.folders)) {
            dialog
              .querySelectorAll('#swProactiveFoldersList input[type="checkbox"]')
              .forEach((chk) => {
                chk.checked = pData.settings.folders.includes(chk.dataset.folder);
              });
          }
        }
      }
    } catch (_) {}
    const unavailable = [
      !cachedSettings && 'Provider and system settings',
      !savedProactive && 'Proactive scan settings',
    ].filter(Boolean);
    dialog.querySelector('#swFeedback').textContent = unavailable.length
      ? `${unavailable.join(' and ')} unavailable.`
      : '';
  }

  async function detectModelsInSettings() {
    const badge = dialog.querySelector('#swTestBadge');
    const detectBtn = dialog.querySelector('#swDetectModelsBtn');
    const row = dialog.querySelector('#swDetectedModelsRow');
    const select = dialog.querySelector('#swDetectedModelsSelect');
    const baseUrl = dialog.querySelector('#swBaseUrl')?.value.trim();
    const apiKey = dialog.querySelector('#swApiKey')?.value.trim();
    const currentModel = dialog.querySelector('#swDefaultModel')?.value.trim();

    if (!baseUrl) {
      if (badge) {
        badge.style.display = 'inline-flex';
        badge.dataset.status = 'error';
        badge.textContent = 'Enter Base URL first';
      }
      return;
    }

    if (detectBtn) detectBtn.disabled = true;
    if (badge) {
      badge.style.display = 'inline-flex';
      badge.dataset.status = 'testing';
      badge.textContent = 'Detecting models...';
    }

    try {
      const res = await fetch('/api/provider/detect-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseURL: baseUrl, apiKey }),
      });
      const data = await res.json();
      const models = Array.isArray(data.models) ? data.models : [];
      if (select && row) {
        select.innerHTML = '';
        const list = models.length ? models : currentModel ? [currentModel] : [];
        for (const m of list) {
          const opt = document.createElement('option');
          opt.value = m;
          opt.textContent = m;
          if (m === currentModel) opt.selected = true;
          select.appendChild(opt);
        }
        row.hidden = list.length === 0;
        if (models.length && !currentModel) {
          dialog.querySelector('#swDefaultModel').value = models[0];
        }
      }
      if (badge) {
        badge.dataset.status = models.length ? 'online' : 'testing';
        badge.textContent = models.length
          ? `Detected ${models.length} model${models.length === 1 ? '' : 's'}`
          : 'No models auto-detected — enter Default Model ID manually';
      }
    } catch (err) {
      if (badge) {
        badge.dataset.status = 'error';
        badge.textContent = err.message || 'Model detection failed';
      }
    } finally {
      if (detectBtn) detectBtn.disabled = false;
    }
  }

  async function testConnection() {
    const badge = dialog.querySelector('#swTestBadge');
    const testBtn = dialog.querySelector('#swTestConnBtn');
    const baseUrl = dialog.querySelector('#swBaseUrl')?.value.trim();
    const apiKey = dialog.querySelector('#swApiKey')?.value.trim();
    const model = dialog.querySelector('#swDefaultModel')?.value.trim();

    if (!baseUrl) {
      if (badge) {
        badge.style.display = 'inline-flex';
        badge.dataset.status = 'error';
        badge.textContent = 'Base URL is required';
      }
      return;
    }

    if (testBtn) testBtn.disabled = true;
    if (badge) {
      badge.style.display = 'inline-flex';
      badge.dataset.status = 'testing';
      badge.textContent = 'Testing connection...';
    }

    try {
      const start = Date.now();
      const res = await fetch('/api/config/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseURL: baseUrl, apiKey, model: model || 'openai/gpt-4o-mini' }),
      });
      const data = await res.json();
      const latency = Date.now() - start;

      if (data.success) {
        badge.dataset.status = 'online';
        badge.textContent = `Connected (${latency} ms) · Model OK`;
      } else {
        badge.dataset.status = 'error';
        badge.textContent = data.error || 'Connection failed';
      }
    } catch (err) {
      badge.dataset.status = 'error';
      badge.textContent = err.message || 'Request failed';
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  }

  async function triggerProactiveCheck() {
    const feedback = dialog.querySelector('#swFeedback');
    const btn = dialog.querySelector('#swTriggerProactiveBtn');
    if (btn) btn.disabled = true;
    if (feedback) feedback.textContent = 'Running proactive scan over selected folders...';

    try {
      const res = await fetch('/api/proactive-suggestions/check', { method: 'POST' });
      const data = await res.json();
      if (feedback) {
        feedback.textContent = data.generatedCount
          ? `Scan complete: ${data.generatedCount} suggestion(s) found`
          : 'Scan complete: No pending action items';
      }
    } catch (err) {
      if (feedback) feedback.textContent = `Scan notice: ${err.message}`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadConnectors() {
    const badge = dialog.querySelector('#swConnectorStatusBadge');
    try {
      const statusRes = await fetch('/api/connectors/status');
      if (statusRes.ok) {
        const sData = await statusRes.json();
        connectorStatus = sData.status;
        const userInput = dialog.querySelector('#swComposioUser');
        if (userInput && connectorStatus?.userId) {
          userInput.value = connectorStatus.userId;
        }
        if (badge) {
          if (connectorStatus?.configured) {
            badge.dataset.status = 'online';
            badge.textContent = `Ready · ${connectorStatus.totalCatalogCount} apps available`;
          } else {
            badge.dataset.status = 'testing';
            badge.textContent = 'Add a Composio API key before connecting apps';
          }
        }
      }
      await refreshConnectorsGrid();
    } catch (err) {
      if (badge) {
        badge.dataset.status = 'error';
        badge.textContent = 'Failed to load connector status';
      }
    }
  }

  async function refreshConnectorsGrid() {
    const grid = dialog.querySelector('#swConnectorsGrid');
    const activeSection = dialog.querySelector('#swActiveConnectedBox');
    const activeCardsGrid = dialog.querySelector('#swActiveConnectedCards');
    const activeBadge = dialog.querySelector('#swActiveConnectedBadge');
    const countPill = dialog.querySelector('#swConnectedCountPill');
    if (!grid) return;
    grid.innerHTML =
      '<div style="color:var(--shell-muted); font-size:12px; padding:12px;">Loading connectors catalog...</div>';

    try {
      const url = `/api/connectors/catalog?category=${encodeURIComponent(activeConnectorCategory)}&search=${encodeURIComponent(connectorSearchQuery)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Catalog fetch failed');
      const data = await res.json();
      connectorCatalog = data.apps || [];

      // Calculate connected apps
      const connectedApps = (connectorCatalog || []).filter((app) => app.connected);
      if (countPill) countPill.textContent = String(connectedApps.length);

      // Render Active Connected Strip (when 1 or more apps are connected)
      if (activeSection && activeCardsGrid) {
        if (connectedApps.length > 0) {
          activeSection.style.display = 'flex';
          if (activeBadge) activeBadge.textContent = `${connectedApps.length} ACTIVE`;
          activeCardsGrid.innerHTML = '';
          connectedApps.forEach((cApp) => {
            const cCard = document.createElement('div');
            cCard.className = 'sw-connected-active-card';
            cCard.innerHTML = `
              <div class="sw-active-app-info">
                <span class="sw-active-check-circle" style="width:16px; height:16px;">
                  ${getSvg('check', 14)}
                </span>
                <div>
                  <div class="sw-active-app-name">${cApp.name}</div>
                  <div class="sw-active-app-meta">${cApp.toolCount} live tools &bull; ${cApp.category}</div>
                </div>
              </div>
              <div style="display:flex; gap:6px; align-items:center;">
                <span class="sg-brand-badge champagne">ACTIVE</span>
                <button type="button" class="sw-active-disconn-btn" data-slug="${cApp.slug}">
                  Disconnect
                </button>
              </div>
            `;
            cCard.querySelector('.sw-active-disconn-btn')?.addEventListener('click', async (e) => {
              e.stopPropagation();
              const btn = e.currentTarget;
              btn.disabled = true;
              btn.textContent = '...';
              try {
                const disconn = await fetch('/api/connectors/disconnect-app', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ slug: cApp.slug }),
                });
                const disconnData = await disconn.json().catch(() => ({}));
                if (!disconn.ok || disconnData.success === false) {
                  throw new Error(disconnData.error || 'Could not disconnect this app.');
                }
                await loadConnectors();
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Disconnect';
                alert(err.message || 'Could not disconnect this app.');
              }
            });
            activeCardsGrid.appendChild(cCard);
          });
        } else {
          activeSection.style.display = 'none';
        }
      }

      if (!connectorCatalog.length) {
        grid.innerHTML = `<div style="color:var(--shell-muted); font-size:12px; padding:16px;">${activeConnectorCategory === 'Connected' ? 'No apps are signed in yet. Add a Composio API key, then choose Connect and finish sign-in.' : 'No connectors matching your search.'}</div>`;
        return;
      }

      grid.innerHTML = '';
      connectorCatalog.forEach((app) => {
        const card = document.createElement('div');
        card.className = `sw-connector-card ${app.connected ? 'connected' : ''}`;
        card.innerHTML = `
          <div class="sw-connector-card-header">
            <h4 class="sw-connector-card-title">
              <span>${app.name}</span>
            </h4>
            ${
              app.connected
                ? `<span class="sw-card-connected-tag">${getSvg('check', 14)}Connected</span>`
                : `<span class="sw-connector-card-badge ${app.badge ? 'popular' : ''}">${app.badge || app.category}</span>`
            }
          </div>
          <p class="sw-connector-card-desc">${app.description}</p>
          <div class="sw-connector-card-footer">
            <span class="sw-connector-card-count">${app.toolCount} tools</span>
            <button type="button" class="sw-connector-btn ${app.connected ? 'connected' : ''}" data-slug="${app.slug}">
              ${app.connected ? `${getSvg('check', 14)}Connected` : app.signInStarted ? 'Finish sign-in' : 'Connect'}
            </button>
          </div>
        `;

        const btn = card.querySelector('.sw-connector-btn');
        btn.addEventListener('click', async () => {
          const isConnected = app.connected;
          btn.disabled = true;
          btn.textContent = isConnected ? 'Disconnecting...' : 'Connecting...';
          try {
            const endpoint = isConnected
              ? '/api/connectors/disconnect-app'
              : '/api/connectors/connect-app';
            const postRes = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ slug: app.slug }),
            });
            const postData = await postRes.json();
            if (postData.success) {
              if (postData.redirectUrl) {
                const popup = window.open(postData.redirectUrl, 'ComposioAuth', 'width=600,height=720');
                if (!popup) alert('Allow pop-ups to finish signing in to this app.');
              }
              await loadConnectors();
            } else {
              alert(postData.error || 'Connection update failed.');
              btn.disabled = false;
              btn.innerHTML = isConnected ? `${getSvg('check', 14)}Connected` : 'Connect';
            }
          } catch (e) {
            alert(e.message || 'Request failed.');
            btn.disabled = false;
            btn.innerHTML = isConnected ? `${getSvg('check', 14)}Connected` : 'Connect';
          }
        });

        grid.appendChild(card);
      });
    } catch (err) {
      grid.innerHTML = `<div style="color:#ef4444; font-size:12px; padding:12px;">Error loading catalog: ${err.message}</div>`;
    }
  }

  async function saveSettings() {
    if (loading) return;
    const saveBtn = dialog.querySelector('#swSaveBtn');
    const feedback = dialog.querySelector('#swFeedback');
    if (
      (activeTab === 'provider' && !cachedSettings?.provider) ||
      (activeTab === 'runtime' && !savedProactive)
    ) {
      feedback.textContent = 'These settings are unavailable. Reopen Settings to retry.';
      return;
    }
    if (saveBtn) saveBtn.disabled = true;
    if (feedback) feedback.textContent = 'Applying settings...';

    const baseUrl = dialog.querySelector('#swBaseUrl')?.value.trim();
    const apiKey = dialog.querySelector('#swApiKey')?.value.trim();
    const defaultModel = dialog.querySelector('#swDefaultModel')?.value.trim();
    const fallbackModel = dialog.querySelector('#swFallbackModel')?.value.trim();

    const selectedFolders = [];
    dialog.querySelectorAll('#swProactiveFoldersList input[type="checkbox"]').forEach((chk) => {
      if (chk.checked && chk.dataset.folder) selectedFolders.push(chk.dataset.folder);
    });

    const proactiveEnabled = dialog.querySelector('#swProactiveEnabled')?.checked ?? true;
    const proactiveInterval = parseInt(
      dialog.querySelector('#swProactiveInterval')?.value || '90',
      10,
    );
    const proactiveActivity = dialog.querySelector('#swProactiveActivity')?.checked ?? true;
    const provider = cachedSettings?.provider;
    const providerChanged =
      activeTab === 'provider' && provider &&
      (Boolean(apiKey) ||
        baseUrl !== (provider.baseURL || '') ||
        defaultModel !== (provider.defaultModel || '') ||
        fallbackModel !== (provider.fallbackModel || ''));
    const proactive = {
      enabled: proactiveEnabled,
      pageUrl: dialog.querySelector('#swReviewPage').value.trim(),
      intervalMinutes: proactiveInterval,
      activity: proactiveActivity,
      folders: selectedFolders,
    };
    const proactiveChanged =
      activeTab === 'runtime' && savedProactive &&
      (proactive.enabled !== Boolean(savedProactive.enabled) ||
        proactive.pageUrl !== (savedProactive.pageUrl || '') ||
        proactive.activity !== Boolean(savedProactive.activity) ||
        proactive.intervalMinutes !== Number(savedProactive.intervalMinutes) ||
        [...proactive.folders].sort().join(',') !==
          [...(savedProactive.folders || [])].sort().join(','));

    try {
      if (providerChanged) {
        const response = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseURL: baseUrl,
            apiKey: apiKey || undefined,
            defaultModel,
            fallbackModel,
          }),
        });
        const result = await response.json();
        if (!response.ok || !result.success)
          throw new Error(result.error || 'Provider settings could not be saved.');
        cachedSettings.provider = result.provider;
        dialog.querySelector('#swApiKey').value = '';
        void window.SisModelSwitcher?.refresh();
      }
      if (proactiveChanged) {
        const response = await fetch('/api/proactive-suggestions/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(proactive),
        });
        const result = await response.json();
        if (!response.ok || result.success === false)
          throw new Error(result.error || 'Proactive settings could not be saved.');
        savedProactive = result.settings || proactive;
      }
      if (feedback)
        feedback.textContent =
          providerChanged || proactiveChanged ? 'Changes saved.' : 'No changes to save.';
    } catch (err) {
      if (feedback) feedback.textContent = `Error saving settings: ${err.message}`;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  function openStylesWindow(tab = 'general') {
    mount();
    const wasOpen = dialog.open;
    if (!wasOpen) dialog.showModal();
    switchTab(tab);
    const mobile = dialog.querySelector('#swCategory');
    const target = mobile.getClientRects().length ? mobile : dialog.querySelector(`#swTab-${activeTab}`);
    (wasOpen ? target : dialog.querySelector(`#swHeading-${activeTab}`)).focus({ preventScroll: true });
    if (!wasOpen && !loading) {
      const save = dialog.querySelector('#swSaveBtn');
      loading = true;
      save.disabled = true;
      void loadSettings().finally(() => {
        loading = false;
        save.disabled = false;
      });
      void refreshAppUpdateStatus();
    }
  }

  function toggleStylesWindow(tab = 'styles') {
    mount();
    if (dialog.open) {
      dialog.close();
    } else {
      openStylesWindow(tab);
    }
  }

  window.openStylesWindow = openStylesWindow;
  window.toggleStylesWindow = toggleStylesWindow;

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === ',') {
      event.preventDefault();
      openStylesWindow();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
