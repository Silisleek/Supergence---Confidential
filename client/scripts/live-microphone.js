export function createSpeechSegmenter({ onSpeech, onAudio, onLevel }) {
  const blockSize = 1024;
  const preRoll = [];
  let noise = 0.002;
  let segment;
  let loud = 0;
  let quiet = 0;

  return (samples) => {
    let power = 0;
    for (const sample of samples) power += sample * sample;
    const level = Math.sqrt(power / samples.length);
    if (onLevel) onLevel(Math.min(1, level * 12));
    const speaking = level >= Math.max(0.005, noise * 3);

    if (!segment) {
      if (!speaking) noise = noise * 0.95 + level * 0.05;
      loud = speaking ? loud + 1 : 0;
      preRoll.push(new Float32Array(samples));
      if (preRoll.length > 5) preRoll.shift();
      if (loud < 2) return;
      segment = preRoll.splice(0);
      quiet = 0;
      onSpeech();
      return;
    }

    segment.push(new Float32Array(samples));
    quiet = speaking ? 0 : quiet + 1;
    // Eight 64 ms blocks let a speaker pause briefly without splitting a command.
    if (quiet < 8 && segment.length < 240) return;

    const pcm = new Int16Array(segment.length * blockSize);
    let peak = 0;
    for (const block of segment) {
      for (const sample of block) peak = Math.max(peak, Math.abs(sample));
    }
    const gain = peak > 0 && peak < 0.5 ? Math.min(3, 0.5 / peak) : 1;
    let index = 0;
    for (const block of segment) {
      for (const sample of block) {
        const value = Math.max(-1, Math.min(1, sample * gain));
        pcm[index++] = value < 0 ? value * 32768 : value * 32767;
      }
    }
    segment = undefined;
    loud = 0;
    onAudio(new Uint8Array(pcm.buffer));
  };
}

export async function openLiveMicrophone({ signal, onSpeech, onAudio, onLevel, onDisconnect }) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  let context;
  let processor;
  function close() {
    if (processor) {
      processor.onaudioprocess = null;
      processor.disconnect();
    }
    stream.getTracks().forEach((track) => track.stop());
    if (context && context.state !== 'closed') void context.close();
    signal.removeEventListener('abort', close);
  }
  if (signal.aborted) {
    close();
    return;
  }
  signal.addEventListener('abort', close, { once: true });
  try {
    context = new AudioContext({ sampleRate: 16000 });
    const source = context.createMediaStreamSource(stream);
    processor = context.createScriptProcessor(1024, 1, 1);
    const segment = createSpeechSegmenter({
      onSpeech,
      onLevel,
      onAudio(bytes) {
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 8192)
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        onAudio(btoa(binary));
      },
    });
    processor.onaudioprocess = (event) => segment(event.inputBuffer.getChannelData(0));
    source.connect(processor);
    processor.connect(context.destination);
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', onDisconnect, { once: true });
    await context.resume();
  } catch (error) {
    close();
    throw error;
  }
}
