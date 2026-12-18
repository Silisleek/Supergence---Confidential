// SIS 1.0 — Realtime Interruptible Voice Session & Natural Speech Renderer
// Tracks voiceSessionId, turnId, playbackGeneration, and recognitionGeneration independently.
// Preserves active background tasks when playback is interrupted.

export function formatSpeechChunks(rawText, { maxChunkChars = 140 } = {}) {
  let text = String(rawText || '').trim();
  if (!text) return [];

  // Summarize fenced code blocks rather than reading syntax aloud
  text = text.replace(/```[\s\S]*?```/g, ' I have included a code snippet in the transcript. ');

  // Summarize markdown tables
  text = text.replace(/(?:^|\n)\s*\|[^\n]+\|\s*\n\s*\|[-:\s|]+\|(?:\s*\n\s*\|[^\n]+\|)*/g, ' I have included a table in the transcript. ');

  // Replace markdown links [label](url) with label
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');

  // Replace bare URLs
  text = text.replace(/https?:\/\/\S+/g, 'link in transcript');

  // Strip inline code backticks and markdown formatting
  text = text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*_~>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Natural pronunciation normalizations
  text = text
    .replace(/(\d+)\s*%/g, '$1 percent')
    .replace(/\s+&\s+/g, ' and ')
    .replace(/\be\.g\.\s*/gi, 'for example, ')
    .replace(/\bi\.e\.\s*/gi, 'that is, ')
    .replace(/\betc\./gi, 'and so on.');

  if (!text) return [];

  // Split at sentence or clause boundaries
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxChunkChars) {
      chunks.push(sentence);
      continue;
    }
    const clauses = sentence
      .split(/(?<=[,;:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    let buffer = '';
    for (const clause of clauses) {
      if (!buffer) {
        buffer = clause;
      } else if (buffer.length + 1 + clause.length <= maxChunkChars) {
        buffer = `${buffer} ${clause}`;
      } else {
        chunks.push(buffer);
        buffer = clause;
      }
    }
    if (buffer) chunks.push(buffer);
  }

  return chunks;
}

export function selectSpeechVoice(voices = [], preset = 'default', { allowNetworked = false } = {}) {
  const list = Array.isArray(voices) ? voices : [];
  if (list.length === 0) {
    return {
      voice: null,
      isLocal: true,
      disclosure: 'Using system default voice.',
    };
  }

  const english = list.filter((v) => String(v.lang || '').toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : list;
  const localPool = pool.filter((v) => v.localService !== false);

  if (preset !== 'natural') {
    const fallback = localPool[0] || pool[0] || null;
    return {
      voice: fallback,
      isLocal: fallback ? fallback.localService !== false : true,
      disclosure: 'Default voice active.',
    };
  }

  const candidatePool = allowNetworked ? pool : localPool.length > 0 ? localPool : pool;
  const naturalPatterns = [
    /natural/i,
    /\baria\b/i,
    /\bjenny\b/i,
    /\bguy\b/i,
    /\bsamantha\b/i,
    /\bdaniel\b/i,
    /\bgoogle\b/i,
    /\bzira\b/i,
    /\bdavid\b/i,
  ];

  let chosen = null;
  for (const pattern of naturalPatterns) {
    chosen = candidatePool.find((v) => pattern.test(String(v.name || '')));
    if (chosen) break;
  }
  if (!chosen) chosen = candidatePool[0] || null;

  const isLocal = chosen ? chosen.localService !== false : true;
  if (!isLocal && !allowNetworked) {
    const localFallback = localPool[0] || null;
    return {
      voice: localFallback,
      isLocal: true,
      disclosure: localFallback
        ? `Local mode: using on-device voice (${localFallback.name}).`
        : 'Local mode: no networked voice selected.',
    };
  }

  return {
    voice: chosen,
    isLocal,
    disclosure: isLocal
      ? `Natural on-device voice: ${chosen?.name || 'System'}`
      : `Remote browser voice (${chosen?.name}): speech text may be processed by browser TTS provider.`,
  };
}

export function isLikelyTtsEcho(transcript, recentSpokenChunks = [], nowMs = Date.now()) {
  const raw = String(transcript || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (!raw || raw.length < 3) return false;
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;

  const activeWindow = recentSpokenChunks.filter((c) => nowMs - c.ts <= 5000);
  if (activeWindow.length === 0) return false;

  const spokenText = activeWindow
    .map((c) => c.text.toLowerCase().replace(/[^a-z0-9\s]/g, ' '))
    .join(' ');
  const spokenSet = new Set(spokenText.split(/\s+/).filter(Boolean));

  let overlap = 0;
  for (const w of words) {
    if (spokenSet.has(w)) overlap += 1;
  }
  return overlap / words.length >= 0.65;
}

export class VoiceSessionController {
  constructor({ onStateChange = null, ttsAdapter = null } = {}) {
    this.onStateChange = onStateChange;
    this.ttsAdapter = ttsAdapter || null;

    this.voiceSessionId = null;
    this.turnSeq = 0;
    this.playbackGeneration = 0;
    this.recognitionGeneration = 0;

    this.listening = false;
    this.speaking = false;
    this.working = false;
    this.mutedTts = false;
    this.voicePreset = 'default'; // 'default' | 'natural'
    this.rate = 1.02;
    this.allowNetworkedVoice = false;
    this.echoFallbackMode = 'auto'; // 'auto' | 'push-to-interrupt'

    this.activeTasks = [];
    this.recentSpokenChunks = [];
    this.spokenTextReached = '';
    this.lastDispatchedTurn = { text: '', ts: 0 };
    this.metrics = {
      samples: [],
    };
  }

  startSession() {
    this.voiceSessionId = `vs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.recognitionGeneration += 1;
    this.playbackGeneration += 1;
    this.recentSpokenChunks = [];
    this.spokenTextReached = '';
    this._emitState();
    return this.voiceSessionId;
  }

  endSession() {
    this.voiceSessionId = null;
    this.recognitionGeneration += 1;
    this.interruptPlayback('session-end');
    this.listening = false;
    this._emitState();
  }

  setListening(val) {
    this.listening = Boolean(val);
    this._emitState();
  }

  setTasks(tasks = []) {
    this.activeTasks = Array.isArray(tasks) ? tasks : [];
    this.working = this.activeTasks.some((t) =>
      ['queued', 'awaiting_approval', 'running', 'verifying'].includes(t.status),
    );
    this._emitState();
  }

  setPreset(preset) {
    this.voicePreset = preset === 'natural' ? 'natural' : 'default';
    this.rate = this.voicePreset === 'natural' ? 0.98 : 1.04;
    this._emitState();
  }

  setMutedTts(muted) {
    this.mutedTts = Boolean(muted);
    if (this.mutedTts && this.speaking) {
      this.interruptPlayback('muted');
    } else {
      this._emitState();
    }
  }

  nextTurnId() {
    this.turnSeq += 1;
    return `turn-${this.turnSeq}`;
  }

  isDuplicateFinal(text, nowMs = Date.now()) {
    const norm = String(text || '').trim().toLowerCase();
    if (!norm) return true;
    if (norm === this.lastDispatchedTurn.text && nowMs - this.lastDispatchedTurn.ts < 1500) {
      return true;
    }
    this.lastDispatchedTurn = { text: norm, ts: nowMs };
    return false;
  }

  interruptPlayback(reason = 'barge-in') {
    const wasSpeaking = this.speaking;
    this.playbackGeneration += 1;
    this.speaking = false;
    try {
      if (this.ttsAdapter?.cancel) {
        this.ttsAdapter.cancel();
      } else if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      /* speechSynthesis may be unavailable */
    }
    this._emitState({ interruptedReason: wasSpeaking ? reason : null });
    return wasSpeaking;
  }

  handleRecognitionEvent({
    text = '',
    isFinal = false,
    sessionId = null,
    recGen = null,
    nowMs = Date.now(),
  } = {}) {
    if (!this.voiceSessionId || sessionId !== this.voiceSessionId) {
      return { dropped: true, reason: 'stale-session' };
    }
    if (recGen !== null && recGen !== this.recognitionGeneration) {
      return { dropped: true, reason: 'stale-recognition-generation' };
    }

    const clean = String(text || '').trim();
    if (!clean) return { dropped: true, reason: 'empty' };

    if (this.speaking && isLikelyTtsEcho(clean, this.recentSpokenChunks, nowMs)) {
      return { dropped: true, reason: 'tts-echo' };
    }

    let interrupted = false;
    if (this.speaking) {
      interrupted = this.interruptPlayback('user-speech');
    }

    if (!isFinal) {
      return {
        dropped: false,
        isFinal: false,
        interrupted,
        partialText: clean,
      };
    }

    if (this.isDuplicateFinal(clean, nowMs)) {
      return { dropped: true, reason: 'duplicate-final', interrupted };
    }

    const turnId = this.nextTurnId();
    return {
      dropped: false,
      isFinal: true,
      interrupted,
      turnId,
      text: clean,
    };
  }

  speak(text, { onDone = null, onError = null } = {}) {
    const sessionId = this.voiceSessionId;
    this.playbackGeneration += 1;
    const myGen = this.playbackGeneration;
    this.spokenTextReached = '';

    if (this.mutedTts) {
      this.speaking = false;
      this._emitState();
      onDone?.({ interrupted: false, muted: true, spokenText: '' });
      return myGen;
    }

    const chunks = formatSpeechChunks(text);
    if (chunks.length === 0) {
      this.speaking = false;
      this._emitState();
      onDone?.({ interrupted: false, empty: true, spokenText: '' });
      return myGen;
    }

    const hasBrowserTts =
      this.ttsAdapter ||
      (typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance);
    if (!hasBrowserTts) {
      this.speaking = false;
      this._emitState();
      onError?.(new Error('Spoken audio unavailable'));
      return null;
    }

    this.speaking = true;
    this._emitState();

    const speakChunkAt = (index) => {
      if (
        myGen !== this.playbackGeneration ||
        (sessionId && sessionId !== this.voiceSessionId)
      ) {
        onDone?.({ interrupted: true, spokenText: this.spokenTextReached.trim() });
        return;
      }

      if (index >= chunks.length) {
        this.speaking = false;
        this._emitState();
        onDone?.({ interrupted: false, spokenText: this.spokenTextReached.trim() });
        return;
      }

      const chunk = chunks[index];
      this.recentSpokenChunks.push({ text: chunk, ts: Date.now() });
      if (this.recentSpokenChunks.length > 12) {
        this.recentSpokenChunks.shift();
      }

      const handleChunkEnd = (err) => {
        if (myGen !== this.playbackGeneration) {
          onDone?.({ interrupted: true, spokenText: this.spokenTextReached.trim() });
          return;
        }
        if (err) {
          this.speaking = false;
          this._emitState();
          onError?.(err);
          return;
        }
        this.spokenTextReached = `${this.spokenTextReached} ${chunk}`.trim();
        speakChunkAt(index + 1);
      };

      if (this.ttsAdapter?.speakChunk) {
        this.ttsAdapter.speakChunk(chunk, {
          rate: this.rate,
          preset: this.voicePreset,
          onEnd: () => handleChunkEnd(null),
          onError: (err) => handleChunkEnd(err || new Error('TTS adapter error')),
        });
        return;
      }

      try {
        if (index === 0) window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.rate = this.rate;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const selected = selectSpeechVoice(voices, this.voicePreset, {
          allowNetworked: this.allowNetworkedVoice,
        });
        if (selected.voice) utterance.voice = selected.voice;
        utterance.onend = () => handleChunkEnd(null);
        utterance.onerror = (ev) => {
          if (ev?.error === 'interrupted' || ev?.error === 'canceled') {
            handleChunkEnd(null);
          } else {
            handleChunkEnd(new Error(ev?.error || 'Speech synthesis failed'));
          }
        };
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        handleChunkEnd(err);
      }
    };

    speakChunkAt(0);
    return myGen;
  }

  _emitState(extra = {}) {
    try {
      this.onStateChange?.({
        voiceSessionId: this.voiceSessionId,
        listening: this.listening,
        speaking: this.speaking,
        working: this.working,
        mutedTts: this.mutedTts,
        voicePreset: this.voicePreset,
        activeTasks: this.activeTasks,
        playbackGeneration: this.playbackGeneration,
        ...extra,
      });
    } catch {
      /* observer errors are non-fatal */
    }
  }
}

export default VoiceSessionController;
