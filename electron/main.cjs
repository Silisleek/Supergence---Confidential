const {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
  shell,
  dialog,
  Notification,
  screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { spawn, fork } = require('child_process');
const net = require('net');
const { randomBytes } = require('crypto');
const { isTrustedApplicationUrl } = require('./navigation-policy.cjs');
const { installCrashHandler } = require('./crash-handler.cjs');
const {
  resolveCurrentInstanceIdentity,
  upsertInstanceRecord,
  listInstalledInstances,
  renameInstalledInstance,
} = require('./instance-registry.cjs');

const appDataRoot = app.getPath('appData');
const fallbackUserDataDir = process.env.SIS_USER_DATA_DIR
  ? path.resolve(process.env.SIS_USER_DATA_DIR)
  : path.join(appDataRoot, 'Supergence');
let currentInstance = resolveCurrentInstanceIdentity({
  isPackaged: app.isPackaged,
  execPath: process.execPath,
  appVersion: app.getVersion(),
  defaultUserDataDir: fallbackUserDataDir,
});

// Set Application User Model ID per instance so multiple Supergences stay isolated on Windows Taskbar
app.name = currentInstance.name || 'Supergence';
app.setAppUserModelId(
  app.isPackaged ? `com.supergence.sis.${currentInstance.id}` : 'com.supergence.sis',
);

const defaultUserDataDir = currentInstance.userDataDir;
app.setPath('userData', defaultUserDataDir);

// Dynamic user-defined path loader
function loadStoragePaths() {
  const canonicalRoot =
    process.platform === 'win32' ? 'C:\\Supergence' : path.join(os.homedir(), '.supergence');
  const configLocations = [
    ...(process.env.PORTABLE_EXECUTABLE_DIR
      ? [path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'supergence-config.json')]
      : []),
    path.join(canonicalRoot, 'supergence-config.json'),
    path.join(defaultUserDataDir, 'supergence-config.json'),
    path.join(path.dirname(process.execPath), 'supergence-config.json'),
    path.join(__dirname, '../supergence-config.json'),
  ];

  let loadedConfig = {};
  for (const loc of configLocations) {
    try {
      if (fs.existsSync(loc)) {
        loadedConfig = JSON.parse(fs.readFileSync(loc, 'utf8'));
        console.log(`[Config] Loaded user paths from: ${loc}`);
        break;
      }
    } catch (_) {}
  }

  const useDefaultCanonical =
    process.platform === 'win32' &&
    (!app.isPackaged ||
      currentInstance.installDir.toLowerCase().endsWith('\\supergence') ||
      currentInstance.installDir.toLowerCase().endsWith('\\programs\\supergence'));
  const defaultData = useDefaultCanonical
    ? 'C:\\Supergence\\data'
    : path.join(defaultUserDataDir, 'data');
  const defaultWs = useDefaultCanonical
    ? 'C:\\Supergence\\workspace'
    : path.join(defaultUserDataDir, 'workspace');

  const dataDir = process.env.SIS_DATA_DIR || loadedConfig.dataPath || defaultData;
  const workspaceDir = process.env.SIS_WORKSPACE_DIR || loadedConfig.workspacePath || defaultWs;
  return {
    userDataDir: defaultUserDataDir,
    appDataDataDir: dataDir,
    appDataWorkspaceDir: workspaceDir,
    loadedConfig,
  };
}

let { userDataDir, appDataDataDir, appDataWorkspaceDir, loadedConfig } = loadStoragePaths();

const desktopLogDir = path.join(userDataDir, 'logs');
const desktopLogPath = path.join(desktopLogDir, 'desktop.log');
let lastBackendError = '';
let lastBackendExit = '';

function writeDesktopLog(level, message) {
  const line = `[${new Date().toISOString()}] [${level}] ${message}`;
  if (level === 'ERROR') console.error(message);
  else console.log(message);
  try {
    if (!fs.existsSync(desktopLogDir)) fs.mkdirSync(desktopLogDir, { recursive: true });
    if (fs.existsSync(desktopLogPath) && fs.statSync(desktopLogPath).size > 2 * 1024 * 1024) {
      fs.writeFileSync(desktopLogPath, '', 'utf8');
    }
    fs.appendFileSync(desktopLogPath, `${line}\n`, 'utf8');
  } catch (_) {}
}

let mainWindow = null;
let startupWindow = null;
let tray = null;
let trayAutostartItem = null;
let backendProcess = null;
let backendGeneration = 0;
let backendEverReady = false;
let backendRestartCount = 0;
let backendRestartTimer = null;
const MAX_BACKEND_RESTARTS = 5;
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const isolatedTest = !app.isPackaged && process.env.SIS_ISOLATED_DESKTOP_TEST === '1';

installCrashHandler({
  userDataDir,
  writeDesktopLog,
  getMainWindow: () => mainWindow,
  getContext: () => ({ lastBackendExit, lastBackendError }),
});

// Disallow remote debugging ports or inspector flags in production
if (!isDev) {
  const disallowedFlags = [
    '--remote-debugging-port',
    '--remote-debugging-pipe',
    '--inspect',
    '--inspect-brk',
    '--inspect-port',
  ];
  for (const arg of process.argv) {
    if (disallowedFlags.some((flag) => arg.toLowerCase().startsWith(flag))) {
      console.error('[Security] Remote debugging flags are strictly disallowed in production.');
      app.quit();
      process.exit(1);
    }
  }
}
const desktopAutostartExecutable =
  app.isPackaged && process.platform === 'win32'
    ? process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
    : '';
let desktopAutostartEnabled = false;
let PORT = 3008;
let activeBackendPort = PORT;
let beaconProcess = null;

function findFreePort(startPort = 3008) {
  return new Promise((resolve) => {
    const tryPort = (port) => {
      const probe = net.createServer();
      probe.unref();
      probe.once('error', () => tryPort(port + 1));
      probe.listen(port, '127.0.0.1', () => {
        probe.close(() => resolve(port));
      });
    };
    tryPort(startPort);
  });
}

function updateInstanceTitleAndTray() {
  const portLabel = activeBackendPort ? `localhost:${activeBackendPort}` : 'starting';
  const titleText = `${currentInstance.name} — ${portLabel} (Beta)`;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(titleText);
  }
  if (tray) {
    tray.setToolTip(`${currentInstance.name} (${portLabel})`);
  }
}

function startInstanceBeacon() {
  if (beaconProcess) return;
  let beaconScript = path.join(__dirname, 'instance-beacon.cjs');
  if (app.isPackaged) {
    const unpackedBeacon = path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'electron',
      'instance-beacon.cjs',
    );
    if (fs.existsSync(unpackedBeacon)) beaconScript = unpackedBeacon;
  }
  if (!fs.existsSync(beaconScript)) return;
  try {
    beaconProcess = spawn(process.execPath, [beaconScript], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        SUPERGENCE_INSTANCE_ID: currentInstance.id,
        SUPERGENCE_INSTANCE_NAME: currentInstance.name,
        SUPERGENCE_INSTALL_DIR: currentInstance.installDir,
        SUPERGENCE_USER_DATA_DIR: userDataDir,
        SUPERGENCE_EXEC_PATH: currentInstance.executablePath,
        SUPERGENCE_VERSION: currentInstance.version,
        SUPERGENCE_APP_PID: String(process.pid),
        SUPERGENCE_APP_PORT: String(activeBackendPort),
      },
    });
    beaconProcess.unref();
  } catch (err) {
    writeDesktopLog('WARN', `[Desktop] Failed to start instance beacon: ${err.message}`);
  }
}
const sessionSecret = randomBytes(32).toString('hex');
const trustedUrl = (url) =>
  isTrustedApplicationUrl(url, { backendPort: activeBackendPort, development: false });

function trustedSender(event) {
  return Boolean(
    mainWindow &&
    !mainWindow.isDestroyed() &&
    event.sender === mainWindow.webContents &&
    event.senderFrame === mainWindow.webContents.mainFrame &&
    trustedUrl(event.senderFrame.url),
  );
}

function trustedIpcOn(channel, handler) {
  ipcMain.on(channel, (event, ...args) => {
    if (trustedSender(event)) handler(event, ...args);
  });
}

function trustedIpcHandle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trustedSender(event)) throw new Error('Untrusted desktop IPC sender.');
    return handler(event, ...args);
  });
}

// Initialize user AppData storage structure without importing repository data.
function initializeAppDataStorage() {
  const subdirs = [
    'conversations',
    'memory',
    'theories',
    'research',
    'rules',
    'skills/learned',
    'tools/custom',
    'rsi',
    'improvement',
  ];

  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });
  if (!fs.existsSync(appDataDataDir)) fs.mkdirSync(appDataDataDir, { recursive: true });
  if (!fs.existsSync(appDataWorkspaceDir)) fs.mkdirSync(appDataWorkspaceDir, { recursive: true });

  for (const sub of subdirs) {
    const full = path.join(appDataDataDir, sub);
    if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
  }

  console.log(`[AppData] Storage active at: ${appDataDataDir}`);
  return { userDataDir, appDataDataDir, appDataWorkspaceDir };
}

// Window bounds state file
const stateFilePath = path.join(userDataDir, 'window-state.json');

function loadWindowState() {
  try {
    if (fs.existsSync(stateFilePath)) {
      return JSON.parse(fs.readFileSync(stateFilePath, 'utf8'));
    }
  } catch (e) {
    console.warn('[Desktop] Could not read window state:', e.message);
  }
  return { width: 1400, height: 900, isMaximized: false };
}

function saveWindowState() {
  if (!mainWindow) return;
  try {
    const isMax = mainWindow.isMaximized();
    let bounds = { isMaximized: isMax };
    if (!isMax) {
      bounds = { ...mainWindow.getBounds(), isMaximized: false };
    }
    fs.writeFileSync(stateFilePath, JSON.stringify(bounds, null, 2));
  } catch (e) {
    console.warn('[Desktop] Could not save window state:', e.message);
  }
}

function clearBackendRestart() {
  if (!backendRestartTimer) return;
  clearTimeout(backendRestartTimer);
  backendRestartTimer = null;
}

function scheduleBackendRestart() {
  if (app.isQuitting) return;
  if (backendRestartCount >= MAX_BACKEND_RESTARTS) {
    writeDesktopLog('ERROR', '[Desktop] Backend restart limit reached.');
    dialog.showErrorBox(
      'Supergence stopped',
      `The local service stopped and did not recover after ${MAX_BACKEND_RESTARTS} attempts.\n\nLogs: ${desktopLogPath}`,
    );
    return;
  }
  const delay = Math.min(30000, 1000 * 2 ** backendRestartCount);
  backendRestartCount += 1;
  writeDesktopLog(
    'INFO',
    `[Desktop] Restarting backend in ${delay}ms (attempt ${backendRestartCount}).`,
  );
  clearBackendRestart();
  backendRestartTimer = setTimeout(async () => {
    backendRestartTimer = null;
    if (app.isQuitting) return;
    const ok = await ensureBackendRunning();
    if (!ok) {
      scheduleBackendRestart();
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        loadApplication();
      } catch (error) {
        writeDesktopLog('ERROR', `[Desktop] Reload after restart failed: ${error.message}`);
      }
    }
  }, delay);
}

// Start a dedicated backend; do not trust an unrelated local service on the port.
async function ensureBackendRunning() {
  const generation = ++backendGeneration;
  if (backendProcess) {
    const previous = backendProcess;
    backendProcess = null;
    try {
      previous.kill('SIGTERM');
    } catch (_) {}
  }
  console.log('[Desktop] Starting internal SIS Express server...');
  initializeAppDataStorage();
  PORT = await findFreePort(3008);
  activeBackendPort = PORT;
  let serverScript = path.join(__dirname, '../server/index.js');
  let loaderScript = path.join(__dirname, '../server/security/loader-hook.js');
  if (app.isPackaged) {
    const unpackedScript = path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'server',
      'index.js',
    );
    const unpackedLoader = path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'server',
      'security',
      'loader-hook.js',
    );
    const appScript = path.join(process.resourcesPath, 'app', 'server', 'index.js');
    const appLoader = path.join(process.resourcesPath, 'app', 'server', 'security', 'loader-hook.js');
    if (fs.existsSync(unpackedScript)) {
      serverScript = unpackedScript;
      loaderScript = unpackedLoader;
    } else if (fs.existsSync(appScript)) {
      serverScript = appScript;
      loaderScript = appLoader;
    }
  }

  const env = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: isDev ? 'development' : 'production',
    SIS_DATA_DIR: appDataDataDir,
    SIS_WORKSPACE_DIR: appDataWorkspaceDir,
    SUPERGENCE_APPDATA: userDataDir,
    SUPERGENCE_INSTANCE_ID: currentInstance.id,
    SUPERGENCE_INSTANCE_NAME: currentInstance.name,
    SUPERGENCE_INSTALL_DIR: currentInstance.installDir,
    SIS_SESSION_SECRET: sessionSecret,
    SIS_DESKTOP_SESSION: '1',
    SIS_LIVE_CONTROL: process.platform === 'win32' && process.env.SIS_LIVE_CONTROL !== '0'
      ? '1' : process.env.SIS_LIVE_CONTROL,
    SIS_AUTOSTART_EXECUTABLE: desktopAutostartExecutable,
    ELECTRON_RUN_AS_NODE: '1',
  };

  lastBackendError = '';
  lastBackendExit = '';
  let attemptReady = false;

  try {
    const execArgv = fs.existsSync(loaderScript)
      ? ['--import', pathToFileURL(loaderScript).href]
      : [];
    writeDesktopLog('INFO', `[Desktop] Forking backend: ${serverScript}`);
    backendProcess = fork(serverScript, [], {
      env,
      execArgv,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    backendProcess.stdout?.on('data', (data) => {
      const text = data.toString().trim();
      if (text) writeDesktopLog('BACKEND', text);
    });
    backendProcess.stderr?.on('data', (data) => {
      const text = data.toString().trim();
      if (text) {
        lastBackendError = text.split(/\r?\n/).slice(-6).join('\n');
        writeDesktopLog('ERROR', `[SIS-Backend-Err] ${text}`);
      }
    });

    backendProcess.on('exit', (code, signal) => {
      if (generation !== backendGeneration) return;
      lastBackendExit = `code=${code}, signal=${signal || 'none'}`;
      writeDesktopLog('INFO', `[Desktop] Backend exited with code ${code}, signal ${signal}`);
      backendProcess = null;
      if (app.isQuitting || !attemptReady) return;
      scheduleBackendRestart();
    });
  } catch (err) {
    lastBackendError = err.message || String(err);
    writeDesktopLog('ERROR', `[Desktop] Failed to fork backend server: ${lastBackendError}`);
    return false;
  }

  // Readiness is sent over the private child-process IPC channel after listen succeeds.
  const child = backendProcess;
  return await new Promise((resolve) => {
    const finish = (ok) => {
      child.removeListener('message', onMessage);
      child.removeListener('exit', onExit);
      child.removeListener('error', onError);
      resolve(ok);
    };
    const onMessage = (message) => {
      if (
        message?.type !== 'supergence-backend-ready' ||
        !Number.isInteger(message.port) ||
        message.port < 1 ||
        message.port > 65535
      )
        return;
      activeBackendPort = message.port;
      attemptReady = true;
      backendEverReady = true;
      backendRestartCount = 0;
      if (!isolatedTest) upsertInstanceRecord({
        id: currentInstance.id,
        name: currentInstance.name,
        installDir: currentInstance.installDir,
        userDataDir,
        dataDir: appDataDataDir,
        executablePath: currentInstance.executablePath,
        version: currentInstance.version,
        port: activeBackendPort,
        pid: process.pid,
        status: 'running',
      });
      updateInstanceTitleAndTray();
      if (!isolatedTest) startInstanceBeacon();
      finish(true);
    };
    const onExit = () => finish(false);
    const onError = () => finish(false);
    child.on('message', onMessage);
    child.once('exit', onExit);
    child.once('error', onError);
  });
}

function createStartupWindow() {
  startupWindow = new BrowserWindow({
    width: 520,
    height: 260,
    resizable: false,
    title: 'Starting Supergence',
    backgroundColor: '#f0edf8',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  startupWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  startupWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  startupWindow.on('closed', () => {
    startupWindow = null;
    if (!mainWindow && !app.isQuitting) app.quit();
  });
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Starting Supergence</title><style>body{margin:0;background:#f0edf8;color:#27213b;font:16px system-ui;padding:38px}h1{font-size:24px;margin:0 0 16px}p{line-height:1.55;color:#5e566f}</style><h1>Starting Supergence</h1><p>Starting local services. This can take longer when your computer is busy or low on memory.</p><p>You can close this window to cancel startup.</p></html>`;
  void startupWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function getSanitizedWindowState() {
  const savedState = loadWindowState();

  // Guard against multi-monitor disconnection leaving window off-screen
  try {
    const displays = screen.getAllDisplays();
    if (savedState.x !== undefined && savedState.y !== undefined) {
      const isVisible = displays.some((d) => {
        const { x, y, width, height } = d.bounds;
        return (
          savedState.x >= x - 50 &&
          savedState.x < x + width - 100 &&
          savedState.y >= y - 50 &&
          savedState.y < y + height - 100
        );
      });
      if (!isVisible) {
        delete savedState.x;
        delete savedState.y;
      }
    }
  } catch (_) {}

  // Responsive defaults bounded to the primary display's workArea
  try {
    const primary = screen.getPrimaryDisplay();
    const { width: maxW, height: maxH } = primary.workAreaSize;
    if (!savedState.width || savedState.width > maxW) {
      savedState.width = Math.min(1400, Math.max(900, Math.floor(maxW * 0.95)));
    }
    if (!savedState.height || savedState.height > maxH) {
      savedState.height = Math.min(900, Math.max(580, Math.floor(maxH * 0.92)));
    }
  } catch (_) {
    savedState.width = savedState.width || 1280;
    savedState.height = savedState.height || 800;
  }

  return savedState;
}

function createMainWindow() {
  const savedState = getSanitizedWindowState();

  const iconPath = path.join(__dirname, '../resources/icon.ico');
  const pngIconPath = path.join(__dirname, '../resources/icon.png');
  const appIcon = fs.existsSync(iconPath) ? iconPath : pngIconPath;

  mainWindow = new BrowserWindow({
    width: savedState.width,
    height: savedState.height,
    x: savedState.x,
    y: savedState.y,
    minWidth: 800,
    minHeight: 560,
    frame: true, // Native Windows frame with caption buttons, snap layouts, and multi-monitor dragging
    autoHideMenuBar: true, // Clean modern appearance without legacy menu bar
    backgroundColor: '#050608',
    backgroundMaterial: 'mica', // Windows 11 Mica glass effect
    show: false, // Show once ready-to-show
    icon: appIcon,
    title: `${currentInstance.name} (Beta)`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
      devTools: isDev,
    },
  });

  // Block DevTools shortcuts in production to protect proprietary source code
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!isDev) {
      const isDevKey =
        input.key === 'F12' ||
        (input.control && input.shift && ['I', 'J', 'C', 'i', 'j', 'c'].includes(input.key)) ||
        (input.control && ['u', 'U'].includes(input.key));
      if (isDevKey) {
        event.preventDefault();
      }
    }
  });

  // Block context menu inspection in production
  mainWindow.webContents.on('context-menu', (event) => {
    if (!isDev) {
      event.preventDefault();
    }
  });

  // Grant microphone and media permissions for speech dictation on Windows
  mainWindow.webContents.session.setPermissionCheckHandler((_webContents, permission) => {
    if (['media', 'microphone', 'audio-capture'].includes(permission)) {
      return true;
    }
    return false;
  });

  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (['media', 'microphone', 'audio-capture'].includes(permission)) {
      callback(true);
      return;
    }
    callback(false);
  });

  if (savedState.isMaximized) {
    mainWindow.maximize();
  }

  // Window state listeners
  mainWindow.on('maximize', () => {
    mainWindow.webContents.send('window-maximized-change', true);
    saveWindowState();
  });

  mainWindow.on('unmaximize', () => {
    mainWindow.webContents.send('window-maximized-change', false);
    saveWindowState();
  });

  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Never create a privileged desktop window for arbitrary content.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (
        parsed.protocol === 'http:' &&
        ['127.0.0.1', 'localhost'].includes(parsed.hostname) &&
        parsed.port === String(activeBackendPort) &&
        (parsed.pathname.startsWith('/workspace/') || parsed.pathname === '/guide.html')
      ) {
        const preview = new BrowserWindow({
          width: 1100,
          height: 800,
          parent: mainWindow,
          webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
        });
        preview.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        const restrictPreview = (event, nextUrl, _isInPlace, isMainFrame = true) => {
          if (!isMainFrame) return;
          try {
            const next = new URL(nextUrl);
            if (
              next.origin === parsed.origin &&
              (next.pathname.startsWith('/workspace/') || next.pathname === '/guide.html')
            )
              return;
          } catch (_) {}
          event.preventDefault();
        };
        preview.webContents.on('will-navigate', restrictPreview);
        preview.webContents.on('will-redirect', restrictPreview);
        void preview.loadURL(parsed.href);
      } else if (['http:', 'https:'].includes(parsed.protocol))
        void shell.openExternal(parsed.href);
    } catch (_) {}
    return { action: 'deny' };
  });
  const restrictNavigation = (event, url, _isInPlace, isMainFrame = true) => {
    let loginUrl = false;
    try {
      const parsed = new URL(url);
      loginUrl =
        parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
        parsed.port === String(activeBackendPort) &&
        parsed.pathname === '/sleek-login' &&
        !parsed.username &&
        !parsed.password;
    } catch (_) {}
    if (isMainFrame && !trustedUrl(url) && !loginUrl) event.preventDefault();
  };
  mainWindow.webContents.on('will-navigate', restrictNavigation);
  mainWindow.webContents.on('will-redirect', restrictNavigation);

  // Load URL
  loadApplication();
}

async function loadApplication() {
  console.log(`[Desktop] Loading Express Frontend: http://127.0.0.1:${activeBackendPort}`);
  mainWindow.loadURL(`http://127.0.0.1:${activeBackendPort}/__session?token=${sessionSecret}`);
}

function createTray() {
  const iconPath = path.join(__dirname, '../resources/icon.ico');
  const pngIconPath = path.join(__dirname, '../resources/icon.png');
  const trayIconPath = fs.existsSync(iconPath) ? iconPath : pngIconPath;

  try {
    tray = new Tray(trayIconPath);
    tray.setToolTip('Supergence // SIS 1.0 Superintelligence');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Supergence Cockpit',
        click: () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Open AppData Storage Folder',
        click: () => {
          shell.openPath(userDataDir);
        },
      },
      {
        label: 'Reload Interface',
        click: () => {
          if (mainWindow) mainWindow.reload();
        },
      },
      ...(isDev
        ? [
            {
              label: 'Toggle Developer Tools',
              click: () => {
                if (mainWindow) mainWindow.webContents.toggleDevTools();
              },
            },
          ]
        : []),
      {
        id: 'autostart',
        label: 'Start on System Boot',
        type: 'checkbox',
        checked: desktopAutostartExecutable
          ? desktopAutostartEnabled
          : app.getLoginItemSettings
            ? app.getLoginItemSettings().openAtLogin
            : false,
        click: async (item) => {
          if (app.setLoginItemSettings && !desktopAutostartExecutable) {
            app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--boot'] });
          }
          const mgr = await getAutostartManager();
          if (mgr) {
            if (item.checked) mgr.enable();
            else mgr.disable();
            desktopAutostartEnabled = mgr.getStatus().enabled;
            item.checked = desktopAutostartEnabled;
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Supergence',
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ]);

    trayAutostartItem = contextMenu.getMenuItemById('autostart');
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) {
          mainWindow.focus();
        } else {
          mainWindow.show();
        }
      }
    });
  } catch (err) {
    console.warn('[Desktop] Could not create system tray icon:', err.message);
  }
}

// ─── IPC Handlers for Window Caption Controls ───
trustedIpcOn('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

trustedIpcHandle('window-maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  } else {
    mainWindow.maximize();
    return true;
  }
});

trustedIpcOn('window-close', () => {
  if (mainWindow) mainWindow.close();
});

trustedIpcHandle('window-is-maximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

// AppData Storage IPC Handlers
trustedIpcOn('open-appdata-folder', () => {
  shell.openPath(userDataDir);
});

trustedIpcHandle('get-appdata-path', () => {
  return userDataDir;
});

// Storage and Path Customization IPC Handlers
trustedIpcHandle('get-storage-paths', () => {
  return {
    userDataDir,
    dataDir: appDataDataDir,
    workspaceDir: appDataWorkspaceDir,
    installDir: app.getAppPath(),
  };
});

trustedIpcHandle('browse-directory', async (_event, defaultPath) => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Directory for Supergence',
    defaultPath: defaultPath || userDataDir,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

trustedIpcHandle('set-storage-paths', async (_event, newPaths) => {
  try {
    const configPath =
      process.platform === 'win32'
        ? 'C:\\Supergence\\supergence-config.json'
        : path.join(userDataDir, 'supergence-config.json');
    const existing = fs.existsSync(configPath)
      ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
      : {};
    const updated = {
      ...existing,
      dataPath: newPaths.dataPath || appDataDataDir,
      workspacePath: newPaths.workspacePath || appDataWorkspaceDir,
      updatedAt: new Date().toISOString(),
    };
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf8');
    } catch (_) {}
    try {
      const fallbackConfig = path.join(userDataDir, 'supergence-config.json');
      fs.writeFileSync(fallbackConfig, JSON.stringify(updated, null, 2), 'utf8');
    } catch (_) {}

    // Update active runtime variables
    appDataDataDir = updated.dataPath;
    appDataWorkspaceDir = updated.workspacePath;
    initializeAppDataStorage();

    return { success: true, paths: updated };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

trustedIpcOn('open-path', (_event, targetPath) => {
  if (targetPath && typeof targetPath === 'string') {
    try {
      const resolved = path.resolve(targetPath);
      if (fs.existsSync(resolved)) {
        const stat = fs.statSync(resolved);
        if (stat.isDirectory()) {
          shell.openPath(resolved);
        } else {
          shell.showItemInFolder(resolved);
        }
        return;
      }
    } catch (_) {}
  }
  shell.openPath(userDataDir);
});

  // Native notification API keeps titles and filenames out of executable shell code.
trustedIpcHandle('show-notification', async (_event, { title, body, silent } = {}) => {
  try {
    if (!Notification.isSupported())
      return { success: false, error: 'Native notifications are unavailable.' };
    const notice = new Notification({
      title: String(title || 'Supergence'),
      body: String(body || ''),
      silent: Boolean(silent),
    });
    notice.show();
    return { success: true, submitted: true, platform: process.platform };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Toggle DevTools IPC Handler (Allowed only in development)
trustedIpcOn('toggle-devtools', () => {
  if (isDev && mainWindow) {
    if (mainWindow.webContents.isDevToolsOpened()) {
      mainWindow.webContents.closeDevTools();
    } else {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  }
});

// Capture Screenshot IPC Handler
trustedIpcHandle('capture-screenshot', async () => {
  if (!mainWindow) return { success: false, error: 'No main window' };
  try {
    const img = await mainWindow.webContents.capturePage();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `screenshot-${timestamp}.png`;
    const workspaceDir = appDataWorkspaceDir || path.join(userDataDir, 'workspace');
    const filepath = path.join(workspaceDir, filename);
    const fs = require('fs');
const { pathToFileURL } = require('url');
    if (!fs.existsSync(workspaceDir)) fs.mkdirSync(workspaceDir, { recursive: true });
    fs.writeFileSync(filepath, img.toPNG());
    return { success: true, path: filepath, filename, workspaceDir };
  } catch (err) {
    console.error('[Desktop] Screenshot capture failed:', err.message);
    return { success: false, error: err.message };
  }
});

// Autostart helper for Electron desktop
async function getAutostartManager() {
  try {
    let autostartUrl = pathToFileURL(path.join(__dirname, '../server/services/autostartManager.js')).href;
    if (app.isPackaged) {
      const unpacked = path.join(
        process.resourcesPath,
        'app.asar.unpacked',
        'server',
        'services',
        'autostartManager.js',
      );
      if (fs.existsSync(unpacked)) {
        autostartUrl = pathToFileURL(unpacked).href;
      }
    }
    const mod = await import(autostartUrl);
    return new mod.AutostartManager({
      dataDir: appDataDataDir,
      desktopExecutable: desktopAutostartExecutable,
    });
  } catch (err) {
    console.warn('[Desktop] Could not load autostart manager:', err.message);
    return null;
  }
}

trustedIpcHandle('get-autostart-status', async () => {
  try {
    const mgr = await getAutostartManager();
    if (mgr) {
      const status = mgr.getStatus();
      const loginSettings = app.getLoginItemSettings ? app.getLoginItemSettings() : null;
      return {
        ...status,
        electronOpenAtLogin: loginSettings?.openAtLogin ?? false,
      };
    }
  } catch (_) {}
  const settings = app.getLoginItemSettings ? app.getLoginItemSettings() : { openAtLogin: false };
  return {
    eligible: ['win32', 'darwin', 'linux'].includes(process.platform),
    platform: process.platform,
    platformLabel:
      process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux',
    enabled: settings.openAtLogin,
  };
});

trustedIpcHandle('set-autostart-status', async (_event, enabled) => {
  try {
    if (app.setLoginItemSettings && !desktopAutostartExecutable) {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        args: ['--boot'],
      });
    }
    const mgr = await getAutostartManager();
    if (mgr) {
      const result = enabled ? mgr.enable() : mgr.disable();
      desktopAutostartEnabled = mgr.getStatus().enabled;
      if (trayAutostartItem) trayAutostartItem.checked = desktopAutostartEnabled;
      return result;
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function watchLivePatchManifest() {
  const manifestPath = path.join(userDataDir, 'live-patch', 'manifest.json');
  let lastSeenTick = null;
  try {
    if (fs.existsSync(manifestPath)) {
      const initial = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      lastSeenTick = initial?.tick ?? null;
    }
  } catch {}

  const handleUpdate = () => {
    try {
      if (!fs.existsSync(manifestPath)) return;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!manifest || manifest.tick === lastSeenTick) return;
      lastSeenTick = manifest.tick;
      writeDesktopLog('INFO', `[LiveUpdate] Detected live ${manifest.mode || 'update'} to v${manifest.version || ''}`);

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.reloadIgnoringCache();
      }

      if (manifest.requiresRestart && Notification.isSupported()) {
        const iconPath = path.join(__dirname, '../resources/icon.ico');
        const pngIconPath = path.join(__dirname, '../resources/icon.png');
        const note = new Notification({
          title: 'Supergence Updated',
          body: `Supergence v${manifest.version || ''} was installed. Click to restart Supergence and apply core updates.`,
          icon: fs.existsSync(iconPath) ? iconPath : pngIconPath,
        });
        note.on('click', () => {
          app.relaunch();
          app.exit(0);
        });
        note.show();
      }
    } catch {}
  };

  try {
    fs.watchFile(manifestPath, { interval: 1500 }, handleUpdate);
  } catch {}
}

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  console.log('[Desktop] Another instance of Supergence is already active. Terminating.');
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    createStartupWindow();
    if (!(await ensureBackendRunning())) {
      if (app.isQuitting) return;
      if (startupWindow && !startupWindow.isDestroyed()) startupWindow.close();
      const details = [
        'The local backend stopped before it was ready.',
        lastBackendExit ? `Exit: ${lastBackendExit}` : '',
        lastBackendError ? `\nDetails:\n${lastBackendError.slice(-500)}` : '',
        `\nLogs: ${desktopLogPath}`,
      ]
        .filter(Boolean)
        .join('\n');
      dialog.showErrorBox('Supergence could not start', details);
      app.quit();
      return;
    }
    if (app.isQuitting) return;
    createMainWindow();
    if (process.env.SIS_LIVE_CONTROL === '1' ||
        (process.platform === 'win32' && process.env.SIS_LIVE_CONTROL !== '0')) {
      require('./live/window.cjs').installLive({
        main: () => mainWindow, trusted: trustedSender, port: () => activeBackendPort, secret: sessionSecret,
      });
    }
    if (startupWindow && !startupWindow.isDestroyed()) startupWindow.close();
    const autostartManager = await getAutostartManager();
    if (autostartManager && !isolatedTest) {
      autostartManager.autoEnrollIfEligible();
      desktopAutostartEnabled = autostartManager.getStatus().enabled;
    }
    createTray();
    watchLivePatchManifest();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });
}

trustedIpcHandle('get-instances', async () => {
  return {
    current: { ...currentInstance, port: activeBackendPort, pid: process.pid, status: 'running' },
    instances: listInstalledInstances(currentInstance.id),
  };
});

trustedIpcHandle('rename-instance', async (_event, { id, name } = {}) => {
  const updated = renameInstalledInstance(id || currentInstance.id, name);
  if ((id || currentInstance.id) === currentInstance.id) {
    currentInstance.name = updated.name;
    app.name = updated.name;
    updateInstanceTitleAndTray();
  }
  return { success: true, instance: updated };
});

// Cleanup on exit
app.on('before-quit', () => {
  app.isQuitting = true;
  clearBackendRestart();
  saveWindowState();
  try {
    if (!isolatedTest) upsertInstanceRecord({
      id: currentInstance.id,
      name: currentInstance.name,
      installDir: currentInstance.installDir,
      userDataDir,
      executablePath: currentInstance.executablePath,
      version: currentInstance.version,
      port: 0,
      pid: 0,
      status: 'stopped',
    });
  } catch {}
  if (backendProcess) {
    try {
      backendProcess.kill('SIGTERM');
    } catch {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
