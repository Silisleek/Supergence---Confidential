import { createLiveSession } from './live-control-session.js';
import { createLocalInput } from './live-control-audio.js';
import { VoiceSessionController, selectSpeechVoice } from './voice-session.js';

const reply = 'This is a local test reply. You can stop me speaking and keep both tasks running.';
const names = { draft: 'Draft', checklist: 'Checklist' };

export function localAudio(label, onRelease) {
  let timer;
  let voice;
  let utterance;
  let timeout;
  const controller = new VoiceSessionController({
    ttsAdapter: {
      speakChunk(chunk, { onEnd, onError }) {
        label.textContent = chunk;
        if (!voice) {
          label.textContent = 'Simulated reply · ' + chunk;
          timer = setTimeout(onEnd, 3500);
          return;
        }
        utterance = new SpeechSynthesisUtterance(chunk);
        utterance.voice = voice;
        utterance.onend = onEnd;
        utterance.onerror = onError;
        window.speechSynthesis.speak(utterance);
      },
      cancel() {
        clearTimeout(timeout);
        clearTimeout(timer);
        if (utterance) {
          utterance.onend = utterance.onerror = null;
          utterance = null;
          window.speechSynthesis.cancel();
        }
      },
    },
  });
  controller.startSession();
  return {
    play(done, message = reply) {
      const synth = window.speechSynthesis;
      const voices = synth?.getVoices?.().filter((v) => v.localService === true) || [];
      voice =
        !synth?.speaking && !synth?.pending && window.SpeechSynthesisUtterance
          ? selectSpeechVoice(voices).voice
          : null;
      timer = undefined;
      const finish = (error) => {
        clearTimeout(timeout);
        utterance = null;
        label.textContent = '';
        done(error);
      };
      try {
        timeout = setTimeout(() => {
          controller.interruptPlayback();
          finish(new Error('Playback timed out'));
        }, 15000);
        controller.speak(message, { onDone: () => finish(), onError: finish });
      } catch (error) {
        finish(error);
      }
    },
    cancel() {
      controller.interruptPlayback();
      label.textContent = '';
    },
    recentSpeech: () => controller.recentSpokenChunks,
    release: onRelease,
  };
}

function trusted(button, run) {
  button.addEventListener('click', (event) => {
    if (event.isTrusted && button.isConnected && !button.disabled && !button.closest('[hidden]'))
      run();
  });
}

export function mountLiveControl(panel, tab) {
  if (!panel.isConnected) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/styles/workspace-live-control.css';
  if (!document.querySelector('link[href="/styles/workspace-live-control.css"]'))
    document.head.append(style);
  panel.innerHTML = [
    '<div class="live-head"><h2>Live Control</h2><button data-stop hidden>Stop all</button>',
    '<button data-session class="live-primary">Start</button></div>',
    '<p data-intro>Try a draft and a checklist side by side. Both stay in this window and clear when you end the session.</p>',
    '<div data-controls hidden>',
    '<form autocomplete="off"><label for="sgLiveCommand">Local command</label>',
    '<p id="sgLiveHelp">Type “draft Update”, “checklist Launch” or “status”.</p>',
    '<div class="live-row"><input id="sgLiveCommand" name="command" maxlength="180" autocomplete="off" spellcheck="false" aria-describedby="sgLiveHelp" placeholder="draft Meeting notes…">',
    '<button class="live-primary">Review</button></div></form>',
    '<div class="live-row"><span data-mic role="status"></span><button data-talk>Push to talk</button><button data-mute>Mute</button></div>',
    '<div class="live-row"><button data-play>Play test reply</button><button data-interrupt disabled>Stop speaking</button></div>',
    '<p data-audio role="status"></p>',
    '<details><summary>Simulate speech</summary><p>Use the command above as a caption or a final instruction.</p>',
    '<div class="live-row"><button data-partial>Partial</button><button data-final>Final</button></div></details>',
    '<p data-caption></p><p data-notice role="status"></p>',
    '<div data-jobs aria-live="polite"></div>',
    '<section aria-label="Local test panels"><h3>Draft result</h3><div class="live-output" data-target="draft"></div>',
    '<h3>Checklist result</h3><div class="live-output" data-target="checklist"></div></section></div>',
  ].join('');
  const find = (selector) => panel.querySelector(selector);
  const command = find('input');
  const sessionButton = find('[data-session]');
  const jobs = find('[data-jobs]');
  const outputs = new Map(
    [...panel.querySelectorAll('[data-target]')].map((el) => [el.dataset.target, el]),
  );
  const context = {
    resolve(target) {
      const output = outputs.get(target);
      if (
        panel.isConnected &&
        panel.contains(output) &&
        output.dataset.target === target &&
        find('[data-target="' + target + '"]') === output
      )
        return output;
      return null;
    },
    read: (output) => output.textContent,
    write: (output, text) => {
      output.textContent = text;
    },
  };
  let session;
  let microphone;
  let seq = 0;
  let turn = 1;
  let lastTasks;
  function renderTasks(state) {
    const before = document.activeElement;
    const restore = jobs.contains(before) && before.closest('article')?.dataset.job;
    jobs.replaceChildren();
    for (const job of state.tasks) {
      const ticket = {
        id: state.id,
        epoch: state.epoch,
        taskId: job.taskId,
        revision: job.revision,
      };
      const card = document.createElement('article');
      card.tabIndex = -1;
      card.dataset.job = job.taskId;
      card.dataset.state = job.state;
      card.dataset.resource = job.target;
      card.setAttribute('aria-label', names[job.target] + ' task');
      card.innerHTML = '<div class="live-row"><h3></h3><strong></strong></div><p></p>';
      card.querySelector('h3').textContent = names[job.target] + ' panel';
      card.querySelector('strong').textContent = job.state;
      card.querySelector('p').textContent = job.outcome;
      jobs.append(card);
      if (!['Review', 'Running'].includes(job.state)) continue;
      const preview = document.createElement('div');
      preview.className = 'live-preview';
      preview.textContent = job.text;
      card.querySelector('p').textContent =
        job.state === 'Review'
          ? 'Preview · Replace panel contents'
          : 'Pending write · Nothing changed yet';
      const row = document.createElement('div');
      row.className = 'live-row';
      card.append(preview, row);
      function action(label, callback, primary = false) {
        const button = document.createElement('button');
        button.textContent = label;
        if (primary) button.className = 'live-primary';
        trusted(button, callback);
        row.append(button);
      }
      if (job.state === 'Review')
        action(
          'Approve',
          () => {
            if (
              preview.textContent !== job.text ||
              !card.contains(preview) ||
              card.dataset.resource !== job.target ||
              card.querySelector('h3')?.textContent !== names[job.target] + ' panel'
            )
              session.stop(ticket);
            else session.approve(ticket);
          },
          true,
        );
      const other = job.target === 'draft' ? 'checklist' : 'draft';
      action('To ' + other, () => session.revise(ticket, other, job.topic));
      action('Edit', () => {
        session.stop(ticket);
        command.value = job.target + ' ' + job.topic;
        command.focus();
      });
      action('Stop task', () => session.stop(ticket));
    }
    if (restore) {
      const replacement = [...jobs.children].find((card) => card.dataset.job === restore);
      const next = [...(replacement?.querySelectorAll('button') || [])].find(
        (button) => button.textContent === before.textContent,
      );
      (next || replacement || command).focus();
    }
  }

  function render(state) {
    const open = !state.closed;
    const focused = document.activeElement;
    tab.setAttribute('aria-label', open ? 'Live, session active' : 'Live');
    tab.toggleAttribute('data-session-open', open);
    sessionButton.textContent = open ? 'End' : 'Start';
    sessionButton.classList.toggle('live-primary', !open);
    find('[data-stop]').hidden = find('[data-controls]').hidden = !open;
    find('[data-intro]').hidden = open;
    const capturing = state.capture !== 'off';
    const labels = {
      off: 'Mic off · local only',
      checking: 'Checking device…',
      listening: 'Mic on · tap Done to submit',
      finishing: 'Finishing…',
    };
    find('[data-mic]').textContent = state.muted ? 'Mic muted' : labels[state.capture];
    find('[data-talk]').textContent = capturing ? 'Done' : 'Push to talk';
    find('[data-talk]').disabled = state.muted || (capturing && state.capture !== 'listening');
    find('[data-mute]').textContent = state.muted ? 'Unmute' : 'Mute';
    find('[data-interrupt]').disabled = !state.speaking;
    find('[data-play]').disabled = state.speaking || capturing;
    if (open && focused === find('[data-play]') && state.speaking) find('[data-interrupt]').focus();
    if (open && focused === find('[data-interrupt]') && !state.speaking && !capturing)
      find('[data-play]').focus();
    find('[data-partial]').disabled = find('[data-final]').disabled = state.muted || capturing;
    if (!capturing) find('[data-caption]').textContent = state.caption;
    find('[data-notice]').textContent = state.notice;
    if (!open) {
      command.value = '';
      jobs.replaceChildren();
      for (const output of outputs.values()) output.textContent = '';
      find('[data-intro]').textContent = 'Session ended. Local panels cleared. Mic off.';
      return;
    }
    const key = JSON.stringify(state.tasks);
    if (key !== lastTasks) renderTasks(state);
    lastTasks = key;
  }

  function end() {
    session?.end();
    microphone = null;
    session = null;
    lastTasks = null;
  }

  trusted(sessionButton, () => {
    if (session) return end();
    const audio = localAudio(find('[data-audio]'), () => microphone?.release());
    session = createLiveSession({ context, audio, render });
    microphone = createLocalInput({
      Recognition: window.SpeechRecognition || window.webkitSpeechRecognition,
      status: (state, reason) => session.captureState(state, reason),
      caption: (text) => {
        find('[data-caption]').textContent = text;
      },
      submit: (text) => submit('speech', 'final', text),
      playbackBusy: () => window.speechSynthesis?.speaking || window.speechSynthesis?.pending,
      recentSpeech: audio.recentSpeech,
    });
    render(session.snapshot());
    command.focus();
  });
  function submit(source, type, spoken) {
    if (!session) return;
    const { id, epoch } = session.snapshot();
    const ok = session.input({
      id,
      epoch,
      source,
      type,
      text: spoken ?? command.value,
      seq: ++seq,
      turn,
    });
    if (type === 'final') {
      turn++;
      if (ok && !spoken) command.value = '';
    }
  }
  find('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (event.isTrusted) submit('typed', 'final');
  });
  trusted(find('[data-partial]'), () => submit('speech', 'partial'));
  trusted(find('[data-final]'), () => submit('speech', 'final'));
  trusted(find('[data-talk]'), () => {
    if (!session) return;
    if (session.snapshot().capture === 'listening') microphone.finish();
    else {
      session.interrupt();
      void microphone.start();
    }
  });
  trusted(find('[data-play]'), () => session?.play());
  trusted(find('[data-interrupt]'), () => session?.interrupt());
  trusted(find('[data-mute]'), () => session?.mute());
  trusted(find('[data-stop]'), () => session?.stopAll());
  window.addEventListener('pagehide', end);
  const release = () => microphone?.release();
  const whenHidden = () => {
    if (document.hidden) release();
  };
  document.addEventListener('visibilitychange', whenHidden);
  window.addEventListener('blur', release);
  const visibility = new MutationObserver(() => {
    if (panel.closest('[hidden]')) release();
  });
  for (const element of [panel, panel.closest('#sgSpacePane')])
    visibility.observe(element, { attributes: true, attributeFilter: ['hidden'] });
  const observer = new MutationObserver(() => {
    if (panel.isConnected) return;
    observer.disconnect();
    visibility.disconnect();
    document.removeEventListener('visibilitychange', whenHidden);
    window.removeEventListener('blur', release);
    window.removeEventListener('pagehide', end);
    end();
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
