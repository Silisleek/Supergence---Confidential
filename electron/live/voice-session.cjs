// Continuous audio includes conversation and partial phrases. Check intent before
// queuing a desktop request so background speech cannot replace a follow-up.
function soundsLikeRequest(text) {
  return /^(?:please|can you|could you|would you|will you|help|i need|i want|what|why|where|when|which|who|how|is|are|does|do|did|tell|read|explain|describe|summari[sz]e|check|compare|identify|list|look|find|search|google|on chrome|in chrome|using chrome|show|open|start|launch|go|take|navigate|switch|move|bring|focus|close|restore|minimi[sz]e|maximi[sz]e|click|press|select|choose|tap|expand|collapse|scroll|zoom|next|previous|back|refresh|submit|fill|type|enter|write|draft|note|compose|prepare|create|make|copy|paste|send|save|download|play|pause|stop|cancel|allow|approve|never mind)\b/i.test(text);
}

function startVoiceSession({ controller, microphone, prepareSpeech, browserAudio, watchDesktop, notify, digest, ended }) {
  const capture = new AbortController();
  let turn = 0;
  let busy = false;
  let grant;
  let latestFrame;
  let transcribing = false;
  const queuedAudio = [];
  let queuedUtterance;
  const frame = watchDesktop && (() => {
    if (latestFrame && performance.now() - latestFrame.at < 1700) return latestFrame;
  });
  if (digest && watchDesktop) watchDesktop(capture.signal, (update) => {
    if (capture.signal.aborted) return;
    if (update.frameUnavailable) latestFrame = undefined;
    if (update.frame) {
      if (!latestFrame) notify({ desktopFrameReady: true });
      latestFrame = { jpeg: update.frame, targetId: update.targetId, at: performance.now() };
    }
    if (update.frameUnchanged && latestFrame) latestFrame.at = performance.now();
  });
  function stop() {
    turn++;
    capture.abort();
    grant = undefined;
    latestFrame = undefined;
    queuedAudio.length = 0;
    queuedUtterance = undefined;
    busy = false;
    return controller.handle('stop');
  }
  async function dispatch(type, value) {
    const current = ++turn;
    grant = undefined;
    busy = true;
    const result = await controller.handle(type, value);
    if (capture.signal.aborted || current !== turn) return;
    busy = false;
    grant = result.grant;
    notify({ voiceResult: result });
    if (!grant && queuedUtterance) {
      const next = queuedUtterance;
      queuedUtterance = undefined;
      next();
    }
  }
  function request(spoken, command) {
    notify({ utterance: spoken });
    void dispatch('utterance', { text: command, digest, frame });
  }
  function approve(id) {
    if (!capture.signal.aborted && grant && id === grant && !busy)
      return dispatch('approve', id);
  }
  function hear(update) {
    if (capture.signal.aborted) return;
    if (update.listening) notify({ listening: true, visionEnabled: Boolean(digest) });
    if (update.micSignal) notify({ micSignal: true });
    if (update.caption && !busy && !grant) notify({ caption: update.caption });
    if (update.unrecognized && !busy && !grant) notify({ unrecognized: true });
    if (!update.utterance) return;
    const spoken = update.utterance.trim();
    const addressed = /^(?:(?:hey|hi)[ ,]+)?(?:supergence|supergen)[ ,]+/i;
    const command = spoken.replace(addressed, '').replace(/[.!?]+$/, '').trim();
    if (!addressed.test(spoken) && !soundsLikeRequest(command) && !controller.isLocalCommand?.(command)) {
      if (!busy && !grant) notify({ unrecognized: true, message: 'Listening. What would you like me to do?' });
      return;
    }
    if (/^(?:stop|stop listening|pause listening)$/i.test(command)) {
      void stop().then((result) => ended(result));
    } else if (/^(?:cancel|never mind)$/i.test(command)) {
      const current = ++turn;
      busy = false;
      grant = undefined;
      queuedAudio.length = 0;
      queuedUtterance = undefined;
      void controller.handle('stop').then((result) => {
        if (!capture.signal.aborted && turn === current) notify({ voiceResult: result });
      });
    } else if (grant && /^(?:allow|approve)$/i.test(command)) {
      void approve(grant);
    } else if ((busy || grant) && command &&
        (addressed.test(spoken) || controller.isLocalCommand?.(command) || controller.waitingForVision?.())) {
      const current = ++turn;
      busy = true;
      grant = undefined;
      queuedUtterance = undefined;
      void controller.handle('stop').then(() => {
        if (capture.signal.aborted || current !== turn) return;
        request(spoken, command);
      });
    } else if (busy && command) {
      queuedUtterance = () => request(spoken, command);
      notify({ speechQueued: spoken });
    } else if (!busy && !grant && command) {
      request(spoken, command);
    }
  }
  const listening = () => hear({ listening: true });
  const signal = () => {
    if (capture.signal.aborted) return;
    if (!transcribing) prepareSpeech?.(capture.signal);
    hear({ micSignal: true });
  };
  async function audio(pcm) {
    if (capture.signal.aborted) return;
    if (transcribing) {
      // Preserve short follow-ups in order, but bound the backlog on slow CPUs.
      if (queuedAudio.length === 3) {
        notify({ followupUnrecognized: true });
        return;
      }
      queuedAudio.push(pcm);
      return;
    }
    transcribing = true;
    try {
      if (!busy && !grant) notify({ transcribing: true });
      const result = await microphone({ op: 'transcribe', text: pcm }, capture.signal).result;
      if (capture.signal.aborted) return;
      if (result.engine) notify({ speechEngine: result.engine });
      if (result.text) hear({ utterance: result.text });
      else if (busy) notify({ followupUnrecognized: true });
      else if (!grant) notify({ unrecognized: true, message: result.message });
    } finally {
      transcribing = false;
      if (queuedAudio.length && !capture.signal.aborted) void audio(queuedAudio.shift());
    }
  }
  if (!browserAudio) {
    const device = microphone({ op: 'stream' }, capture.signal, hear);
    void device.result.then(async (result) => {
      if (capture.signal.aborted) return;
      await stop();
      ended(result);
    });
  }
  return { stop, approve, listening, signal, audio };
}

module.exports = { startVoiceSession };
