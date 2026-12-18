function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function request(url, payload) {
  const response = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : {},
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(payload ? 180000 : 15000),
  });
  if (response.status === 404 && url.startsWith('/api/team-chat'))
    throw new Error('Restart Supergence to enable the updated Team chat.');
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Team chat is unavailable. Restart Supergence to load the update.');
  const data = await response.json();
  if (!response.ok || data.success === false)
    throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

const EMOJI_PALETTE = ['👍', '🚀', '🔥', '❤️', '💡', '👀', '🎉', '🧠'];

const KNOWN_MASCOTS = {
  'agent-cs': '/images/mascots/superbit.png',
  'superbit': '/images/mascots/superbit.png',
  'agent-cybernetics': '/images/mascots/superake.png',
  'superlink': '/images/mascots/superake.png',
  'agent-economics': '/images/mascots/superbold.png',
  'supergold': '/images/mascots/superbold.png',
  'agent-biology': '/images/mascots/superbit.png',
  'superbio': '/images/mascots/superbit.png',
  'agent-mathematics': '/images/mascots/superbold.png',
  'supermath': '/images/mascots/superbold.png',
  'agent-ee': '/images/mascots/supersion.png',
  'superspark': '/images/mascots/supersion.png',
  'agent-data-ai': '/images/mascots/supermull.png',
  'supermind': '/images/mascots/supermull.png',
  'agent-dialectics': '/images/mascots/supermull.png',
  'supersynth': '/images/mascots/supermull.png',
  'core-astra': '/images/silisleek/supergence-official.png',
  'supercraft': '/images/silisleek/supergence-official.png',
  'core-ada': '/images/mascots/superake.png',
  'superforge': '/images/mascots/superake.png',
  'core-hermes': '/images/mascots/superbold.png',
  'superlearn': '/images/mascots/superbold.png',
};

function getAgentMascotSrc(agentId, agentName, fallbackSrc) {
  if (fallbackSrc) return fallbackSrc;
  const profile = window.SupergenceProfiles?.get?.(agentId);
  if (profile?.mascotSrc) return profile.mascotSrc;
  const idLower = (agentId || '').toLowerCase();
  const nameLower = (agentName || '').toLowerCase();
  if (KNOWN_MASCOTS[idLower]) return KNOWN_MASCOTS[idLower];
  if (KNOWN_MASCOTS[nameLower]) return KNOWN_MASCOTS[nameLower];
  return '/images/mascots/superbit.png';
}

function escapeHtml(str) {
  if (!str) return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function renderFormattedContent(text) {
  if (!text) return '';
  const safe = escapeHtml(text);

  // Preserve pre/code blocks
  const codeBlocks = [];
  let processed = safe.replace(/```([a-zA-Z0-9_-]*)\s*([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre class="sg-code-block"><code data-lang="${lang || ''}">${code.trim()}</code></pre>`);
    return `__CODE_BLOCK_${idx}__`;
  });

  // Inline code
  processed = processed.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold & italic
  processed = processed.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  processed = processed.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');

  // Mention pills: @AgentName or @all
  processed = processed.replace(/@([A-Za-z0-9_-]+)/g, (_, name) => {
    return `<span class="sg-mention-pill" data-mention="${name}">@${name}</span>`;
  });

  // Restore code blocks
  processed = processed.replace(/__CODE_BLOCK_(\d+)__/g, (_, idx) => codeBlocks[Number(idx)] || '');

  // Convert newlines to <br> outside code blocks
  const parts = processed.split(/(<pre[\s\S]*?<\/pre>)/g);
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(/\n/g, '<br>');
  }
  return parts.join('');
}

export function mountTeamChat(root) {
  if (!root) return;
  root.innerHTML = `
    <header class="sg-team-heading">
      <div class="sg-team-heading-main">
        <h2>Team</h2>

      </div>
      <div class="sg-team-heading-actions">
        <button type="button" class="sg-team-add-btn" aria-label="Add specialized teammate" title="Add a teammate">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14"/>
          </svg>
          <span>Teammate</span>
        </button>
        <button type="button" class="sg-team-refresh" aria-label="Refresh team chat" title="Refresh team chat">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 7v5h-5M4 17v-5h5M6 9a7 7 0 0 1 12-2l2 5M18 15a7 7 0 0 1-12 2l-2-5"/>
          </svg>
        </button>
      </div>
    </header>

    <div class="sg-team-scope-switcher" role="tablist">
      <button type="button" class="sg-team-scope-btn" data-scope="all">All activity</button>
      <button type="button" class="sg-team-scope-btn active" data-scope="project">This project</button>
      <select class="sg-team-group" aria-label="Task team">
        <option value="">Project team</option><option>Marketing</option><option>Socials</option><option>Coding</option><option>Testing</option>
      </select>
    </div>

    <div class="sg-team-pills-bar" id="sgTeamPillsBar">
      <button type="button" class="sg-team-pill active" data-agent="all">All messages</button>
    </div>

    <div class="sg-team-status" role="status">Loading team messages…</div>
    <div class="sg-team-messages" role="log" aria-label="Team messages"></div>

    <form class="sg-team-compose-form">
      <div class="sg-card-composer-wrap workspace-composer-wrap sg-team-composer-wrap">
        <!-- Reply preview banner -->
        <div class="sg-reply-preview-bar" hidden>
          <div class="sg-reply-preview-info">
            <svg class="sg-reply-icon-svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 17 4 12 9 7"></polyline>
              <path d="M20 18v-2a4 4 0 0 0-4-4H4"></path>
            </svg>
            <span class="sg-reply-preview-text"></span>
          </div>
          <button type="button" class="sg-reply-cancel-btn" title="Cancel reply" aria-label="Cancel reply">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>

        <div class="sg-composer-lens-wash" aria-hidden="true"></div>
        <div class="sg-card-composer-capsule workspace-composer-inner sg-team-composer-inner">
          <!-- Context / Add Actions Button -->
          <button type="button" class="sg-composer-context-button sg-team-context-btn" id="sgTeamContextBtn" aria-label="Team actions" title="Team actions">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          </button>

          <!-- Textarea -->
          <label class="shell-sr-only" for="sgTeamTextarea">Message Supergence Team</label>
          <textarea
            id="sgTeamTextarea"
            class="sg-capsule-input workspace-textarea sg-team-textarea"
            aria-label="Team message"
            rows="1"
            maxlength="16000"
            placeholder="Give the team a task"
            required
          ></textarea>

          <!-- Chromatic Spectrum Circle Send Button -->
          <button type="submit" class="sg-composer-circle-send workspace-send-btn sg-team-send-btn" title="Send message" aria-label="Send message" disabled>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="9 10 4 15 9 20"></polyline>
              <path d="M20 4v7a4 4 0 0 1-4 4H4"></path>
            </svg>
          </button>

          <!-- Mention Autocomplete Popup -->
          <div class="sg-mention-autocomplete-popup" hidden></div>

          <!-- Team Context Quick Actions Menu -->
          <div class="sg-team-context-menu" id="sgTeamContextMenu" hidden>
            <button type="button" class="sg-team-context-item" data-action="new-specialist">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
              <span>Awaken New Teammate</span>
            </button>
            <button type="button" class="sg-team-context-item" data-action="broadcast">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              <span>Broadcast Directive</span>
            </button>
            <button type="button" class="sg-team-context-item" data-action="clear-draft">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              <span>Clear Draft</span>
            </button>
          </div>
        </div>

        <!-- Toolbar Underneath Capsule -->
        <div class="sg-composer-tools shell-composer-toolbar">
          <div class="shell-composer-leading">
            <!-- Luxury Recipient Pill Button -->
            <button type="button" class="sg-composer-model-pill composer-agent-select sg-team-recipient-pill" id="sgTeamRecipientPill" aria-haspopup="listbox" aria-expanded="false" title="Choose message recipient">
              <img class="sg-recipient-avatar" src="/images/mascots/superbit.png" alt="Recipient avatar" />
              <span class="sg-model-name-text sg-recipient-name">Whole Team</span>
              <svg class="sg-composer-model-chevron" aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m7 10 5 5 5-5"/>
              </svg>
            </button>
            <!-- Native select kept synchronized -->
            <select class="sg-recipient-native-select" aria-label="Team recipient" style="display:none;" required>
              <option value="all">Project team</option>
            </select>

            <!-- Recipient Selector Popover (Kokonut UI team-selector) -->
            <div class="sg-team-recipient-popup" id="sgTeamRecipientPopup" hidden>
              <div class="sg-recipient-popup-header">
                <span class="sg-recipient-popup-title">Direct Message Teammate</span>
                <span class="sg-recipient-popup-count" id="sgRecipientPopupCount"></span>
              </div>
              <div class="sg-recipient-popup-search-wrap">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                <input type="text" class="sg-recipient-popup-search" id="sgRecipientPopupSearch" placeholder="Filter specialists..." />
              </div>
              <div class="sg-recipient-popup-list" id="sgRecipientPopupList"></div>
            </div>
          </div>

          <div class="workspace-composer-actions">
            <!-- Modern Emoji Reaction Button -->
            <button type="button" class="shell-icon-button sg-team-emoji-btn" title="Insert emoji" aria-label="Insert emoji">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
                <line x1="9" y1="9" x2="9.01" y2="9"/>
                <line x1="15" y1="9" x2="15.01" y2="9"/>
              </svg>
            </button>

            <!-- Modern Dictate Button with Mic Meter -->
            <button type="button" class="shell-icon-button shell-dictate sg-team-dictate" title="Dictate a message" aria-label="Dictate message" aria-pressed="false">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" x2="12" y1="19" y2="22"/>
              </svg>
              <span class="sbt-mic-meter"><span class="sbt-mic-meter-fill"></span></span>
            </button>
          </div>
        </div>

        <!-- Modern Composer Hint -->
        <div class="shell-composer-hint sg-team-composer-hint">
          <span class="sg-team-hint-status">Enter to send</span>
          <span><kbd>Enter</kbd> to send <span class="shell-hint-divider">/</span> <kbd>Shift Enter</kbd> for a new line</span>
        </div>
      </div>
    </form>

    <dialog class="sg-create-agent-dialog" id="sgCreateAgentDialog">
      <form class="sg-create-agent-form">
        <h3>Awaken New Specialized Teammate</h3>
        <p>Pick a role or enter a task — we'll recommend a name and model. Teammates run on your base model or a chosen model.</p>
        <div class="sg-create-agent-field">
          <label>Quick Archetype</label>
          <div class="sg-agent-archetype-row" id="sgAgentArchetypes">
            <button type="button" class="sg-archetype-chip" data-archetype="researcher">Researcher</button>
            <button type="button" class="sg-archetype-chip" data-archetype="marketer">Marketer</button>
            <button type="button" class="sg-archetype-chip" data-archetype="mathematician">Mathematician</button>
            <button type="button" class="sg-archetype-chip" data-archetype="coder">Coder</button>
            <button type="button" class="sg-archetype-chip" data-archetype="funny_friend">Funny Friend</button>
          </div>
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentTask">Task &amp; Mission <span style="opacity:0.7;">(Required)</span></label>
          <input type="text" id="sgTeamNewAgentTask" name="task" placeholder="e.g. Researcher, Marketer, Mathematician, Coder, or Funny Friend" required maxlength="160" />
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentName">Agent Name <span class="sg-rec-badge" id="sgAgentNameRec"></span></label>
          <input type="text" id="sgTeamNewAgentName" name="name" placeholder="e.g. Superatlas" required maxlength="64" />
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentModel">Model <span class="sg-rec-badge" id="sgAgentModelRec">Recommended</span></label>
          <select id="sgTeamNewAgentModel" name="model">
            <option value="">Active Base Model (Recommended)</option>
          </select>
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentRole">Role &amp; Specialty</label>
          <input type="text" id="sgTeamNewAgentRole" name="role" placeholder="e.g. Deep Research &amp; Synthesis Lead" required maxlength="100" />
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentDomain">Domain</label>
          <input type="text" id="sgTeamNewAgentDomain" name="domain" placeholder="e.g. Research &amp; Strategy" maxlength="80" />
        </div>
        <div class="sg-create-agent-field">
          <label for="sgTeamNewAgentMascot">Mascot Profile Picture</label>
          <select id="sgTeamNewAgentMascot" name="mascot">
            <option value="superbit">Superbit (Green Robotic Mascot)</option>
            <option value="superake">Superake (Blue Explorer Mascot)</option>
            <option value="superbold">Superbold (Gold Visionary Mascot)</option>
            <option value="supersion">Supersion (Pink Quantum Mascot)</option>
            <option value="supermull">Supermull (Violet Neural Mascot)</option>
            <option value="sparky">Ignis Flame (Official Hologram)</option>
          </select>
        </div>
        <p class="sg-create-agent-error" hidden></p>
        <div class="sg-create-agent-actions">
          <button type="button" class="sg-create-agent-cancel">Cancel</button>
          <button type="submit" class="sg-create-agent-submit">Awaken Teammate</button>
        </div>
      </form>
    </dialog>`;

  const status = root.querySelector('.sg-team-status');
  const messages = root.querySelector('.sg-team-messages');
  const select = root.querySelector('.sg-recipient-native-select');
  const recipientAvatar = root.querySelector('.sg-recipient-avatar');
  const recipientPill = root.querySelector('#sgTeamRecipientPill');
  const recipientNameText = root.querySelector('.sg-recipient-name');
  const recipientPopup = root.querySelector('#sgTeamRecipientPopup');
  const recipientSearch = root.querySelector('#sgRecipientPopupSearch');
  const recipientList = root.querySelector('#sgRecipientPopupList');
  const recipientCount = root.querySelector('#sgRecipientPopupCount');
  const contextBtn = root.querySelector('#sgTeamContextBtn');
  const contextMenu = root.querySelector('#sgTeamContextMenu');
  const form = root.querySelector('.sg-team-compose-form');
  const input = root.querySelector('.sg-team-textarea');
  const submit = root.querySelector('.sg-team-send-btn');
  const pillsBar = root.querySelector('#sgTeamPillsBar');
  const scopeBtns = root.querySelectorAll('.sg-team-scope-btn');
  const replyBar = root.querySelector('.sg-reply-preview-bar');
  const replyText = root.querySelector('.sg-reply-preview-text');
  const replyCancel = root.querySelector('.sg-reply-cancel-btn');
  const mentionPopup = root.querySelector('.sg-mention-autocomplete-popup');
  const dictateBtn = root.querySelector('.sg-team-dictate');
  const emojiQuickBtn = root.querySelector('.sg-team-emoji-btn');
  const addTeammateBtn = root.querySelector('.sg-team-add-btn');
  const createDialog = root.querySelector('#sgCreateAgentDialog');
  const createForm = createDialog.querySelector('form');
  const createCancel = createDialog.querySelector('.sg-create-agent-cancel');

  let activeScope = 'project';
  const group = root.querySelector('.sg-team-group');
  const groupKey = (id) => 'sg_team_group_' + (id || 'team-global');
  group.addEventListener('change', () => {
    localStorage.setItem(groupKey(window.__activeWorkspaceConvId), group.value);
    root.querySelector('[data-scope=project]').click();
    thread = null;
    setReplyTarget(null);
    fingerprint = '';
    render();
    void refresh();
  });
  let activeAgentFilter = 'all';
  let project = null;
  let version = 0;
  let busy = false;
  let roster = [];
  let allMessages = [];
  const localErrors = [];
  let thread = null;
  let fingerprint = '';
  let activeReplyTarget = null;
  let editTarget = null;
  let draftBeforeEdit = '';
  let mentionQuery = null;
  let mentionSelectedIndex = 0;
  let speechRecognition = null;
  let isDictating = false;

  // Local reactions cache: Map<messageId, Map<emoji, { count, userReacted }>>
  const reactionsMap = new Map();

  function getMessageReactions(msg) {
    if (!reactionsMap.has(msg.id)) {
      const map = new Map();
      if (msg.reactions) {
        if (Array.isArray(msg.reactions)) {
          for (const r of msg.reactions) {
            map.set(r.emoji, { count: r.count || 1, userReacted: !!r.userReacted });
          }
        } else if (typeof msg.reactions === 'object') {
          for (const [emoji, val] of Object.entries(msg.reactions)) {
            const count = typeof val === 'number' ? val : (val.count || 1);
            const userReacted = typeof val === 'object' ? (val.userReacted || val.users?.includes?.('user')) : false;
            map.set(emoji, { count, userReacted: !!userReacted });
          }
        }
      }
      reactionsMap.set(msg.id, map);
    }
    return reactionsMap.get(msg.id);
  }

  async function handleToggleReaction(messageId, emoji) {
    const map = reactionsMap.get(messageId) || new Map();
    const current = map.get(emoji) || { count: 0, userReacted: false };
    if (current.userReacted) {
      current.count = Math.max(0, current.count - 1);
      current.userReacted = false;
      if (current.count === 0) map.delete(emoji);
    } else {
      current.count += 1;
      current.userReacted = true;
      map.set(emoji, current);
    }
    reactionsMap.set(messageId, map);

    const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(messageId) : messageId;
    const docks = messages.querySelectorAll(`.sg-bubble-reactions[data-message-id="${escapedId}"]`);
    docks.forEach((dock) => renderReactionsDock(dock, messageId));

    try {
      const id = window.__activeWorkspaceConvId || '';
      const convId = activeScope === 'project' && id ? id : (id || 'team-global');
      await request('/api/team-chat/reactions', {
        messageId,
        emoji,
        conversationId: convId,
      });
    } catch (error) {
      if (current.userReacted) {
        current.count = Math.max(0, current.count - 1);
        current.userReacted = false;
        if (current.count === 0) map.delete(emoji);
      } else {
        current.count += 1;
        current.userReacted = true;
        map.set(emoji, current);
      }
      docks.forEach((dock) => renderReactionsDock(dock, messageId));
      status.textContent = `Could not save reaction: ${error.message}`;
      status.dataset.error = 'true';
    }
  }

  function renderReactionsDock(dockEl, messageId) {
    dockEl.replaceChildren();
    const map = reactionsMap.get(messageId) || new Map();
    const entries = [...map.entries()].filter(([_, v]) => v.count > 0);

    for (const [emoji, data] of entries) {
      const capsule = document.createElement('div');
      capsule.className = `sg-reaction-capsule ${data.userReacted ? 'active' : ''}`;
      capsule.role = 'button';
      capsule.tabIndex = 0;
      capsule.title = `${data.count} reaction${data.count === 1 ? '' : 's'}`;
      capsule.innerHTML = `<span class="sg-reaction-emojis">${emoji}</span><span class="sg-reaction-count">${data.count}</span>`;
      capsule.addEventListener('click', (e) => {
        e.stopPropagation();
        void handleToggleReaction(messageId, emoji);
      });
      dockEl.appendChild(capsule);
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'sg-reaction-trigger';
    trigger.title = 'Add reaction';
    trigger.setAttribute('aria-label', 'Add reaction');
    trigger.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const existing = dockEl.querySelector('.sg-reaction-picker');
      if (existing) {
        existing.remove();
        return;
      }
      document.querySelectorAll('.sg-reaction-picker').forEach((p) => p.remove());

      const picker = document.createElement('div');
      picker.className = 'sg-reaction-picker';
      EMOJI_PALETTE.forEach((emoji) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sg-reaction-picker-btn';
        btn.textContent = emoji;
        btn.title = `React with ${emoji}`;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          picker.remove();
          void handleToggleReaction(messageId, emoji);
        });
        picker.appendChild(btn);
      });
      dockEl.appendChild(picker);

      const onDocClick = (ev) => {
        if (!picker.contains(ev.target) && ev.target !== trigger) {
          picker.remove();
          document.removeEventListener('click', onDocClick);
        }
      };
      setTimeout(() => document.addEventListener('click', onDocClick), 10);
    });

    dockEl.appendChild(trigger);
  }

  // Wire scope tabs (All Team Activity vs Current Project)
  scopeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      scopeBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeScope = btn.dataset.scope || 'all';
      fingerprint = '';
      render();
    });
  });

  let pillsStructureKey = '';

  function updateAgentPills() {
    if (!pillsBar) return;
    const currentList = activeScope === 'project' ? (thread?.messages || []) : allMessages;
    const counts = {};
    for (const msg of currentList) {
      if (msg.senderId) counts[msg.senderId] = (counts[msg.senderId] || 0) + 1;
      if (msg.targetAgentId && msg.targetAgentId !== 'all' && msg.targetAgentId !== 'team') {
        counts[msg.targetAgentId] = (counts[msg.targetAgentId] || 0) + 1;
      }
    }

    const visibleAgents = roster.filter((agent) => {
      const count = counts[agent.id] || 0;
      return !(count === 0 && activeScope === 'project');
    });

    const nextStructureKey = visibleAgents.map((a) => `${a.id}:${a.name || a.id}`).join('|');

    if (nextStructureKey !== pillsStructureKey) {
      pillsStructureKey = nextStructureKey;
      pillsBar.replaceChildren();
      const allText = `All messages (${currentList.length})`;
      const allBtn = element(
        'button',
        `sg-team-pill ${activeAgentFilter === 'all' ? 'active' : ''}`,
        allText,
      );
      allBtn.type = 'button';
      allBtn.dataset.agent = 'all';
      allBtn.dataset.pillText = allText;
      allBtn.addEventListener('click', () => {
        activeAgentFilter = 'all';
        updateAgentPills();
        render();
      });
      pillsBar.append(allBtn);

      visibleAgents.forEach((agent) => {
        const count = counts[agent.id] || 0;
        const pillText = `${agent.name || agent.id} ${count ? `(${count})` : ''}`;
        const pill = element(
          'button',
          `sg-team-pill ${activeAgentFilter === agent.id ? 'active' : ''}`,
        );
        pill.type = 'button';
        pill.dataset.agent = agent.id;
        pill.dataset.pillText = pillText;

        const mascotSrc = getAgentMascotSrc(agent.id, agent.name, agent.mascotSrc);
        const img = document.createElement('img');
        img.className = 'sg-team-pill-avatar';
        img.src = mascotSrc;
        img.alt = '';

        const span = document.createElement('span');
        span.textContent = pillText;

        pill.append(img, span);
        pill.addEventListener('click', () => {
          activeAgentFilter = agent.id;
          updateAgentPills();
          render();
        });
        pillsBar.append(pill);
      });
      return;
    }

    const pills = pillsBar.querySelectorAll('.sg-team-pill');
    pills.forEach((pill) => {
      const agentId = pill.dataset.agent;
      pill.classList.toggle('active', activeAgentFilter === agentId);
      if (agentId === 'all') {
        const nextText = `All messages (${currentList.length})`;
        if (pill.dataset.pillText !== nextText) {
          pill.dataset.pillText = nextText;
          pill.textContent = nextText;
        }
      } else {
        const agent = visibleAgents.find((a) => a.id === agentId);
        if (agent) {
          const count = counts[agent.id] || 0;
          const nextText = `${agent.name || agent.id} ${count ? `(${count})` : ''}`;
          const span = pill.querySelector('span');
          if (span && pill.dataset.pillText !== nextText) {
            pill.dataset.pillText = nextText;
            span.textContent = nextText;
          }
        }
      }
    });
  }

  function formatTime(isoString) {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (_) {
      return '';
    }
  }

  function setReplyTarget(target) {
    if (!target && editTarget) {
      editTarget = null;
      input.value = draftBeforeEdit;
      syncComposerState();
    }
    if (target && editTarget) setReplyTarget(null);
    activeReplyTarget = target;
    if (target) {
      replyText.innerHTML = `Replying to <strong>@${escapeHtml(target.senderName)}</strong>: "${escapeHtml(target.snippet)}"`;
      replyBar.hidden = false;
      input.focus();
    } else {
      replyBar.hidden = true;
      replyText.textContent = '';
    }
  }

  replyCancel.addEventListener('click', () => {
    setReplyTarget(null);
  });

  function scrollToMessage(msgId) {
    if (!msgId) return;
    const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(msgId) : msgId;
    const el = messages.querySelector(`[data-message-id="${escapedId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.animate(
        [
          { outline: '2px solid rgba(139, 92, 246, 0.8)', backgroundColor: 'rgba(139, 92, 246, 0.15)' },
          { outline: '2px solid transparent', backgroundColor: 'transparent' },
        ],
        { duration: 1600, easing: 'ease-out' },
      );
    }
  }

  function syncComposerState() {
    const hasText = Boolean(input.value.trim());
    const locked = busy || thread?.status === 'replying';
    submit.disabled = locked || (!select.value && !editTarget && !activeReplyTarget) || !hasText;
    submit.classList.toggle('is-ready', hasText && !locked);
  }

  function render() {
    const scopeErrors = localErrors.filter((message) =>
      activeScope !== 'project' ||
      (message.projectId === (window.__activeWorkspaceConvId || 'team-global') && message.group === group.value),
    );
    const listToDisplay = [...(activeScope === 'project' ? (thread?.messages || []) : allMessages), ...scopeErrors]
      .sort((first, second) => String(first.createdAt).localeCompare(String(second.createdAt)));
    if (activeScope === 'project' && ['error', 'interrupted'].includes(thread?.status) &&
        thread.error && thread.messages.at(-1)?.provenance !== 'reply-error') {
      listToDisplay.push({
        id: `${thread.id}-error-${thread.updatedAt}`,
        targetAgentId: thread.replyingAgentId,
        content: thread.error,
        provenance: 'reply-error',
      });
    }
    const filtered =
      activeAgentFilter === 'all'
        ? listToDisplay
        : listToDisplay.filter(
            (m) => m.senderId === activeAgentFilter || m.targetAgentId === activeAgentFilter,
          );

    const nextStatusText = thread?.status === 'replying'
      ? 'Teammate working…'
      : activeScope === 'project' ? '' : 'Activity across projects';
    if (status.dataset.statusText !== nextStatusText) {
      status.dataset.statusText = nextStatusText;
      status.textContent = nextStatusText;
    }
    status.dataset.error = 'false';
    syncComposerState();

    const next = JSON.stringify([
      activeScope,
      activeAgentFilter,
      thread?.id,
      thread?.status,
      thread?.replyingAgentId,
      filtered.length,
      filtered.at(-1)?.id,
      filtered.at(-1)?.content,
      filtered.at(-1)?.replyTo,
      filtered.map((message) => message.editedAt),
    ]);

    if (next === fingerprint) {
      const draft = messages.querySelector('.sg-team-working .sg-team-message-text');
      if (draft && thread?.streamingReply && draft.dataset.draft !== thread.streamingReply) {
        const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 60;
        draft.dataset.draft = thread.streamingReply;
        draft.innerHTML = renderFormattedContent(thread.streamingReply);
        if (atBottom) messages.scrollTop = messages.scrollHeight;
      }
      return;
    }
    fingerprint = next;

    const previousScroll = messages.scrollTop;
    const isAtBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 60;
    messages.replaceChildren();

    if (!filtered.length) {
      const emptyNote =
        activeScope === 'project'
          ? 'Give this team a task to start its conversation.'
          : 'Team messages will appear here.';
      messages.append(element('p', 'sg-team-empty', emptyNote));
    }

    for (const message of filtered) {
      if (message.provenance === 'reply-error') {
        const notice = element('article', 'sg-team-message sis-turn-error-banner');
        notice.dataset.messageId = message.id;
        notice.setAttribute('role', 'alert');
        const detail = element('div', 'sis-turn-error-content');
        detail.append(
          element('div', 'sis-turn-error-title', message.failedAgentName ? `${message.failedAgentName} could not finish` : 'Team message interrupted'),
          element('div', 'sis-turn-error-desc', message.content),
        );
        notice.append(detail);
        messages.append(notice);
        continue;
      }
      getMessageReactions(message);
      const isUser = message.senderId === 'user';
      const targetAgent = roster.find((a) => a.id === message.targetAgentId);
      const senderAgent = roster.find((a) => a.id === message.senderId);
      const senderName =
        message.senderName ||
        senderAgent?.name ||
        (isUser ? 'You' : 'Supergence');
      const targetName =
        message.targetAgentId === 'all' || message.targetAgentId === 'team' || !message.targetAgentId
          ? 'Whole Team'
          : targetAgent?.name || message.targetAgentId;
      const roleText = senderAgent?.role || senderAgent?.specialtyName || 'Domain Specialist';
      const mascotSrc = getAgentMascotSrc(message.senderId, senderName, senderAgent?.mascotSrc);

      // Reply-to reference resolution
      let repliedMsg = null;
      if (message.replyTo) {
        repliedMsg =
          listToDisplay.find((m) => m.id === message.replyTo) ||
          allMessages.find((m) => m.id === message.replyTo);
      }

      if (isUser) {
        // User Pill Bubble
        const wrap = element('article', 'sg-team-message user-query-pill-wrap sg-team-user-wrap');
        wrap.dataset.messageId = message.id;

        const bubble = element('div', 'user-query-pill sg-team-user-bubble');

        const header = element('div', 'sg-bubble-header sg-user-bubble-header');
        const meta = element('div', 'sg-bubble-sender-meta');
        meta.append(
          element('span', 'sg-user-avatar-badge', 'You'),
          element('span', 'sg-team-target-badge', `→ ${targetName}`),
        );

        const actions = element('div', 'sg-bubble-header-actions');
        if (message.createdAt) {
          actions.append(element('span', 'sg-team-time', formatTime(message.createdAt)));
        }
        const replyBtn = element('button', 'sg-bubble-action-btn sg-reply-btn', '↩ Reply');
        replyBtn.type = 'button';
        replyBtn.title = 'Reply to this message';
        replyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          setReplyTarget({
            messageId: message.id,
            senderName: 'You',
            snippet: (message.content || '').slice(0, 70),
          });
        });
        if (!message.id.startsWith('opt-')) {
          actions.append(replyBtn);
          const edit = element('button', 'sg-bubble-action-btn', 'Edit');
          edit.type = 'button';
          edit.setAttribute('aria-label', 'Edit your message');
          edit.addEventListener('click', () => {
            if (!editTarget) draftBeforeEdit = input.value;
            editTarget = message.id;
            activeReplyTarget = null;
            input.value = message.content;
            replyText.textContent = 'Editing your message';
            replyBar.hidden = false;
            input.focus();
            syncComposerState();
          });
          actions.append(edit);
        }
        if (message.editedAt) actions.append(element('span', 'sg-team-time', 'Edited'));
        header.append(meta, actions);
        bubble.append(header);

        // Quoted reply preview if message has replyTo
        if (repliedMsg || message.replyTo) {
          const repliedSender = repliedMsg?.senderName || 'Teammate';
          const repliedSnippet = repliedMsg?.content ? repliedMsg.content.slice(0, 80) : 'Original message';
          const quote = element('div', 'sg-reply-quote');
          quote.append(
            element('span', 'sg-reply-quote-sender', `↩ Replying to @${repliedSender}`),
            element('span', 'sg-reply-quote-text', `"${repliedSnippet}"`),
          );
          if (repliedMsg?.id) {
            quote.addEventListener('click', () => scrollToMessage(repliedMsg.id));
          }
          bubble.append(quote);
        }

        const textDiv = element('div', 'sg-team-message-text');
        textDiv.innerHTML = renderFormattedContent(message.content || '');
        bubble.append(textDiv);

        const dock = element('div', 'sg-bubble-reactions');
        dock.dataset.turnRole = 'user';
        dock.dataset.messageId = message.id;
        renderReactionsDock(dock, message.id);
        bubble.append(dock);

        wrap.append(bubble);
        messages.append(wrap);
      } else {
        // Agent Response Bubble
        const card = element('article', 'sg-team-message response-synthesis-card sg-team-bubble');
        card.dataset.messageId = message.id;
        card.dataset.agentId = message.senderId;

        // Perched avatar badge with mascot photo
        const avatarBadge = element('div', 'sg-bubble-avatar-badge');
        avatarBadge.setAttribute('aria-label', `${senderName} Avatar`);
        avatarBadge.title = senderName;

        const img = document.createElement('img');
        img.className = 'sg-agent-pfp';
        img.src = mascotSrc;
        img.alt = senderName;
        img.onerror = () => {
          img.style.display = 'none';
          const fallback = avatarBadge.querySelector('.sg-avatar-fallback-icon');
          if (fallback) fallback.style.display = 'block';
        };

        const fallbackSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        fallbackSvg.setAttribute('class', 'sg-avatar-fallback-icon');
        fallbackSvg.setAttribute('viewBox', '0 0 24 24');
        fallbackSvg.setAttribute('fill', 'none');
        fallbackSvg.setAttribute('stroke', 'currentColor');
        fallbackSvg.setAttribute('stroke-width', '2');
        fallbackSvg.style.display = 'none';
        fallbackSvg.innerHTML = '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>';

        avatarBadge.append(img, fallbackSvg);
        card.append(avatarBadge);

        // Header with agent name, status dot, role badge, target badge, and timestamp
        const header = element('div', 'response-agent-header sg-team-agent-header');
        const meta = element('div', 'sg-bubble-sender-meta');
        meta.append(
          element('span', 'resp-agent-indicator online'),
          element('strong', 'resp-agent-name', senderName),
          element('span', 'sg-agent-role-badge', roleText),
          element('span', 'sg-team-target-badge', `→ ${targetName}`),
        );

        const actions = element('div', 'sg-bubble-header-actions');
        if (message.createdAt) {
          actions.append(element('span', 'sg-team-time', formatTime(message.createdAt)));
        }
        const replyBtn = element('button', 'sg-bubble-action-btn sg-reply-btn', '↩ Reply');
        replyBtn.type = 'button';
        replyBtn.title = `Reply to @${senderName}`;
        replyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          setReplyTarget({
            messageId: message.id,
            senderName,
            snippet: (message.content || '').slice(0, 70),
          });
        });
        if (message.threadId !== 'team-stream') actions.append(replyBtn);
        if (message.editedAt) actions.append(element('span', 'sg-team-time', 'Edited'));
        header.append(meta, actions);
        card.append(header);

        // Quoted reply preview if message has replyTo
        if (repliedMsg || message.replyTo) {
          const repliedSender = repliedMsg?.senderName || 'Teammate';
          const repliedSnippet = repliedMsg?.content ? repliedMsg.content.slice(0, 80) : 'Original message';
          const quote = element('div', 'sg-reply-quote');
          quote.append(
            element('span', 'sg-reply-quote-sender', `↩ Replying to @${repliedSender}`),
            element('span', 'sg-reply-quote-text', `"${repliedSnippet}"`),
          );
          if (repliedMsg?.id) {
            quote.addEventListener('click', () => scrollToMessage(repliedMsg.id));
          }
          card.append(quote);
        }

        const body = element('div', 'response-body-markdown sg-team-message-text');
        body.innerHTML = renderFormattedContent(message.content || '');
        card.append(body);

        // Tool execution details if present
        const activities = message.activity || [];
        if (Array.isArray(activities) && activities.length > 0) {
          const details = element('details', 'sg-team-activity');
          details.append(element('summary', '', `Tool executions (${activities.length})`));
          for (const item of activities) {
            const actAgent = roster.find((entry) => entry.id === item.agentId);
            const result = item.status === 'FAILED' ? 'failed' : item.phase === 'result' ? 'completed' : 'running';
            details.append(
              element(
                'div',
                '',
                `${actAgent?.name || 'Agent'} · ${String(item.tool || 'tool').replaceAll('_', ' ')} · ${result}`,
              ),
            );
          }
          card.append(details);
        }

        const dock = element('div', 'sg-bubble-reactions');
        dock.dataset.turnRole = 'assistant';
        dock.dataset.messageId = message.id;
        renderReactionsDock(dock, message.id);
        card.append(dock);

        messages.append(card);
      }
    }

    // Active synthesis / thinking state
    if (thread?.status === 'replying') {
      const active = roster.find((agent) => agent.id === thread.replyingAgentId);
      const activeName = active?.name || 'Teammate';
      const activeMascot = getAgentMascotSrc(thread.replyingAgentId, activeName, active?.mascotSrc);

      const workingCard = element('article', 'sg-team-message response-synthesis-card sg-team-bubble sg-team-working');
      workingCard.dataset.agentId = thread.replyingAgentId;

      const avatarBadge = element('div', 'sg-bubble-avatar-badge');
      const img = document.createElement('img');
      img.className = 'sg-agent-pfp';
      img.src = activeMascot;
      img.alt = activeName;
      avatarBadge.append(img);
      workingCard.append(avatarBadge);

      const header = element('div', 'response-agent-header sg-team-agent-header');
      const meta = element('div', 'sg-bubble-sender-meta');
      meta.append(
        element('span', 'resp-agent-indicator active'),
        element('strong', 'resp-agent-name', activeName),
        element('span', 'sg-agent-role-badge', 'Synthesizing response…'),
      );
      header.append(meta);
      workingCard.append(header);

      const body = element('div', 'response-body-markdown sg-team-message-text');
      if (thread.streamingReply) {
        body.dataset.draft = thread.streamingReply;
        body.innerHTML = renderFormattedContent(thread.streamingReply);
      } else {
        body.innerHTML = `
          <div class="sg-agent-thinking-pill">
            <span class="sg-agent-thinking-dots">
              <span class="sg-agent-dot sg-dot-1"></span>
              <span class="sg-agent-dot sg-dot-2"></span>
              <span class="sg-agent-dot sg-dot-3"></span>
            </span>
            <span class="sg-agent-thinking-label">${escapeHtml(activeName)} is synthesizing…</span>
          </div>`;
      }
      workingCard.append(body);
      messages.append(workingCard);
    }

    if (isAtBottom) {
      messages.scrollTop = messages.scrollHeight;
    } else {
      messages.scrollTop = previousScroll;
    }
  }

  function updateRecipientAvatar(refreshList = true) {
    const val = select.value;
    if (val === 'all' || !val) {
      recipientAvatar.src = '/images/mascots/superbit.png';
      if (recipientNameText) recipientNameText.textContent = 'Whole Team';
    } else {
      const agent = roster.find((a) => a.id === val);
      const name = agent?.name || val;
      recipientAvatar.src = getAgentMascotSrc(val, name, agent?.mascotSrc);
      if (recipientNameText) recipientNameText.textContent = `@${name}`;
    }
    if (refreshList && recipientPopup?.hidden) renderRecipientPopupList();
  }

  function renderRecipientPopupList() {
    if (!recipientList) return;
    const filter = (recipientSearch?.value || '').trim().toLowerCase();
    const currentVal = select.value || 'all';

    const items = [
      { id: 'all', name: 'Whole Team', role: 'Broadcast to all agents', mascot: '/images/mascots/superbit.png' },
      ...roster.map((a) => ({
        id: a.id,
        name: a.name || a.id,
        role: a.role || a.specialtyName || 'Specialist',
        mascot: getAgentMascotSrc(a.id, a.name, a.mascotSrc),
      })),
    ].filter((it) => it.name.toLowerCase().includes(filter) || it.role.toLowerCase().includes(filter));

    if (recipientCount) recipientCount.textContent = `${items.length} Specialists`;

    recipientList.replaceChildren();
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = `sg-recipient-row ${it.id === currentVal ? 'selected' : ''}`;
      row.dataset.agentId = it.id;
      row.tabIndex = 0;

      const pfp = document.createElement('img');
      pfp.className = 'sg-recipient-row-pfp';
      pfp.src = it.mascot;
      pfp.alt = '';

      const info = document.createElement('div');
      info.className = 'sg-recipient-row-info';
      info.innerHTML = `
        <div class="sg-recipient-row-name">${it.id === 'all' ? 'Project team' : escapeHtml(it.name)}</div>
        <div class="sg-recipient-row-role">${escapeHtml(it.role)}</div>
      `;

      const check = document.createElement('span');
      check.className = 'sg-recipient-row-check';
      check.innerHTML = it.id === currentVal ? '✓' : '';

      row.append(pfp, info, check);
      row.addEventListener('click', () => {
        select.value = it.id;
        updateRecipientAvatar();
        closeRecipientPopup();
        input.focus();
      });
      recipientList.appendChild(row);
    });
  }

  function openRecipientPopup() {
    if (!recipientPopup) return;
    recipientPopup.hidden = false;
    recipientPill?.setAttribute('aria-expanded', 'true');
    renderRecipientPopupList();
    if (recipientSearch) {
      recipientSearch.value = '';
      recipientSearch.focus();
    }
  }

  function closeRecipientPopup() {
    if (!recipientPopup) return;
    recipientPopup.hidden = true;
    recipientPill?.setAttribute('aria-expanded', 'false');
  }

  recipientPill?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (recipientPopup?.hidden) {
      openRecipientPopup();
    } else {
      closeRecipientPopup();
    }
  });

  recipientSearch?.addEventListener('input', () => {
    renderRecipientPopupList();
  });

  recipientSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeRecipientPopup();
      recipientPill?.focus();
    }
  });

  // Context button actions menu
  contextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!contextMenu) return;
    contextMenu.hidden = !contextMenu.hidden;
    contextBtn.setAttribute('aria-expanded', String(!contextMenu.hidden));
  });

  contextMenu?.querySelectorAll('.sg-team-context-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = item.dataset.action;
      contextMenu.hidden = true;
      contextBtn?.setAttribute('aria-expanded', 'false');
      if (action === 'new-specialist') {
        addTeammateBtn.click();
      } else if (action === 'broadcast') {
        select.value = 'all';
        updateRecipientAvatar();
        input.focus();
      } else if (action === 'clear-draft') {
        input.value = '';
        autoResizeTextarea();
        submit.disabled = true;
        submit.classList.remove('is-ready');
        input.focus();
      }
    });
  });

  // Global click outside to dismiss popups
  document.addEventListener('click', (e) => {
    if (recipientPopup && !recipientPopup.hidden && !recipientPopup.contains(e.target) && !recipientPill.contains(e.target)) {
      closeRecipientPopup();
    }
    if (contextMenu && !contextMenu.hidden && !contextMenu.contains(e.target) && !contextBtn.contains(e.target)) {
      contextMenu.hidden = true;
      contextBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  select.addEventListener('change', updateRecipientAvatar);

  async function refresh() {
    if (
      !root.isConnected ||
      (root.closest('.sg-space-panel') && !root.closest('.sg-space-panel').classList.contains('active')) ||
      root.style.display === 'none' ||
      document.hidden
    )
      return;

    const id = window.__activeWorkspaceConvId || '';
    if (project !== id) {
      project = id;
      group.value = localStorage.getItem(groupKey(id)) || '';
      if (group.selectedIndex < 0) group.value = '';
      setReplyTarget(null);
      fingerprint = '';
    }

    const requestVersion = ++version;
    try {
      const convParam = new URLSearchParams({ conversationId: id || 'team-global', group: group.value });
      const [teamRes, membersRes] = await Promise.all([
        request(`/api/team-chat?${convParam}`),
        request('/api/agents/team'),
      ]);

      if (requestVersion !== version) return;

      roster = Array.isArray(membersRes?.agents)
        ? membersRes.agents.filter((a) => a.id)
        : [];

      thread = teamRes?.thread || null;
      allMessages = Array.isArray(teamRes?.allMessages) ? teamRes.allMessages : [];

    const nextRosterIds = roster.map((a) => `${a.id}:${a.name}`).join('|');
    if (nextRosterIds !== select.dataset.rosterKey) {
      select.dataset.rosterKey = nextRosterIds;
      const currentVal = select.value;
      const opts = [
        '<option value="all">Project team</option>',
        ...roster.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name || agent.id)}</option>`),
      ];
      select.innerHTML = opts.join('');
      if (currentVal && Array.from(select.options).some((o) => o.value === currentVal)) {
        select.value = currentVal;
      }
      updateRecipientAvatar(true);
    } else {
      updateRecipientAvatar(false);
    }
      updateAgentPills();
      render();
    } catch (error) {
      if (requestVersion !== version) return;
      status.textContent = error.message;
      status.dataset.error = 'true';
      submit.disabled = true;
    }
  }

  root.querySelector('.sg-team-refresh').addEventListener('click', () => void refresh());
  root.addEventListener('team-refresh', () => void refresh());

  // Listen to window WebSocket / internal events for immediate real-time chat updates
  window.addEventListener('message', (ev) => {
    if (
      ev.data?.type === 'supergence-team-chat' ||
      ev.data?.type === 'team-activity-logged' ||
      ev.data?.type === 'agent-team-updated'
    ) {
      void refresh();
    }
  });

  // Autoresize textarea & Mention detection
  function autoResizeTextarea() {
    input.style.height = 'auto';
    const nextHeight = Math.min(Math.max(input.scrollHeight, 38), 168);
    input.style.height = `${nextHeight}px`;
    const hasText = !!input.value.trim();
    submit.classList.toggle('is-ready', hasText && !busy && thread?.status !== 'replying');
  }

  function handleMentionAutocomplete() {
    const val = input.value;
    const cursor = input.selectionStart;
    const textBefore = val.slice(0, cursor);
    const match = textBefore.match(/@([a-zA-Z0-9_-]*)$/);

    if (match) {
      const nextQuery = match[1].toLowerCase();
      if (nextQuery !== mentionQuery) {
        mentionSelectedIndex = 0;
      }
      mentionQuery = nextQuery;
      const candidates = [
        { id: 'all', name: 'Whole Team', role: 'Broadcast to all agents', mascotSrc: '/images/mascots/superbit.png' },
        ...roster.filter(
          (a) =>
            a.name?.toLowerCase().includes(mentionQuery) ||
            a.id?.toLowerCase().includes(mentionQuery),
        ),
      ];

      if (candidates.length > 0) {
        mentionPopup.replaceChildren();
        candidates.forEach((cand, idx) => {
          const item = document.createElement('div');
          item.className = `sg-mention-item ${idx === mentionSelectedIndex ? 'selected' : ''}`;
          item.dataset.mentionName = cand.id === 'all' ? 'all' : cand.name;

          const avatar = document.createElement('img');
          avatar.className = 'sg-mention-avatar';
          avatar.src = getAgentMascotSrc(cand.id, cand.name, cand.mascotSrc);
          avatar.alt = '';

          const details = document.createElement('div');
          details.className = 'sg-mention-details';
          details.innerHTML = `<span class="sg-mention-name">@${escapeHtml(cand.name)}</span><span class="sg-mention-role">${escapeHtml(cand.role || 'Specialist')}</span>`;

          item.append(avatar, details);
          item.addEventListener('click', () => {
            insertMention(cand);
          });
          mentionPopup.appendChild(item);
        });
        mentionPopup.hidden = false;
        return;
      }
    }
    mentionPopup.hidden = true;
    mentionQuery = null;
  }

  function insertMention(candidate) {
    const val = input.value;
    const cursor = input.selectionStart;
    const textBefore = val.slice(0, cursor);
    const textAfter = val.slice(cursor);
    const atIndex = textBefore.lastIndexOf('@');
    if (atIndex !== -1) {
      const mentionText = `@${candidate.id === 'all' ? 'all' : candidate.name} `;
      input.value = textBefore.slice(0, atIndex) + mentionText + textAfter;
      const nextPos = atIndex + mentionText.length;
      input.setSelectionRange(nextPos, nextPos);
      input.focus();
      autoResizeTextarea();
      if (candidate.id !== 'all' && select.querySelector(`option[value="${candidate.id}"]`)) {
        select.value = candidate.id;
        updateRecipientAvatar();
      }
    }
    mentionPopup.hidden = true;
    mentionQuery = null;
  }

  input.addEventListener('input', () => {
    autoResizeTextarea();
    handleMentionAutocomplete();
    submit.disabled = busy || thread?.status === 'replying' || !select.value || !input.value.trim();
  });

  input.addEventListener('keydown', (event) => {
    if (!mentionPopup.hidden) {
      const items = mentionPopup.querySelectorAll('.sg-mention-item');
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        mentionSelectedIndex = (mentionSelectedIndex + 1) % items.length;
        items.forEach((it, idx) => it.classList.toggle('selected', idx === mentionSelectedIndex));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        mentionSelectedIndex = (mentionSelectedIndex - 1 + items.length) % items.length;
        items.forEach((it, idx) => it.classList.toggle('selected', idx === mentionSelectedIndex));
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const selected = items[mentionSelectedIndex] || items[0];
        if (selected) {
          selected.click();
          return;
        }
      }
      if (event.key === 'Escape') {
        mentionPopup.hidden = true;
        mentionQuery = null;
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  // Dictate button wiring with speech recognition
  if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    speechRecognition = new SpeechRecognition();
    speechRecognition.continuous = false;
    speechRecognition.interimResults = true;

    speechRecognition.onstart = () => {
      isDictating = true;
      dictateBtn.classList.add('active', 'listening');
      dictateBtn.setAttribute('aria-pressed', 'true');
    };

    speechRecognition.onresult = (e) => {
      let transcript = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      if (transcript) {
        input.value = (input.value ? `${input.value.trimEnd()} ` : '') + transcript;
        autoResizeTextarea();
        submit.disabled = !input.value.trim();
      }
    };

    speechRecognition.onend = () => {
      isDictating = false;
      dictateBtn.classList.remove('active', 'listening');
      dictateBtn.setAttribute('aria-pressed', 'false');
    };

    speechRecognition.onerror = () => {
      isDictating = false;
      dictateBtn.classList.remove('active', 'listening');
      dictateBtn.setAttribute('aria-pressed', 'false');
    };
  }

  dictateBtn.addEventListener('click', () => {
    if (!speechRecognition) {
      status.textContent = 'Speech dictation not supported in this browser.';
      return;
    }
    if (isDictating) {
      speechRecognition.stop();
    } else {
      try {
        speechRecognition.start();
      } catch (_) {
        speechRecognition.stop();
      }
    }
  });

  // Emoji quick-palette trigger on composer
  emojiQuickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = form.querySelector('.sg-composer-emoji-picker');
    if (existing) {
      existing.remove();
      return;
    }
    const picker = document.createElement('div');
    picker.className = 'sg-reaction-picker sg-composer-emoji-picker';
    picker.style.bottom = '44px';
    picker.style.right = '40px';
    EMOJI_PALETTE.forEach((emoji) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sg-reaction-picker-btn';
      btn.textContent = emoji;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        input.value += emoji;
        autoResizeTextarea();
        picker.remove();
        input.focus();
        submit.disabled = !input.value.trim();
      });
      picker.appendChild(btn);
    });
    form.querySelector('.workspace-composer-inner').appendChild(picker);

    const onDocClick = (ev) => {
      if (!picker.contains(ev.target) && ev.target !== emojiQuickBtn) {
        picker.remove();
        document.removeEventListener('click', onDocClick);
      }
    };
    setTimeout(() => document.addEventListener('click', onDocClick), 10);
  });

  const AGENT_ARCHETYPES = {
    researcher: {
      name: 'Superatlas',
      role: 'Deep Research & Synthesis Lead',
      domain: 'Research & Competitive Intelligence',
      task: 'Conduct deep research, verify sources, and synthesize actionable insights',
      mascot: 'superake',
    },
    marketer: {
      name: 'Supergrowth',
      role: 'Growth & Brand Marketing Lead',
      domain: 'Marketing, Positioning & Launch',
      task: 'Craft launch messaging, growth campaigns, and audience positioning',
      mascot: 'superbold',
    },
    mathematician: {
      name: 'Supereuler',
      role: 'Applied Mathematics & Modeling Lead',
      domain: 'Mathematics, Proofs & Optimization',
      task: 'Solve formal equations, verify proofs, and build quantitative models',
      mascot: 'supermull',
    },
    coder: {
      name: 'Supernova',
      role: 'Principal Software & Systems Engineer',
      domain: 'Full-Stack Engineering & Architecture',
      task: 'Architect, write, debug, and test production software',
      mascot: 'superbit',
    },
    funny_friend: {
      name: 'Supervibe',
      role: 'Creative Morale & Brainstorming Buddy',
      domain: 'Humor, Creative Riffing & Team Spirit',
      task: 'Keep the team energized, crack sharp jokes, and spark lateral ideas',
      mascot: 'supersion',
    },
  };

  function populateAgentModelChoices() {
    const modelSelect = createDialog.querySelector('#sgTeamNewAgentModel');
    const recBadge = createDialog.querySelector('#sgAgentModelRec');
    if (!modelSelect) return;
    const active = window.SisModelSwitcher?.getActive?.();
    const profiles = window.SisModelSwitcher?.getProfiles?.() || [];
    const activeModel = active?.model || 'default';
    if (recBadge) recBadge.textContent = active?.model ? `Recommended: ${active.model}` : 'Recommended';

    const seen = new Set();
    const allModels = [];
    if (active?.model) {
      seen.add(active.model);
      allModels.push(active.model);
    }
    for (const p of profiles) {
      for (const m of p.models || [p.model]) {
        if (m && !seen.has(m)) {
          seen.add(m);
          allModels.push(m);
        }
      }
    }

    modelSelect.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = `Active Base Model (${activeModel}) — Recommended`;
    modelSelect.appendChild(defaultOpt);

    for (const m of allModels) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m === active?.model ? `${m} (Recommended)` : m;
      modelSelect.appendChild(opt);
    }
  }

  function applyArchetype(key) {
    const preset = AGENT_ARCHETYPES[key];
    if (!preset) return;
    createDialog.querySelectorAll('.sg-archetype-chip').forEach((chip) => {
      chip.classList.toggle('is-selected', chip.dataset.archetype === key);
    });
    const taskInput = createDialog.querySelector('#sgTeamNewAgentTask');
    const nameInput = createDialog.querySelector('#sgTeamNewAgentName');
    const roleInput = createDialog.querySelector('#sgTeamNewAgentRole');
    const domainInput = createDialog.querySelector('#sgTeamNewAgentDomain');
    const mascotSelect = createDialog.querySelector('#sgTeamNewAgentMascot');
    const nameRec = createDialog.querySelector('#sgAgentNameRec');

    if (taskInput) taskInput.value = preset.task;
    if (nameInput && !nameInput.dataset.userEdited) nameInput.value = preset.name;
    if (nameRec) nameRec.textContent = `Recommended: ${preset.name}`;
    if (roleInput) roleInput.value = preset.role;
    if (domainInput) domainInput.value = preset.domain;
    if (mascotSelect) mascotSelect.value = preset.mascot;
  }

  createDialog.querySelector('#sgTeamNewAgentName')?.addEventListener('input', (e) => {
    e.target.dataset.userEdited = e.target.value.trim() ? '1' : '';
  });

  createDialog.querySelector('#sgTeamNewAgentTask')?.addEventListener('input', (e) => {
    const val = e.target.value.toLowerCase();
    const match =
      val.includes('market') || val.includes('launch') ? 'marketer' :
      val.includes('math') || val.includes('proof') || val.includes('calc') ? 'mathematician' :
      val.includes('code') || val.includes('dev') || val.includes('build') ? 'coder' :
      val.includes('fun') || val.includes('joke') || val.includes('friend') ? 'funny_friend' :
      val.includes('research') || val.includes('analy') ? 'researcher' : null;
    if (match) {
      const preset = AGENT_ARCHETYPES[match];
      const nameInput = createDialog.querySelector('#sgTeamNewAgentName');
      const roleInput = createDialog.querySelector('#sgTeamNewAgentRole');
      const nameRec = createDialog.querySelector('#sgAgentNameRec');
      if (nameRec) nameRec.textContent = `Recommended: ${preset.name}`;
      if (nameInput && !nameInput.dataset.userEdited && !nameInput.value.trim()) {
        nameInput.value = preset.name;
      }
      if (roleInput && !roleInput.value.trim()) {
        roleInput.value = preset.role;
      }
    }
  });

  createDialog.querySelectorAll('.sg-archetype-chip').forEach((chip) => {
    chip.addEventListener('click', () => applyArchetype(chip.dataset.archetype));
  });

  // "+ Teammate" modal dialog wiring
  addTeammateBtn.addEventListener('click', () => {
    const nameInput = createDialog.querySelector('#sgTeamNewAgentName');
    if (nameInput) delete nameInput.dataset.userEdited;
    populateAgentModelChoices();
    createDialog.showModal();
    createDialog.querySelector('input[name="task"]')?.focus();
  });

  createCancel.addEventListener('click', () => {
    createDialog.close();
  });

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(createForm);
    const task = String(data.get('task') || '').trim();
    const name = String(data.get('name') || '').trim();
    const role = String(data.get('role') || '').trim();
    const domain = String(data.get('domain') || '').trim();
    const model = String(data.get('model') || '').trim();
    const mascot = String(data.get('mascot') || 'superbit').trim();
    const errEl = createForm.querySelector('.sg-create-agent-error');
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }

    if (!task) {
      if (errEl) {
        errEl.textContent = 'Please give this teammate a task (e.g. Researcher, Marketer, Mathematician, Coder, or Funny Friend).';
        errEl.hidden = false;
      }
      return;
    }
    if (!name || !role) return;

    const submitBtn = createForm.querySelector('.sg-create-agent-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Awakening…';

    const normalizedName = /^super/i.test(name)
      ? `Super${name.slice(5).charAt(0).toUpperCase()}${name.slice(6)}`
      : `Super${name.charAt(0).toUpperCase()}${name.slice(1)}`;

    try {
      const res = await request('/api/agents/create', {
        name: normalizedName,
        task,
        role,
        domain: domain || `${role} Specialist`,
        ...(model ? { model } : {}),
        mascot,
        avatar: '✦',
      });

      createForm.reset();
      createDialog.close();
      await refresh();

      if (res?.agent?.id) {
        select.value = res.agent.id;
        updateRecipientAvatar(true);
      }
    } catch (err) {
      if (errEl) {
        errEl.textContent = `Could not create teammate: ${err.message}`;
        errEl.hidden = false;
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Awaken Teammate';
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const content = input.value.trim();
    const id = window.__activeWorkspaceConvId || '';
    const conversationId = activeScope === 'project' && id ? id : (id || 'team-global');
    const submittedGroup = group.value;
    const showSendError = (error) => {
      localErrors.push({
        id: crypto.randomUUID(),
        projectId: conversationId,
        group: submittedGroup,
        targetAgentId: select.value,
        provenance: 'reply-error',
        content: error.message,
        createdAt: new Date().toISOString(),
      });
      if (localErrors.length > 30) localErrors.shift();
      render();
    };

    if (!content || busy || thread?.status === 'replying') return;

    busy = true;
    submit.disabled = true;
    input.readOnly = true;
    if (editTarget || activeReplyTarget) {
      try {
        await request('/api/team-chat/message-action', {
          operation: editTarget ? 'edit' : 'reply',
          messageId: editTarget || activeReplyTarget.messageId,
          content,
        });
        const draft = editTarget ? draftBeforeEdit : '';
        editTarget = null;
        input.value = draft;
        setReplyTarget(null);
        await refresh();
      } catch (error) {
        showSendError(error);
      } finally {
        busy = false;
        input.readOnly = false;
        syncComposerState();
      }
      return;
    }
    status.textContent = 'Sending to team…';

    const targetReplyTo = activeReplyTarget?.messageId || undefined;
    const payload = {
      conversationId,
      group: group.value,
      targetAgentId: select.value,
      content,
      replyTo: targetReplyTo,
    };

    // Optimistically show user bubble immediately with reply quote and styling
    const optMsg = {
      id: 'opt-' + Date.now(),
      senderId: 'user',
      senderName: 'You',
      targetAgentId: select.value,
      content,
      replyTo: targetReplyTo || null,
      reactions: {},
      createdAt: new Date().toISOString(),
    };
    allMessages.push(optMsg);
    if (thread?.messages) thread.messages.push(optMsg);
    input.value = '';
    input.style.height = '38px';
    setReplyTarget(null);
    render();

    try {
      const result = await request('/api/team-chat/messages', payload);
      if (result.thread && (window.__activeWorkspaceConvId || 'team-global') === conversationId &&
          group.value === payload.group) {
        thread = result.thread;
        if (thread.group) {
          group.value = thread.group;
          localStorage.setItem(groupKey(conversationId), group.value);
        }
        fingerprint = '';
        render();
      }
      void refresh();
    } catch (error) {
      allMessages = allMessages.filter((message) => message.id !== optMsg.id);
      if (thread?.messages) thread.messages = thread.messages.filter((message) => message.id !== optMsg.id);
      showSendError(error);
      input.value = content;
    } finally {
      busy = false;
      input.readOnly = false;
      submit.disabled = thread?.status === 'replying' || !select.value || !input.value.trim();
      void refresh();
    }
  });

  const timer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(timer);
      return;
    }
    void refresh();
  }, 2500);

  void refresh();
}
