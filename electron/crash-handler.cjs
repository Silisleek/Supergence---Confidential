const fs = require('fs');
const path = require('path');
const os = require('os');
const { app, crashReporter, dialog, shell } = require('electron');

const MAX_CRASH_FILES = 20;

function pruneCrashLogs(crashDir) {
  try {
    const files = fs
      .readdirSync(crashDir)
      .filter((name) => name.startsWith('crash-') && name.endsWith('.log'))
      .sort()
      .reverse();
    for (const stale of files.slice(MAX_CRASH_FILES)) {
      try {
        fs.unlinkSync(path.join(crashDir, stale));
      } catch {}
    }
  } catch {}
}

function formatCrashReport(kind, detail, context = {}) {
  const mem = process.memoryUsage();
  const lines = [
    `Supergence Crash Report (${kind})`,
    `Timestamp: ${new Date().toISOString()}`,
    `App Version: ${app.getVersion()} (Packaged: ${app.isPackaged})`,
    `Platform: ${process.platform} ${process.arch} (${os.release()})`,
    `Electron: ${process.versions.electron} | Node: ${process.versions.node}`,
    `Uptime: ${Math.round(process.uptime())}s`,
    `Memory RSS: ${Math.round(mem.rss / 1048576)} MB | Heap Used: ${Math.round(mem.heapUsed / 1048576)} MB`,
    context.lastBackendExit ? `Last Backend Exit: ${context.lastBackendExit}` : '',
    context.lastBackendError ? `Last Backend Error: ${context.lastBackendError.slice(-600)}` : '',
    '',
    'Details:',
    typeof detail === 'string' ? detail : detail?.stack || detail?.message || JSON.stringify(detail, null, 2),
  ];
  return lines.filter((l) => l !== '').join('\n');
}

function installCrashHandler({ userDataDir, writeDesktopLog, getMainWindow, getContext }) {
  const crashDir = path.join(userDataDir, 'crashes');
  try {
    fs.mkdirSync(crashDir, { recursive: true });
    crashReporter.start({
      productName: 'Supergence',
      companyName: 'Supergence',
      submitURL: '',
      uploadToServer: false,
      compress: false,
    });
  } catch {}

  let dialogOpen = false;

  const recordCrash = (kind, detail) => {
    const ctx = typeof getContext === 'function' ? getContext() : {};
    const report = formatCrashReport(kind, detail, ctx);
    if (typeof writeDesktopLog === 'function') {
      writeDesktopLog('ERROR', `[CrashHandler] ${kind}: ${report.split('\n').slice(-3).join(' ')}`);
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportPath = path.join(crashDir, `crash-${stamp}.log`);
    try {
      fs.mkdirSync(crashDir, { recursive: true });
      fs.writeFileSync(reportPath, report, 'utf8');
      pruneCrashLogs(crashDir);
    } catch {}
    return reportPath;
  };

  const promptRecovery = (title, summary, reportPath) => {
    if (dialogOpen || app.isQuitting) return;
    dialogOpen = true;
    try {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      const choice = dialog.showMessageBoxSync(win && !win.isDestroyed() ? win : undefined, {
        type: 'error',
        title,
        message: title,
        detail: `${summary}\n\nCrash report saved to:\n${reportPath}`,
        buttons: ['Restart Supergence', 'Open Crash Logs', 'Quit'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      if (choice === 0) {
        app.relaunch();
        app.exit(0);
      } else if (choice === 1) {
        shell.openPath(crashDir).catch(() => {});
      } else {
        app.exit(1);
      }
    } catch {
      app.exit(1);
    } finally {
      dialogOpen = false;
    }
  };

  process.on('uncaughtException', (err) => {
    const reportPath = recordCrash('uncaughtException', err);
    promptRecovery(
      'Supergence encountered an unexpected error',
      err?.message || 'An unhandled main-process error occurred.',
      reportPath,
    );
  });

  process.on('unhandledRejection', (reason) => {
    recordCrash('unhandledRejection', reason instanceof Error ? reason : String(reason));
  });

  app.on('render-process-gone', (_event, webContents, details) => {
    if (app.isQuitting || details?.reason === 'clean-exit') return;
    const reportPath = recordCrash('render-process-gone', details);
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    if (win && !win.isDestroyed() && win.webContents === webContents && details?.reason !== 'oom') {
      writeDesktopLog?.('WARN', '[CrashHandler] Reloading window after renderer termination...');
      win.reload();
      return;
    }
    promptRecovery(
      'Supergence window stopped responding',
      `Renderer exited (${details?.reason || 'unknown'}, code ${details?.exitCode ?? 'n/a'}).`,
      reportPath,
    );
  });

  app.on('child-process-gone', (_event, details) => {
    if (app.isQuitting || details?.reason === 'clean-exit') return;
    recordCrash('child-process-gone', details);
  });

  return { crashDir, recordCrash };
}

module.exports = { installCrashHandler };
