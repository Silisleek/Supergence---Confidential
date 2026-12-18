import { openLiveMicrophone } from './live-microphone.js';

const paths = {
  wave: 'M2 12h2m3-5v10m5-14v18m5-14v10m3-5h2',
  stop: 'M7 7h10v10H7z',
  close: 'M6 6l12 12M6 18 18 6',
  volumeOn: 'M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  volumeOff: 'M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6',
};

const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>';

export function mountLiveOrb(root, desktop) {
  root.innerHTML = `
    <main class="live-orb-stage" data-phase="idle">
      <button type="button" class="live-orb-button" aria-label="Start hands-free Live">${icon('wave')}</button>
      <div class="live-orb-bar">
        <div class="live-orb-status">
          <p role="status">Tap the orb to speak</p>
          <p class="live-orb-device" hidden></p>
          <p class="live-orb-caption" aria-hidden="true" hidden></p>
          <p class="live-orb-detail" hidden></p>
        </div>
        <div class="live-orb-actions">
          <button type="button" class="live-orb-allow" hidden>Allow</button>
          <button type="button" class="live-orb-mute" title="Mute spoken replies" aria-label="Mute spoken replies" aria-pressed="false">${icon('volumeOn')}</button>
          <button type="button" class="live-orb-end" title="Close Live" aria-label="Close Live">${icon('close')}</button>
        </div>
      </div>
    </main>`;
  const stage = root.querySelector('main');
  const orb = stage.querySelector('.live-orb-button');
  const status = stage.querySelector('[role="status"]');
  const caption = stage.querySelector('.live-orb-caption');
  const device = stage.querySelector('.live-orb-device');
  const detail = stage.querySelector('.live-orb-detail');
  const allow = stage.querySelector('.live-orb-allow');
  const mute = stage.querySelector('.live-orb-mute');
  const end = stage.querySelector('.live-orb-end');
  let turn = 0;
  let grant;
  let vision = false;
  let listening = false;
  let muted = false;
  let microphone;
  let transcript = '';

  function stopSpeaking() {
    delete stage.dataset.speaking;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }
  function speakReply(text) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (muted || !clean || typeof window === 'undefined' || !window.speechSynthesis) return;
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(clean.slice(0, 600));
    utterance.rate = 1.05;
    const voices = window.speechSynthesis.getVoices?.() || [];
    const english = voices.find((v) => /^en[-_]/i.test(v.lang) && v.localService) ||
      voices.find((v) => /^en[-_]/i.test(v.lang));
    if (english) utterance.voice = english;
    utterance.onstart = () => { stage.dataset.speaking = 'true'; };
    utterance.onend = () => { delete stage.dataset.speaking; };
    utterance.onerror = () => { delete stage.dataset.speaking; };
    window.speechSynthesis.speak(utterance);
  }

  async function run(type, value) {
    try {
      return await desktop.run(type, value);
    } catch {
      return { ok: false, message: 'Live unavailable. Close it and try again.' };
    }
  }
  function show(phase, message, explanation = '') {
    stage.dataset.phase = phase;
    status.textContent = message;
    detail.textContent = explanation;
    detail.hidden = !explanation;
    for (const [node, value] of [[status, message], [detail, explanation]]) {
      if (value.length > 120) node.tabIndex = 0;
      else node.removeAttribute('tabindex');
      node.scrollTop = 0;
    }
    caption.hidden = true;
    caption.textContent = '';
    allow.hidden = phase !== 'review';
    const idle = phase === 'idle';
    orb.setAttribute('aria-label', idle ? 'Start hands-free Live' : 'Stop hands-free Live');
    orb.innerHTML = icon(idle ? 'wave' : 'stop');
    device.textContent = vision ? 'Mic on · desktop vision ready' : 'Mic on';
    device.hidden = !listening || (phase === 'listening' && message.startsWith('Listening'));
  }
  async function stop() {
    const current = ++turn;
    grant = undefined;
    transcript = '';
    listening = false;
    stopSpeaking();
    orb.style.setProperty('--live-level', '0');
    microphone?.abort();
    microphone = undefined;
    show('idle', 'Stopped');
    const result = await run('stop');
    if (current === turn && result?.message) show('idle', result.message);
  }
  function present(result) {
    if (result?.grant) {
      grant = result.grant;
      const prompt = [result.detail, result.text, 'Say “Allow” or “Cancel”.'].filter(Boolean).join('\n');
      show('review', result.label, prompt);
      speakReply(`${result.label}. Say Allow or Cancel.`);
    } else {
      const reply = result?.answer || result?.message;
      show(listening ? 'listening' : 'idle', reply ||
        (listening ? 'Listening' : 'Tap the orb to speak'), result?.ok === false ? transcript : '');
      if (reply && reply !== 'Stopped.' && result?.ok !== false) speakReply(reply);
    }
  }

  orb.addEventListener('click', async (event) => {
    if (!event.isTrusted) return;
    if (stage.dataset.phase !== 'idle') return stop();
    const current = ++turn;
    show('starting', 'Starting microphone…');
    const result = await run('voice');
    if (current !== turn) return;
    if (!result?.streaming) return present(result);
    if (!result.browserAudio) return;
    microphone = new AbortController();
    try {
      await openLiveMicrophone({
        signal: microphone.signal,
        onSpeech: () => {
          stopSpeaking();
          void run('voiceSignal');
        },
        onLevel: (level) => {
          if (current === turn && listening) {
            orb.style.setProperty('--live-level', level.toFixed(3));
          }
        },
        onAudio: (audio) => void run('voiceAudio', audio),
        onDisconnect: () => {
          if (current !== turn) return;
          void stop();
          show('idle', 'Microphone disconnected. Tap the orb to reconnect…');
        },
      });
      if (current === turn) void run('voiceCapture');
    } catch (error) {
      if (current !== turn) return;
      await stop();
      if (turn === current + 1) show('idle', error.name === 'NotAllowedError'
        ? 'Microphone access was denied. Check Windows microphone permissions.'
        : 'Couldn’t start the microphone. Check the Windows input device.');
    }
  });
  allow.addEventListener('click', async (event) => {
    if (!event.isTrusted || !grant || stage.dataset.phase !== 'review') return;
    const current = ++turn;
    const approved = grant;
    grant = undefined;
    orb.focus();
    show('working', 'Working…');
    const result = await run('approve', approved);
    if (current === turn && (!listening || result?.message || result?.answer)) present(result);
  });
  mute.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    muted = !muted;
    if (muted) stopSpeaking();
    mute.setAttribute('aria-pressed', String(muted));
    mute.setAttribute('aria-label', muted ? 'Unmute spoken replies' : 'Mute spoken replies');
    mute.setAttribute('title', muted ? 'Unmute spoken replies' : 'Mute spoken replies');
    mute.innerHTML = icon(muted ? 'volumeOff' : 'volumeOn');
  });
  end.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    stopSpeaking();
    void run('end');
  });
  root.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.key !== 'Escape' || event.repeat) return;
    event.preventDefault();
    stopSpeaking();
    if (stage.dataset.phase === 'idle') void run('end');
    else void stop();
  });
  desktop.onEvent((event) => {
    if (event.focus) orb.focus();
    if (event.visionEnabled !== undefined) vision = event.visionEnabled;
    if (event.stopped) {
      turn++;
      grant = undefined;
      listening = false;
      stopSpeaking();
      orb.style.setProperty('--live-level', '0');
      microphone?.abort();
      microphone = undefined;
      show('idle', event.stopped);
    }
    const phase = stage.dataset.phase;
    if (event.listening && phase === 'starting') {
      listening = true;
      show('listening', vision ? 'Listening · desktop vision ready' : 'Listening');
    }
    if (event.caption && phase === 'listening') {
      caption.textContent = event.caption;
      caption.hidden = false;
    }
    if (event.unrecognized && phase === 'listening')
      show('listening', event.message || 'Didn’t catch that. Say it again.');
    if (event.micSignal && phase === 'listening') {
      stopSpeaking();
      show('listening', 'Hearing you…');
    }
    if (event.transcribing && phase === 'listening') show('listening', 'Transcribing…');
    if (event.thinking && (phase === 'listening' || phase === 'idle'))
      show('thinking', 'Working on your request…');
    if (event.utterance && listening) {
      grant = undefined;
      transcript = event.utterance;
      show('thinking', 'Working on your request…', transcript);
    }
    if (event.voiceResult && (listening || phase === 'thinking')) present(event.voiceResult);
    if (event.readingDesktop && ['thinking', 'working'].includes(phase))
      show('thinking', 'Reading desktop…', transcript);
    if (event.planningDesktop && phase === 'thinking')
      show('thinking', 'Waiting for the vision model…', transcript);
    if (event.visionStillWaiting && phase === 'thinking')
      show('thinking', 'Vision model still working. You can give a local command.', transcript);
    if (event.readingText && phase === 'thinking')
      show('thinking', 'Reading visible text on this device…', transcript);
    if (event.speechQueued && ['thinking', 'working'].includes(phase))
      show(phase, 'Next instruction queued', event.speechQueued);
    if (event.followupUnrecognized && ['thinking', 'working'].includes(phase)) {
      caption.textContent = 'Couldn’t hear the follow-up.';
      caption.hidden = false;
    }
    if (event.step && ['working', 'thinking'].includes(phase)) show('working', event.step);
  });
  new ResizeObserver(() => {
    void run('resize', Math.ceil(stage.getBoundingClientRect().height));
  }).observe(stage);
  orb.focus();
}

