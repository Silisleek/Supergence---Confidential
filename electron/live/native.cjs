const { spawn } = require('node:child_process');
const path = require('node:path');
const { StringDecoder } = require('node:string_decoder');

function windowsRequest(request, signal, progress = () => {}) {
  let child;
  const streaming = request.op === 'stream' || request.op === 'watch';
  const speech = ['stream', 'listen', 'transcribe'].includes(request.op);
  const result = new Promise((resolve) => {
    if (
      process.platform !== 'win32' ||
      signal.aborted ||
      (speech && process.env.SIS_ISOLATED_DESKTOP_TEST === '1' &&
        process.env.SIS_LIVE_MIC_CHECK !== '1')
    ) {
      resolve({ ok: false, message: 'Windows control unavailable.' });
      return;
    }
    const exe = path
      .join(__dirname, '../../dist/WindowsLive.exe')
      .replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    const {
      SystemRoot,
      WINDIR,
      LOCALAPPDATA,
      APPDATA,
      TEMP,
      USERPROFILE,
      ProgramFiles,
      ProgramData,
    } = process.env;
    child = spawn(exe, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        SystemRoot,
        WINDIR,
        LOCALAPPDATA,
        APPDATA,
        TEMP,
        USERPROFILE,
        ProgramFiles,
        ProgramData,
      },
    });
    const decoder = new StringDecoder('utf8');
    let pending = '',
      settled = false,
      bytes = 0;
    const timeout = setTimeout(
      () =>
        finish({
          ok: false,
          message: speech
            ? 'Microphone stopped. Try again.'
            : 'Timed out. Check the window for any changes.',
        }),
      streaming ? 8000 : speech ? 35000 : 13500,
    );
    function cancel() {
      finish({ ok: false, message: 'Stopped. Check the app for changes already made.' });
    }
    function finish(value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      child.stdin.end();
      child.stdout.destroy();
      if (child.exitCode === null) child.kill();
      resolve(value);
    }
    signal.addEventListener('abort', cancel, { once: true });
    child.once('error', () =>
      finish({ ok: false, message: 'Windows helper unavailable. Rebuild Supergence.' }),
    );
    child.stdin.on('error', () => finish({ ok: false, message: 'Windows input unavailable.' }));
    child.once('close', () => finish({ ok: false, message: 'No verified result. Check the app.' }));
    child.stdout.on('data', (chunk) => {
      bytes = streaming ? Buffer.byteLength(pending) + chunk.length : bytes + chunk.length;
      if (bytes > (['inspect', 'desktop', 'watch'].includes(request.op) ? 2100000 : 262144))
        return cancel();
      pending += decoder.write(chunk);
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (settled) return;
        try {
          const value = JSON.parse(line);
          if (typeof value.ok === 'boolean') finish(value);
          else if (speech || streaming) {
            if (streaming && (value.listening || value.watching)) clearTimeout(timeout);
            progress(value);
          }
        } catch {
          cancel();
        }
      }
    });
    child.stdin.write(JSON.stringify(request) + '\n');
  });
  return {
    result,
    finish: () => {
      if (child?.stdin.writable) child.stdin.write('finish\n');
    },
  };
}
module.exports = { windowsRequest };
