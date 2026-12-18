import { isLikelyTtsEcho } from './voice-session.js';

const unavailable = 'On-device English recognition unavailable. Type or simulate speech.';
const noSpeech = 'No final instruction heard. Try again or type.';

// Push to talk uses one explicit start and finish. Silence never settles a turn.
// The adapter owns the recognizer and drops its callbacks before aborting.
export function createLocalInput({
  Recognition,
  status,
  caption,
  submit,
  playbackBusy,
  recentSpeech,
}) {
  let current = null;
  const lang = 'en-US';

  function release(reason = '') {
    const turn = current;
    if (!turn) return;
    current = null;
    clearTimeout(turn.timer);
    if (turn.device) {
      turn.device.onstart = turn.device.onresult = turn.device.onerror = turn.device.onend = null;
      try {
        turn.device.abort();
      } catch {
        // Some engines have already closed after an error.
      }
    }
    caption('');
    status('off', reason);
  }

  async function start() {
    if (current) return;
    const turn = { text: '', finishing: false };
    current = turn;
    status('checking');
    turn.timer = setTimeout(() => release(unavailable), 5000);
    try {
      if (!Recognition?.available || !('processLocally' in Recognition.prototype)) {
        release(unavailable);
        return;
      }
      const availability = await Recognition.available({ langs: [lang], processLocally: true });
      if (current !== turn) return;
      if (availability !== 'available') return release(unavailable);
      if (playbackBusy()) return release('Wait for playback to stop, then try again.');
      const device = new Recognition();
      turn.device = device;
      device.processLocally = true;
      if (device.processLocally !== true) return release(unavailable);
      device.lang = lang;
      device.continuous = true;
      device.interimResults = true;
      device.onstart = () => {
        if (current !== turn) return;
        clearTimeout(turn.timer);
        turn.timer = setTimeout(() => release('Time limit reached. No command submitted.'), 30000);
        turn.started = true;
        status('listening');
      };
      device.onresult = (event) => {
        if (current !== turn || !event.isTrusted || !turn.started) return;
        if (playbackBusy()) return release('Playback detected. Try speaking again.');
        const results = event.results;
        if (results.length > 32) return release('Please use a shorter command.');
        let final = '',
          partial = '';
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          if (result.isFinal) final += ' ' + result[0].transcript;
          else partial += ' ' + result[0].transcript;
        }
        const text = (final + partial).trim();
        if (text.length > 180) return release('Please use a shorter command.');
        turn.text = partial ? '' : final.trim();
        caption(text);
      };
      device.onerror = (event) => {
        if (current !== turn) return;
        release(
          ['not-allowed', 'service-not-allowed'].includes(event.error)
            ? 'Microphone access denied. Type or simulate speech.'
            : 'Local speech interrupted. Type or try again.',
        );
      };
      device.onend = () => {
        if (current !== turn) return;
        const text = turn.text;
        if (!turn.finishing || !text) return release(noSpeech);
        if (playbackBusy() || isLikelyTtsEcho(text, recentSpeech()))
          return release('Possible echo ignored. Try again.');
        release();
        submit(text);
      };
      device.start();
    } catch {
      if (current === turn) release(unavailable);
    }
  }

  function finish() {
    const turn = current;
    if (!turn?.started || turn.finishing) return;
    turn.finishing = true;
    clearTimeout(turn.timer);
    turn.timer = setTimeout(() => release(noSpeech), 3000);
    status('finishing');
    try {
      turn.device.stop();
    } catch {
      release(noSpeech);
    }
  }
  return { start, finish, release };
}
