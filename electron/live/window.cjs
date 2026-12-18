const { BrowserWindow, ipcMain, globalShortcut, screen, app, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { createController } = require('./controller.cjs');
const { startVoiceSession } = require('./voice-session.cjs');
const { windowsRequest } = require('./native.cjs');
const { prepareSpeech, transcribeLive } = require('./transcribe.cjs');
const { readWindowsText } = require('./ocr.cjs');

function installLive({ main, trusted, port, secret }) {
  const page = pathToFileURL(path.join(__dirname, '../../dist/live.html')).href;
  const toggle = 'CommandOrControl+Shift+Space';
  const stop = 'CommandOrControl+Shift+Backspace';
  let win,
    session,
    opening = false,
    task,
    ownsToggle = false,
    ownsStop = false,
    consent = 0,
    voiceAccess,
    voiceSession,
    overlayId;
  const compact = process.platform === 'win32' && !process.argv.includes('--legacy-live');
  const send = (data) => {
    if (win && !win.isDestroyed()) win.webContents.send('live:event', data);
  };
  const cleanup = () => {
    consent++;
    voiceAccess = undefined;
    void voiceSession?.stop();
    voiceSession = null;
    session?.handle('end');
    if (ownsStop) globalShortcut.unregister(stop);
    ownsStop = false;
    session = null;
    win = null;
  };
  const workspace = (action, signal) =>
    new Promise((resolve) => {
      const id = randomUUID();
      const timer = setTimeout(
        () => finish({ ok: false, message: 'Workspace did not confirm. Check Supergence.' }),
        4500,
      );
      function cancel() {
        finish({ ok: false, message: 'Stopped.' });
      }
      function finish(result) {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        if (task?.id === id) task = null;
        resolve(result);
      }
      task = { id, finish };
      signal.addEventListener('abort', cancel, { once: true });
      if (!main() || main().isDestroyed() || signal.aborted) return cancel();
      main().show();
      main().webContents.send('live:workspace', { id, action });
    });
  ipcMain.on('live:workspace-result', (event, id, result) => {
    if (trusted(event) && task?.id === id && typeof result?.message === 'string')
      task.finish({ ok: result.ok === true, message: result.message.slice(0, 180) });
  });
  async function model(body, signal) {
    // Allow the planner to return its provider error before the IPC caller times out.
    const deadline = AbortSignal.timeout(body ? 58000 : 3000);
    const response = await fetch('http://127.0.0.1:' + port() + '/api/live/plan', {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.any([signal, deadline]),
      headers: {
        authorization: 'Bearer ' + secret,
        'content-type': 'application/json',
        'x-sis-live': secret,
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch((error) => {
      if (!deadline.aborted || signal.aborted) throw error;
      return null;
    });
    if (!response) return { error: 'The vision model didn’t respond. Local commands are ready.' };
    if (!response.ok) {
      if (response.status === 409)
        return { error: 'Model settings changed. Review the provider again.' };
      if (response.status === 502) return { error: (await response.json()).error };
      return { error: 'Model unavailable. Check provider settings.' };
    }
    return response.json();
  }

  function place(height) {
    const current = win.getBounds();
    const area = screen.getDisplayMatching(current).workArea;
    const h = Math.min(area.height, Math.max(62, Math.min(610, Math.round(height))));
    win.setBounds({
      ...current,
      y: Math.max(area.y, Math.min(current.y, area.y + area.height - h)),
      height: h,
    });
  }
  async function open() {
    if (win) {
      win.show();
      win.focus();
      send({ focus: true });
      return;
    }
    if (opening || !main() || main().isDestroyed()) return;
    opening = true;
    try {
      const { planLiveAction } = await import('../../client/scripts/live-actions.js');
      const area = screen.getDisplayMatching(main().getBounds()).workArea;
      const width = Math.min(compact ? 344 : 560, area.width - 16);
      win = new BrowserWindow({
        title: 'Supergence Live',
        width,
        height: compact ? 146 : 178,
        x: area.x + Math.floor((area.width - width) / 2),
        y: area.y + 18,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        frame: false,
        transparent: true,
        show: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: true,
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webviewTag: false,
          devTools: false,
          backgroundThrottling: !compact,
          partition: 'supergence-live-' + randomUUID(),
        },
      });
      const own = win;
      if (compact) own.setContentProtection(true);
      const handle = own.getNativeWindowHandle();
      overlayId = process.platform !== 'win32' ? undefined
        : String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE());
      session = createController({
        plan: planLiveAction, workspace, model, readText: readWindowsText, notify: send, overlayId,
      });
      own.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      own.webContents.on('will-navigate', (event) => event.preventDefault());
      own.webContents.on('will-attach-webview', (event) => event.preventDefault());
      own.webContents.on('render-process-gone', () => {
        if (!own.isDestroyed()) own.destroy();
      });
      const microphoneAllowed = (wc, perm, details) =>
        compact && Boolean(voiceSession) && win === own && wc === own.webContents &&
        wc.getURL() === page && perm === 'media' && details.isMainFrame !== false;
      own.webContents.session.setPermissionCheckHandler((wc, permission, _origin, details) =>
        microphoneAllowed(wc, permission, details) && details.mediaType === 'audio',
      );
      own.webContents.session.setPermissionRequestHandler((wc, permission, callback, details) =>
        callback(microphoneAllowed(wc, permission, details) &&
          details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'),
      );
      own.webContents.ipc.handle('live:compact', (event) =>
        event.senderFrame === own.webContents.mainFrame && compact,
      );
      own.on('closed', () => {
        if (win === own) cleanup();
      });
      ownsStop = globalShortcut.register(stop, () => {
        consent++;
        void stopListening().then((result) => send({ stopped: result?.message }));
      });
      await own.loadURL(page);
      if (win !== own) return;
      own.show();
      own.focus();
      send({ focus: true, shortcut: ownsStop });
    } catch {
      win?.destroy();
      main()?.webContents.send('live:unavailable');
    } finally {
      opening = false;
    }
  }

  function stopListening() {
    const current = voiceSession;
    voiceSession = null;
    return current?.stop() || session?.handle('stop') || Promise.resolve();
  }

  ipcMain.handle('live:command', async (event, type, payload) => {
    if (
      !win ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== page ||
      !session
    )
      throw new Error('Invalid Live sender');
    if (type === 'resize' && Number.isFinite(payload)) {
      place(payload);
      return;
    }
    if (type === 'voiceCapture') return voiceSession?.listening();
    if (type === 'voiceSignal') return voiceSession?.signal();
    if (type === 'voiceAudio') {
      if (voiceSession && typeof payload === 'string' && payload.length > 2000 &&
        payload.length <= 700000 && /^[A-Za-z0-9+/]+={0,2}$/.test(payload))
        await voiceSession.audio(payload);
      return;
    }
    if (type !== 'finish') consent++;
    if (type === 'utterance') {
      if (!app.isPackaged && process.env.SIS_LIVE_AUTOMATION === '1') {
        send({ thinking: true });
        let digest = payload?.digest;
        if (!digest && payload?.useConfiguredModel) {
          const info = await model(null, new AbortController().signal).catch(() => null);
          if (info?.digest) digest = info.digest;
        }
        const result = await session.handle('utterance', { ...payload, digest });
        send({ voiceResult: result });
        return result;
      }
      return;
    }
    if (type === 'stop') return stopListening();
    if (type === 'approve' && voiceSession) return voiceSession.approve(payload);
    if (type === 'voice') {
      if (!compact || (!app.isPackaged && process.env.SIS_ISOLATED_DESKTOP_TEST === '1' &&
        process.env.SIS_LIVE_MIC_CHECK !== '1'))
        return { ok: false, message: 'Microphone unavailable in this session.' };
      if (voiceSession) return { ok: true, streaming: true };
      if (!voiceAccess) {
        const turn = consent;
        const current = win;
        const provider = await model(null, AbortSignal.timeout(3000)).catch(() => null);
        if (turn !== consent || win !== current) return;
        const canShare = Boolean(provider?.digest);
        const result = await dialog.showMessageBox(current, {
          type: 'question',
          title: 'Supergence Live',
          message: 'Start hands-free Live?',
          detail: canShare
            ? 'The microphone stays on until you stop or close Live. Windows transcribes locally. For visual requests, Supergence can send your words, a desktop image and active app controls to ' +
            provider.model + ' at ' + provider.url + '. Live can navigate and move windows automatically. Other action proposals stay visible for review.'
            : 'The microphone stays on until you stop or close Live. Windows transcribes locally. Configure a vision model for desktop vision.',
          buttons: canShare ? ['Cancel', 'Use microphone', 'Use microphone and desktop vision']
            : ['Cancel', 'Use microphone'],
          cancelId: 0,
          defaultId: 1,
          noLink: true,
        });
        if (turn !== consent || win !== current || !result.response)
          return { ok: false, message: 'Microphone off.' };
        voiceAccess = { digest: canShare && result.response === 2 ? provider.digest : undefined };
      }
      const listening = startVoiceSession({
        controller: session,
        microphone: transcribeLive,
        prepareSpeech,
        browserAudio: true,
        watchDesktop: (signal, update) => windowsRequest({ op: 'watch', id: overlayId }, signal, update),
        notify: send,
        digest: voiceAccess.digest,
        ended: (result) => {
          if (voiceSession !== listening) return;
          voiceSession = null;
          send({ stopped: result.message });
        },
      });
      voiceSession = listening;
      return { ok: true, streaming: true, browserAudio: true };
    }
    if (type === 'listen') {
      if (!app.isPackaged && process.env.SIS_ISOLATED_DESKTOP_TEST === '1')
        return { ok: false, message: 'Microphone disabled for automated tests.' };
      const turn = consent;
      const current = win;
      const result = await dialog.showMessageBox(current, {
        type: 'question',
        title: 'Supergence Live',
        message: 'Use your microphone for this instruction?',
        detail:
          'Windows will process speech locally until you stop, switch away or reach 35 seconds.',
        buttons: ['Cancel', 'Use microphone once'],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
      });
      if (turn !== consent || win !== current || result.response !== 1 || !current.isFocused())
        return { ok: false, message: 'Microphone off.' };
      send({ startingMic: true });
    }
    if (type === 'end') {
      win.destroy();
      return;
    }
    return session.handle(type, payload);
  });
  ipcMain.on('live:open', (event) => {
    if (trusted(event)) void open();
  });
  if (process.argv.includes('--open-live')) void open();
  ownsToggle = globalShortcut.register(toggle, () => void open());
  main().on('closed', () => win?.destroy());
  app.on('before-quit', () => {
    if (ownsToggle) globalShortcut.unregister(toggle);
    win?.destroy();
  });
}
module.exports = { installLive };
