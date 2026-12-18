import { planLiveAction, liveWorkspaceAction } from './live-actions.js';
import { createLocalInput } from './live-control-audio.js';
import { localAudio } from './workspace-live-control.js';

const paths = {
  wave: 'M2 12h2m3-5v10m5-14v18m5-14v10m3-5h2',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3',
  close: 'M6 6l12 12M6 18 18 6',
  collapse: 'M5 12h14',
  expand: 'M5 12h14M12 5v14',
  send: 'M12 19V5M5 12l7-7 7 7',
  stop: 'M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
  app: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 5h20M6 6.5h.01M9 6.5h.01',
  ai: 'M12 3l2.4 7.6L22 13l-7.6 2.4L12 23l-2.4-7.6L2 13l7.6-2.4L12 3ZM20 2v5m-2.5-2.5h5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 4h.01',
  listen: 'M11 4 5 9H2v6h3l6 5V4Zm4 5a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12',
  check: 'm5 12 4 4L19 6',
  inspect:
    'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
};
const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>';
const button = (id, name, path, visible = false) =>
  '<button type="button" id="' +
  id +
  '" title="' +
  name +
  '" aria-label="' +
  name +
  '">' +
  icon(path) +
  (visible ? '<span>' + name + '</span>' : '') +
  '</button>';

function mount(root, desktop, close) {
  const windows = desktop?.platform === 'win32';
  const $ = (id) => root.querySelector('#' + id);
  root.innerHTML = [
    '<div id="surface"><header><div class="identity">' +
      icon('wave') +
      '<strong>Supergence Live</strong></div>',
    '<span id="modeDot" aria-hidden="true"></span><span id="mode">On device</span><div class="spacer"></div>',
    '<button id="stop" hidden>' + icon('stop') + 'Stop</button>',
    button('small', 'Collapse', 'collapse'),
    button('end', 'End session', 'close'),
    '</header>',
    '<main><form><textarea rows="1" id="instruction" name="instruction" autocomplete="off" maxlength="3000" aria-label="Live instruction" placeholder="What would you like to do?" spellcheck="false"></textarea>',
    button('talk', 'Start local dictation', 'mic'),
    button('send', 'Preview action', 'send'),
    '</form>',
    '<div id="message" role="status"></div><div id="audio" role="status"></div>',
    '<div id="review" hidden><div class="summary"><strong id="action"></strong><span id="detail"></span></div><pre id="content" hidden></pre>',
    '<div class="choices"><button id="cancel">Cancel</button><button id="allowNext" hidden>Allow &amp; next</button><button id="allow">Allow once</button></div></div>',
    '<div id="options" hidden></div>',
    '<footer>',
    button('pick', 'Choose window', 'app', true),
    button('inspect', 'Inspect window', 'inspect', true),
    button('ask', 'Ask model', 'ai', true),
    desktop
      ? ''
      : '<button id="files">Show files</button><button id="draft">Draft message</button>',
    '<div class="spacer"></div>',
    '<button type="button" id="voiceToggle" aria-pressed="false" title="Read replies aloud automatically">' +
      icon('listen') +
      '</button>',
    button('speak', 'Read result aloud', 'listen'),
    button('help', 'Examples and shortcuts', 'help'),
    '</footer></main></div>',
  ].join('');
  const input = $('instruction');
  const mic = $('talk');
  $('pick').hidden = !windows;
  $('inspect').hidden = true;
  $('ask').hidden = !desktop;
  $('speak').hidden = true;
  let phase = 'idle',
    generation = 0,
    grant = null,
    collapsed = false,
    closed = false,
    reading = false,
    shortcut = false,
    autoSpeak = false,
    lastGoal = '',
    goalStep = 0,
    proposalFromModel = false;
  let localPlan = null;
  let lastEscape = -Infinity;
  const audio = localAudio($('audio'), () => {});
  const speech = createLocalInput({
    Recognition: window.SpeechRecognition || window.webkitSpeechRecognition,
    status: (state, reason) => {
      if (state === 'off') {
        setPhase('idle');
        if (reason) message(reason);
      } else if (state === 'listening') setPhase('listening');
      else setPhase('mic');
    },
    caption: (text) => {
      message(text);
    },
    submit: (text) => {
      input.value = text;
      preview();
    },
    recentSpeech: audio.recentSpeech,
    playbackBusy: () => Boolean(window.speechSynthesis?.speaking),
  });
  const busy = () =>
    ['working', 'planning', 'permission', 'mic', 'listening', 'listing', 'inspecting'].includes(
      phase,
    );
  const run = async (type, value) => {
    try {
      if (desktop) return await desktop.run(type, value);
      if (type === 'review') {
        localPlan = planLiveAction(value);
        if (!localPlan || !['draft', 'pane', 'settings'].includes(localPlan.op))
          return {
            message:
              'Use the desktop app for Windows controls. Here you can open Files, show Team or draft a message.',
          };
        return { ...localPlan, grant: crypto.randomUUID(), ok: true };
      }
      if (type === 'approve' && localPlan) {
        const action = localPlan;
        localPlan = null;
        return liveWorkspaceAction(action);
      }
      localPlan = null;
      return { ok: true, message: 'Stopped.' };
    } catch {
      return { ok: false, message: 'Live is unavailable. Reopen it and try again.' };
    }
  };
  function message(text = '', canSpeak = false) {
    $('message').textContent = text;
    $('speak').hidden = !text || !canSpeak;
    if (autoSpeak && text && canSpeak && !reading && phase === 'idle') {
      reading = true;
      $('speak').setAttribute('aria-label', ($('speak').title = 'Stop speaking'));
      audio.play(() => {
        silence();
        setPhase(phase);
      }, text);
    }
  }
  function setPhase(next) {
    phase = next;
    $('surface').dataset.phase = next;
    $('stop').hidden = !busy() && !reading;
    $('mode').textContent =
      {
        working: goalStep > 1 ? `Working · Step ${goalStep}` : 'Working',
        planning: goalStep > 1 ? `Thinking · Step ${goalStep}` : 'Thinking',
        mic: 'Microphone…',
        listening: 'Listening',
        listing: 'Finding windows',
        inspecting: 'Reading window',
        review: goalStep > 1 ? `Review · Step ${goalStep}` : 'Review',
        consent: 'Your permission',
      }[phase] || 'On device';
    $('review').hidden = phase !== 'review';
    $('allowNext').hidden = !(
      phase === 'review' &&
      proposalFromModel &&
      !$('inspect').hidden &&
      goalStep < 6
    );
    const listening = phase === 'listening';
    mic.innerHTML = icon(listening ? 'check' : 'mic');
    mic.setAttribute(
      'aria-label',
      (mic.title = listening ? 'Finish dictation' : 'Start local dictation'),
    );
    mic.classList.toggle('on', listening);
    mic.disabled = phase === 'mic' || phase === 'permission' || phase === 'working';
    $('send').disabled = busy() || !input.value.trim();
    $('ask').disabled = busy() || !input.value.trim();
    $('pick').disabled = busy();
    $('inspect').disabled = busy();
    $('help').disabled = busy();
  }
  function clearOptions() {
    $('options').replaceChildren();
    $('options').classList.remove('snapshot');
    $('options').hidden = true;
  }
  function addOption(label, action) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', (event) => {
      if (event.isTrusted && b.isConnected) action();
    });
    $('options').append(b);
    $('options').hidden = false;
    return b;
  }
  function explain(text) {
    const p = document.createElement('p');
    p.textContent = text;
    $('options').append(p);
    $('options').hidden = false;
  }
  function silence() {
    if (reading) audio.cancel();
    reading = false;
    $('speak').title = 'Read result aloud';
    $('speak').setAttribute('aria-label', $('speak').title);
  }
  function reset() {
    generation++;
    grant = null;
    clearOptions();
    silence();
    speech.release();
    setPhase('idle');
    message();
  }
  async function stop() {
    reset();
    const rev = generation;
    const res = await run('stop');
    if (rev === generation) message(res.message);
  }
  function invalidate() {
    if (busy()) {
      void stop();
      return;
    }
    reset();
    void run('invalidate');
  }
  function selectExample(example) {
    invalidate();
    input.value = example;
    input.focus();
    input.select();
    setPhase('idle');
  }
  function toggle(force) {
    collapsed = force ?? !collapsed;
    root.querySelector('main').hidden = collapsed;
    $('small').innerHTML = icon(collapsed ? 'expand' : 'collapse');
    $('small').setAttribute('aria-label', ($('small').title = collapsed ? 'Expand' : 'Collapse'));
    if (!collapsed) input.focus();
    else if (['listening', 'mic', 'permission'].includes(phase)) void stop();
  }
  function updateTarget(title) {
    $('inspect').hidden = !title;
    input.placeholder = title
      ? 'Ask about this window or give a command'
      : 'What would you like to do?';
    $('pick').querySelector('span').textContent = title || 'Choose window';
    $('pick').title = title || 'Choose window';
  }
  function present(plan, fromModel = false) {
    proposalFromModel = Boolean(fromModel);
    if (plan?.answer) {
      goalStep = 0;
      setPhase('idle');
      message(plan.answer, true);
      return;
    }
    if (!plan?.grant) {
      goalStep = 0;
      setPhase('idle');
      message(plan?.message || 'No supported action found. Try another instruction.');
      return;
    }
    grant = plan.grant;
    $('action').textContent = plan.label;
    $('detail').textContent = plan.detail || '';
    $('content').textContent = plan.text || '';
    $('content').hidden = !plan.text;
    message();
    setPhase('review');
  }
  async function preview() {
    if (!input.value.trim() || busy()) return;
    const text = input.value.trim();
    reset();
    lastGoal = text;
    goalStep = 1;
    const rev = generation;
    const result = await run('review', text);
    if (rev !== generation) return;
    if (!result.ok && !$('inspect').hidden) {
      return inspectOffer();
    }
    present(result, false);
  }
  const listen = async () => {
    if (phase === 'listening') {
      if (windows) {
        setPhase('mic');
        await run('finish');
      } else speech.finish();
      return;
    }
    if (busy()) await stop();
    reset();
    const request = ++generation;
    await run('invalidate');
    if (request !== generation || closed || collapsed || !document.hasFocus()) return;
    if (!windows) return speech.start();
    setPhase('permission');
    message('Waiting for microphone permission…');
    {
      clearOptions();
      const rev = ++generation;
      const result = await run('listen');
      if (rev !== generation) return;
      setPhase('idle');
      if (!result.ok || !result.text?.trim() || result.text.length > 3000)
        return message(result.message || 'No complete instruction heard. Try again or type.');
      input.value = result.text;
      await preview();
    }
  };
  function on(id, action) {
    $(id).addEventListener('click', (event) => {
      if (event.isTrusted && !closed) void action();
    });
  }
  on('send', preview);
  if (!desktop) {
    on('files', () => selectExample('Show files'));
    on('draft', () => {
      selectExample('Draft a message ');
      input.setSelectionRange(input.value.length, input.value.length);
    });
  }
  on('talk', listen);
  on('cancel', () => {
    invalidate();
    input.focus();
  });
  async function approveAction({ continueGoal = false } = {}) {
    if (phase !== 'review' || !grant) return;
    const approved = grant;
    const goal = lastGoal;
    const nextStep = goalStep + 1;
    grant = null;
    proposalFromModel = false;
    const rev = ++generation;
    setPhase('working');
    message('Applying your change…');
    const result = await run('approve', approved);
    if (rev !== generation) return;
    if (result.title) updateTarget(result.title);
    if (result.ok && continueGoal && goal && nextStep <= 6 && !$('inspect').hidden) {
      message(result.message || 'Done. Checking next step…');
      input.value = goal;
      inspectOffer(nextStep);
      return;
    }
    if (result.ok && !continueGoal) input.value = '';
    goalStep = 0;
    setPhase('idle');
    message(result.message || 'Check the selected window.', true);
    input.focus();
  }
  on('allow', () => approveAction({ continueGoal: false }));
  on('allowNext', () => approveAction({ continueGoal: true }));
  on('voiceToggle', () => {
    autoSpeak = !autoSpeak;
    const btn = $('voiceToggle');
    btn.setAttribute('aria-pressed', String(autoSpeak));
    btn.title = autoSpeak ? 'Auto-voice replies ON' : 'Read replies aloud automatically';
    if (!autoSpeak) silence();
  });
  on('pick', async () => {
    invalidate();
    clearOptions();
    const rev = ++generation;
    setPhase('listing');
    const list = await run('list');
    if (rev !== generation) return;
    setPhase('idle');
    if (!list.ok) return message(list.message);
    if (!list.windows.length) return message('No windows available.');
    if (!$('inspect').hidden) {
      addOption('Clear target', () => {
        void run('select', null);
        updateTarget(null);
        reset();
      });
    }
    for (const item of list.windows)
      addOption(item.title, async () => {
        clearOptions();
        const selected = await run('select', item.key);
        if (!selected.ok) return message('Window unavailable. Choose again.');
        updateTarget(selected.title);
        message('Type a question or instruction to inspect this window.');
        input.focus();
      });
  });
  function inspectOffer(step = 1) {
    invalidate();
    lastGoal = input.value.trim();
    goalStep = step;
    setPhase('consent');
    explain(
      'Take one local snapshot of “' +
        $('pick').title +
        '” and read its controls. Check for private content before sharing.',
    );
    addOption('Preview on device', readWindow);
    addOption('Cancel', invalidate);
  }
  on('inspect', () => inspectOffer());
  async function readWindow() {
    clearOptions();
    const rev = ++generation;
    setPhase('inspecting');
    message('Reading this window on device…');
    const view = await run('inspect');
    if (rev !== generation) return;
    message();
    if (!view.ok) {
      setPhase('idle');
      message(view.message);
      return;
    }
    setPhase('consent');
    const panel = $('options');
    panel.classList.add('snapshot');
    const controls = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Window text and controls (' + view.controls.length + ')';
    controls.append(summary);
    const act = async (type, payload) => {
      clearOptions();
      const turn = ++generation;
      setPhase('planning');
      if (type === 'plan') message('Waiting for ' + view.provider.model + '…');
      const proposed = await run(type, { token: view.token, ...payload });
      if (turn !== generation) return;
      present(proposed, type === 'plan');
    };
    for (const item of view.controls) {
      const row = document.createElement(item.verb ? 'button' : 'p');
      row.textContent = [item.verb, item.name, item.state ? '(' + item.state + ')' : '']
        .filter(Boolean)
        .join(' ');
      if (item.verb)
        row.addEventListener('click', (event) => {
          if (!event.isTrusted || !row.isConnected) return;
          if (item.verb === 'Fill' && !input.value.trim()) {
            message('Type the exact field value above, then inspect again.');
            input.focus();
            return;
          }
          void act('localControl', {
            control: item.id,
            text: item.verb === 'Fill' ? input.value : undefined,
          });
        });
      controls.append(row);
    }
    if (view.jpeg) {
      const img = document.createElement('img');
      img.alt = 'Snapshot of ' + view.title;
      img.src = 'data:image/jpeg;base64,' + view.jpeg;
      const expand = document.createElement('button');
      expand.setAttribute('aria-label', 'Enlarge snapshot');
      expand.className = 'window-preview';
      expand.append(img);
      expand.addEventListener('click', () => {
        const large = expand.classList.toggle('large');
        expand.setAttribute('aria-label', large ? 'Reduce snapshot' : 'Enlarge snapshot');
      });
      panel.append(expand);
    } else explain('No image available. You can use the visible controls.');
    panel.append(controls);
    if (view.provider && input.value.trim()) {
      explain(
        'Send your instruction and the listed text and controls to ' +
          view.provider.model +
          ' at ' +
          view.provider.url +
          '. You’ll review any action.',
      );
      const send = (image) =>
        act('plan', { text: input.value, digest: view.provider.digest, image });
      if (view.jpeg) addOption('Send with image once', () => send(true)).className = 'share-image';
      if (view.controls.length) addOption('Send controls only', () => send(false));
    } else
      explain(
        view.provider
          ? 'Type a question first to share this view. You can also choose a local control above.'
          : 'Model unavailable. Choose a local control above.',
      );
    addOption('Discard', invalidate);
    panel.scrollTop = 0;
  }
  on('ask', async () => {
    if (!input.value.trim()) return;
    if (!$('inspect').hidden) return inspectOffer();
    invalidate();
    const before = generation;
    setPhase('planning');
    const provider = await run('provider');
    if (before !== generation) return;
    if (!provider.ok) {
      setPhase('idle');
      return message('Model unavailable. Local commands still work.');
    }
    setPhase('consent');
    explain(
      'Send only the instruction above to ' +
        provider.model +
        ' at ' +
        provider.url +
        ' for one suggestion. You review any action.',
    );
    addOption('Send once', async () => {
      clearOptions();
      const rev = ++generation;
      setPhase('planning');
      const result = await run('plan', { text: input.value, digest: provider.digest });
      if (rev === generation) present(result);
    });
    addOption('Keep local', invalidate);
  });
  on('help', () => {
    if (!$('options').hidden) return invalidate();
    invalidate();
    const examples = windows
      ? [
          'Open Calculator',
          'Open Notepad and write Meeting notes',
          'Checklist Tea, coffee, milk',
          'Open Paint on the right',
        ]
      : [];
    for (const text of [...examples, 'Show files', 'Open team', 'Draft a message Hello'])
      addOption(text, () => selectExample(text));
    explain(
      'Enter previews. Edit to change direction. Escape stops, twice ends.' +
        (shortcut ? ' Ctrl + Shift + Backspace stops from any app.' : ''),
    );
  });
  on('speak', () => {
    if (reading) {
      silence();
      setPhase(phase);
      return;
    }
    reading = true;
    $('speak').setAttribute('aria-label', ($('speak').title = 'Stop speaking'));
    setPhase(phase);
    audio.play(() => {
      silence();
      setPhase(phase);
    }, $('message').textContent);
  });
  on('small', () => toggle());
  on('stop', stop);
  function end() {
    if (closed) return;
    closed = true;
    goalStep = 0;
    reset();
    resize?.disconnect();
    document.removeEventListener('keydown', keyboard, true);
    window.removeEventListener('blur', blur);
    void run('end');
    close();
  }
  on('end', end);
  const blur = () => {
    if (phase === 'listening' || phase === 'mic') void stop();
  };
  window.addEventListener('blur', blur);
  function keyboard(e) {
    if (!e.isTrusted || e.isComposing) return;
    if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const now = performance.now();
      if (now - lastEscape < 650) end();
      else void stop();
      lastEscape = now;
    } else if (e.composedPath()[0] === input && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) void preview();
    }
  }
  document.addEventListener('keydown', keyboard, true);
  input.addEventListener('input', invalidate);
  root.querySelector('form').addEventListener('submit', (event) => event.preventDefault());
  desktop?.onEvent((event) => {
    if (event.focus) {
      shortcut = event.shortcut ?? shortcut;
      toggle(false);
    }
    if (event.stopped) {
      reset();
      message(event.stopped);
    }
    if (event.step && phase === 'working') message(event.step);
    if (event.startingMic && phase === 'permission') {
      if (!document.hasFocus()) return void stop();
      setPhase('mic');
      message('Starting microphone…');
    }
    if (event.listening && phase === 'mic') {
      setPhase('listening');
      message('Speak now. Select the check mark to finish.');
    }
    if (event.caption !== undefined && phase === 'listening') message(event.caption.slice(0, 3000));
  });
  const resize = desktop
    ? new ResizeObserver(() => {
        void run('resize', Math.ceil($('surface').getBoundingClientRect().height) + 20);
      })
    : null;
  resize?.observe($('surface'));
  setPhase('idle');
  input.focus();
}

export function openWebLive(trigger) {
  const existing = document.getElementById('sgLiveBar');
  if (existing) {
    existing.shadowRoot.querySelector('textarea').focus();
    return;
  }
  const host = document.createElement('div');
  host.id = 'sgLiveBar';
  const shadow = host.attachShadow({ mode: 'open' });
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/styles/live-bar.css';
  const root = document.createElement('div');
  shadow.append(css, root);
  document.body.append(host);
  mount(root, null, () => {
    host.remove();
    trigger.focus();
  });
}

if (window.liveDesktop) {
  const desktop = window.liveDesktop;
  if (await desktop.compact()) {
    const { mountLiveOrb } = await import('./live-orb.js');
    mountLiveOrb(document.body, desktop);
  } else {
    mount(document.body, desktop, () => {});
  }
}
