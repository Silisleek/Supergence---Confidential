// SIS 1.0 — Sovereign Voice Input & Dictation Engine
// Dual-path architecture:
// 1. High-speed client streaming via Web Speech API when available.
// 2. Sovereign Windows native speech recognition (/api/voice/transcribe) fallback
//    via real-time PCM audio capture, ensuring 100% reliable dictation on Windows and Electron.

const SpeechRecognitionCtor =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

/**
 * Encodes Float32 PCM audio buffers into a standard 16-bit mono WAV Blob.
 */
export function encodeWavBlob(buffers, sampleRate = 16000) {
  let totalLength = 0;
  for (const b of buffers) totalLength += b.length;
  if (totalLength === 0) return null;

  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const b of buffers) {
    merged.set(b, offset);
    offset += b.length;
  }

  // Downsample to 16kHz if audio context runs higher (e.g. 44.1k/48k)
  let targetRate = sampleRate;
  let targetSamples = merged;
  if (sampleRate > 16000) {
    targetRate = 16000;
    const ratio = sampleRate / targetRate;
    const newLen = Math.round(merged.length / ratio);
    targetSamples = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) {
      targetSamples[i] = merged[Math.round(i * ratio)];
    }
  }

  const pcm16 = new Int16Array(targetSamples.length);
  for (let i = 0; i < targetSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, targetSamples[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const dataByteLen = pcm16.length * 2;

  // RIFF Chunk
  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + dataByteLen, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"

  // fmt subchunk
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true); // 16 for PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono (1 channel)
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample

  // data subchunk
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, dataByteLen, true);

  return new Blob([header, pcm16.buffer], { type: 'audio/wav' });
}

export class VoiceInput {
  constructor(audio, options = {}) {
    this.audio = audio || null;
    this.onSubmit = options.onSubmit || null;
    this.onStateChange = options.onStateChange || null;
    this.autoSubmit = options.autoSubmit !== false;
    this.inputId = options.inputId || 'chat-input';
    this.button = options.button || null;

    // Supported if either Web Speech API or getUserMedia audio capture is present
    this.hasWebSpeech = !!SpeechRecognitionCtor;
    this.supported =
      this.hasWebSpeech ||
      (typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia);
    this.listening = false;
    this.transcribing = false;

    this.recognition = null;
    this._bound = false;
    this._committedText = '';
    this._webSpeechProducedText = false;
    this._silenceTimer = 0;

    // Microphone audio capture & analysis
    this.stream = null;
    this.audioCtx = null;
    this.analyser = null;
    this.processor = null;
    this.levelData = null;
    this.levelRaf = 0;
    this.recordedChunks = [];

    // Elements
    this.btn = null;
    this.labelEl = null;
    this.meterEl = null;
    this.meterFill = null;
  }

  init() {
    if (this._bound) return true;
    this.btn = this.button || document.getElementById('sbt-btn-dictate');
    if (!this.btn) {
      console.warn('[VoiceInput] Dictate button not found');
      return false;
    }
    this.labelEl = this.button ? null : document.getElementById('sbt-dictate-label');
    this.meterEl = this.btn.querySelector('.sbt-mic-meter');
    this.meterFill = this.btn.querySelector('.sbt-mic-meter-fill');

    this.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
    this._bound = true;

    if (!this.supported) {
      this.btn.classList.add('is-unsupported');
      this.btn.disabled = true;
      if (this.labelEl) this.labelEl.textContent = 'NO MIC';
      this.btn.title = 'Microphone access is not supported in this environment';
      this._render();
      return false;
    }

    this.btn.disabled = false;
    if (this.labelEl) this.labelEl.textContent = 'DICTATE';
    if (!this.button) window.addEventListener('beforeunload', () => this.stop());

    this._render();
    return true;
  }

  toggle() {
    if (!this.supported || this.transcribing) return;
    try {
      this.audio?.play('tab');
    } catch {
      /* audio is optional */
    }
    if (this.listening) this.stop();
    else this.start();
  }

  async start() {
    if (!this.supported || this.listening || this.starting || this.transcribing) return;
    this.starting = true;
    this.cancelStart = false;
    this._permissionError = null;
    this._webSpeechProducedText = false;
    this.recordedChunks = [];

    // 1. Secure microphone stream & start live audio meter & PCM recording
    const ok = await this._startMeterAndCapture();
    this.starting = false;
    if (this.cancelStart || !this.btn?.isConnected) {
      this._stopMeterAndCapture();
      return;
    }
    if (!ok) {
      this._render();
      this._notifyState('microphone-unavailable');
      return;
    }

    const input = document.getElementById(this.inputId);
    this._committedText = input?.value?.trim() || '';

    // 2. If Web Speech API is present, start it for zero-latency streaming
    if (this.hasWebSpeech) {
      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = navigator.language || 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.addEventListener('result', (e) => {
          if (this.recognition !== recognition || !this.btn?.isConnected) return;
          let interim = '';
          let finalText = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finalText += r[0].transcript;
            else interim += r[0].transcript;
          }

          const target = document.getElementById(this.inputId);
          if (!target) return;

          if (finalText) {
            this._webSpeechProducedText = true;
            const base = this._committedText ? `${this._committedText} ` : '';
            this._committedText = `${base}${finalText.trim()}`.trim();
            target.value = this.autoSubmit
              ? this._committedText
              : `${this._committedText} ${interim}`.trim();
            target.dispatchEvent(new Event('input', { bubbles: true }));
            if (this.autoSubmit) {
              const text = target.value.trim();
              this._committedText = '';
              if (text && this.onSubmit) this.onSubmit(text);
            }
          } else if (interim) {
            const base = this._committedText ? `${this._committedText} ` : '';
            target.value = `${base}${interim}`;
            target.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });

        recognition.addEventListener('error', (ev) => {
          if (this.recognition !== recognition) return;
          const reason = ev.error;
          // Non-fatal fallback: if web speech fails with network/service-not-allowed,
          // we gracefully rely on sovereign native audio transcription.
          if (reason !== 'no-speech' && reason !== 'aborted') {
            console.log('[VoiceInput] Web Speech API error:', reason, '— falling back to native transcription.');
            try {
              recognition.abort();
            } catch (_) {}
            this.recognition = null;
          }
        });

        recognition.addEventListener('end', () => {
          if (this.listening && this.recognition === recognition) {
            try {
              recognition.start();
            } catch (_) {
              this.recognition = null;
            }
          }
        });

        this.recognition = recognition;
        recognition.start();
      } catch (err) {
        console.log('[VoiceInput] Web Speech start failed, native capture active:', err.message);
        this.recognition = null;
      }
    }

    this.listening = true;
    this._render();
    this._notifyState('listening');
  }

  async stop() {
    if (!this.listening && !this.starting) return;
    this.cancelStart = true;
    this.listening = false;

    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (_) {}
      this.recognition = null;
    }

    // Grab audio buffers before cleaning up audio context
    const capturedBuffers = [...this.recordedChunks];
    const sampleRate = this.audioCtx?.sampleRate || 16000;
    this._stopMeterAndCapture();
    this._render();

    // If Web Speech already delivered transcription, we're complete
    if (this._webSpeechProducedText) {
      this._notifyState('idle');
      return;
    }

    // Sovereign fallback: transcribe recorded audio via /api/voice/transcribe
    if (capturedBuffers.length > 0) {
      const wavBlob = encodeWavBlob(capturedBuffers, sampleRate);
      if (wavBlob && wavBlob.size > 2000) {
        this.transcribing = true;
        this._notifyState('transcribing');
        if (this.btn) {
          this.btn.classList.add('is-transcribing');
          this.btn.title = 'Transcribing voice…';
        }

        try {
          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'audio/wav' },
            body: wavBlob,
          });

          if (res.ok) {
            const data = await res.json();
            const text = (data.text || '').trim();
            if (text) {
              const target = document.getElementById(this.inputId);
              if (target) {
                const base = this._committedText ? `${this._committedText} ` : '';
                target.value = `${base}${text}`.trim();
                target.dispatchEvent(new Event('input', { bubbles: true }));
                if (this.autoSubmit && this.onSubmit) {
                  this.onSubmit(target.value);
                }
              }
            }
          }
        } catch (err) {
          console.warn('[VoiceInput] Native transcription request failed:', err.message);
        } finally {
          this.transcribing = false;
          if (this.btn) {
            this.btn.classList.remove('is-transcribing');
          }
        }
      }
    }

    this._notifyState('idle');
    this._render();
  }

  /**
   * Opens microphone, starts meter analysis, and captures PCM chunks.
   */
  async _startMeterAndCapture() {
    if (!navigator.mediaDevices?.getUserMedia) {
      console.warn('[VoiceInput] getUserMedia unavailable');
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      console.warn('[VoiceInput] microphone permission denied:', err.message);
      this._permissionError = err.name || err.message;
      return false;
    }

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return true;

    try {
      this.audioCtx = new Ctx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }

      const source = this.audioCtx.createMediaStreamSource(this.stream);

      // Real-time amplitude analyzer
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.levelData = new Uint8Array(this.analyser.frequencyBinCount);
      source.connect(this.analyser);

      // PCM Audio sample recording processor
      this.recordedChunks = [];
      const bufferSize = 4096;
      if (typeof this.audioCtx.createScriptProcessor === 'function') {
        this.processor = this.audioCtx.createScriptProcessor(bufferSize, 1, 1);
        this.processor.onaudioprocess = (e) => {
          if (!this.listening) return;
          const inputData = e.inputBuffer.getChannelData(0);
          this.recordedChunks.push(new Float32Array(inputData));
        };
        source.connect(this.processor);
        this.processor.connect(this.audioCtx.destination);
      }

      const tick = () => {
        if (!this.analyser || !this.meterFill) return;
        this.analyser.getByteFrequencyData(this.levelData);
        let sum = 0;
        for (const v of this.levelData) sum += v;
        const level = Math.min(100, sum / this.levelData.length / 2.55);
        this.meterFill.style.width = `${level}%`;
        this.meterEl?.classList.toggle('is-live', level > 2);
        this.levelRaf = requestAnimationFrame(tick);
      };
      tick();
      return true;
    } catch (err) {
      console.warn('[VoiceInput] AudioContext init failed:', err.message);
      return true;
    }
  }

  _stopMeterAndCapture() {
    cancelAnimationFrame(this.levelRaf);
    this.levelRaf = 0;
    if (this.meterFill) this.meterFill.style.width = '0%';
    this.meterEl?.classList.remove('is-live');

    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch (_) {}
      this.processor = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    this.analyser = null;
    this.levelData = null;
  }

  _notifyState(state) {
    try {
      this.onStateChange?.(state);
    } catch {
      /* observer is optional */
    }
  }

  _render() {
    if (!this.btn) return;
    this.btn.classList.toggle('is-active', this.listening);
    this.btn.classList.toggle('is-listening', this.listening);
    this.btn.setAttribute('aria-pressed', String(this.listening));

    if (this.supported) {
      const label = this.transcribing
        ? 'Transcribing…'
        : this.listening
          ? 'Stop dictation'
          : 'Dictate';
      this.btn.setAttribute('aria-label', label);
      this.btn.title = label;
    }

    if (this.labelEl) {
      if (!this.supported) this.labelEl.textContent = 'NO MIC';
      else if (this._permissionError) this.labelEl.textContent = 'DENIED';
      else if (this.transcribing) this.labelEl.textContent = 'TRANSCRIBING';
      else this.labelEl.textContent = this.listening ? 'LISTENING' : 'DICTATE';
    }
  }
}

export default VoiceInput;
