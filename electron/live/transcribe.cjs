const { execFile } = require('node:child_process');
const { availableParallelism } = require('node:os');
const path = require('node:path');
const { windowsRequest } = require('./native.cjs');

const waiting = new WeakMap();

function wave(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function startDecoder(signal, context) {
  if (!process.env.LOCALAPPDATA || signal.aborted) return null;
  const root = path.join(process.env.LOCALAPPDATA, 'Supergence', 'LiveSpeech');
  const executable = path.join(root, 'whisper-cli.exe');
  const model = path.join(root, 'ggml-base.en-q5_1.bin');
  const { SystemRoot, WINDIR, TEMP, TMP } = process.env;
  let child;
  const result = new Promise(resolve => {
    // The CLI loads the model before reading stdin. A non-dash output name enables
    // transcript stdout for piped audio. No file output format is requested.
    child = execFile(executable, [
      '-m', model, '-f', '-', '-of', 'voice', '-l', 'en', '-nt', '-np', '-ng',
      '-ac', String(context), '-bs', '1', '-bo', '1', '-nf',
      '--prompt', 'Supergence Live. Chrome, search results, first link, second link, Files, Team, Activity, Memory, Notepad, Calculator, Paint.',
      '-t', String(Math.min(6, availableParallelism())),
    ], {
      cwd: root, env: { SystemRoot, WINDIR, TEMP, TMP }, signal,
      windowsHide: true, timeout: 18000, maxBuffer: 65536,
    }, (error, stdout) => {
      if (error) return resolve(null);
      const text = stdout.replace(/\[[^\]\r\n]+\]|\([^()\r\n]+\)/g, '').trim();
      resolve({ ok: true, text: text.slice(0, 3000), engine: 'whisper' });
    });
    child.stdin.on('error', () => resolve(null));
  }).catch(() => null);
  return { child, result, context };
}

function prepareSpeech(signal) {
  if (waiting.has(signal)) return;
  const decoder = startDecoder(signal, 256);
  if (!decoder) return;
  waiting.set(signal, decoder);
  // Release a waiting process if the renderer never delivers a complete phrase.
  const expire = setTimeout(() => {
    if (waiting.get(signal) === decoder) {
      waiting.delete(signal);
      decoder.child?.kill();
    }
  }, 4500);
  expire.unref();
  decoder.result.then(() => clearTimeout(expire));
}

async function transcribe(request, signal) {
  if (signal.aborted) return { ok: false };
  const pcm = Buffer.from(request.text, 'base64');
  if (!pcm.length || pcm.length % 2 || pcm.length > 500000) return { ok: false };
  let decoder = waiting.get(signal);
  waiting.delete(signal);
  // One encoder frame spans 20 ms. Longer speech needs a larger context.
  const context = Math.max(256, Math.ceil(pcm.length / 640) + 64);
  if (decoder && context > decoder.context) {
    decoder.child?.kill();
    decoder = null;
  }
  decoder ??= startDecoder(signal, context);
  if (decoder?.child?.stdin?.writable) {
    decoder.child.stdin.end(wave(pcm));
    const result = await decoder.result;
    if (result) return result;
  }
  if (signal.aborted) return { ok: false };
  return windowsRequest(request, signal).result;
}

const transcribeLive = (request, signal) => ({ result: transcribe(request, signal) });
module.exports = { prepareSpeech, transcribeLive };
