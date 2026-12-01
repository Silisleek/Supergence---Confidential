#!/usr/bin/env node

/**
 * Supergence — Autonomous Intelligence & AREM Memory Operating Environment
 * Universal Self-Bootstrapping CLI
 */

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import http from 'node:http';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Styling & Color Output Helper
const isColor = !process.env.NO_COLOR && Boolean(process.stdout.isTTY || process.env.FORCE_COLOR);

const c = {
  bold: (s) => (isColor ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s) => (isColor ? `\x1b[90m${s}\x1b[0m` : s),
  green: (s) => (isColor ? `\x1b[32m${s}\x1b[0m` : s),
  cyan: (s) => (isColor ? `\x1b[36m${s}\x1b[0m` : s),
  yellow: (s) => (isColor ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s) => (isColor ? `\x1b[31m${s}\x1b[0m` : s),
  magenta: (s) => (isColor ? `\x1b[35m${s}\x1b[0m` : s),
};

// Determine if running in a local clone/dev repo or a global installation
const isLocalDevRepo =
  !ROOT_DIR.includes('node_modules') &&
  fs.existsSync(path.join(ROOT_DIR, 'server')) &&
  (fs.existsSync(path.join(ROOT_DIR, '.env')) || fs.existsSync(path.join(ROOT_DIR, 'data')));

const userHomeDir = process.env.SUPERGENCE_HOME || path.join(os.homedir(), '.supergence');

let effectiveEnvPath;
let effectiveDataDir;
let effectiveWorkspaceDir;

if (isLocalDevRepo) {
  effectiveEnvPath = path.join(ROOT_DIR, '.env');
  effectiveDataDir = process.env.SIS_DATA_DIR || path.join(ROOT_DIR, 'data');
  effectiveWorkspaceDir = process.env.SIS_WORKSPACE_DIR || path.join(ROOT_DIR, 'workspace');
} else {
  effectiveEnvPath = path.join(userHomeDir, '.env');
  effectiveDataDir = process.env.SIS_DATA_DIR || path.join(userHomeDir, 'data');
  effectiveWorkspaceDir = process.env.SIS_WORKSPACE_DIR || path.join(userHomeDir, 'workspace');

  try {
    fs.mkdirSync(effectiveDataDir, { recursive: true });
    fs.mkdirSync(effectiveWorkspaceDir, { recursive: true });
  } catch (_) {}

  if (!fs.existsSync(effectiveEnvPath)) {
    const envExamplePath = path.join(ROOT_DIR, '.env.example');
    if (fs.existsSync(envExamplePath)) {
      try {
        fs.copyFileSync(envExamplePath, effectiveEnvPath);
      } catch (_) {}
    }
  }
}

process.env.SIS_DATA_DIR = effectiveDataDir;
process.env.SIS_WORKSPACE_DIR = effectiveWorkspaceDir;

dotenv.config({ path: effectiveEnvPath });

const { default: autostartManager } = await import('../server/services/autostartManager.js');
const { default: installationManager } = await import('../server/services/installationManager.js');

const subCommand = (process.argv[2] || '').toLowerCase();
const isVerbose =
  process.argv.includes('--verbose') || process.argv.includes('-V') || process.env.DEBUG === '1';

// Version
if (process.argv.includes('--version') || process.argv.includes('-v')) {
  console.log(`supergence ${installationManager.getCurrentVersion()}`);
  process.exit(0);
}

// Help
if (process.argv.includes('--help') || process.argv.includes('-h') || subCommand === 'help') {
  console.log(`
${c.bold('Supergence')} — Autonomous Intelligence & AREM Memory Operating Environment

${c.bold('USAGE')}
  $ supergence [command] [flags]

${c.bold('COMMANDS')}
  ${c.cyan('(default)')}       Launch the workspace engine & interface
  ${c.cyan('update')}          Update Supergence to latest build and migrate data
  ${c.cyan('check-update')}    Check online release channels for updates
  ${c.cyan('status')}          Display environment, database, and process status
  ${c.cyan('doctor')}          Verify system prerequisites and health
  ${c.cyan('restart')}         Restart the active background instance
  ${c.cyan('stop')}            Stop the active background instance

${c.bold('FLAGS')}
  -p, --port <number>   Server port ${c.dim('(default: 3009)')}
  -h, --help            Show CLI documentation
  -v, --version         Show installed version
  --headless            Start server without auto-opening a browser
  --force               Force reinstallation on update
  --verbose, -V         Output raw internal server logs
  --status-autostart    Check system boot registration status
  --install-autostart   Register Supergence to auto-boot on startup
  --uninstall-autostart Unregister from system startup

${c.bold('EXAMPLES')}
  $ supergence
  $ supergence -p 8080 --headless
  $ supergence update
  $ supergence doctor
`);
  process.exit(0);
}

// Status Command
if (subCommand === 'status' || process.argv.includes('--status')) {
  const existing = await installationManager.detectExistingInstallation();
  const remote = await installationManager.checkRemoteUpdate(2000);
  const autostart = autostartManager.getStatus();

  const statusLabel =
    remote.status === 'update-available'
      ? c.yellow(`v${remote.latestVersion} available`)
      : c.green('up to date');

  const instanceLabel = existing.runningInstance.isRunning
    ? c.green(
        `Online · port ${existing.runningInstance.port} (PID ${existing.runningInstance.pid || 'active'})`,
      )
    : c.dim('Offline');

  const autostartLabel = autostart.enabled
    ? c.green(`Enabled (${autostart.method})`)
    : c.dim('Disabled');

  console.log(`
${c.bold('Supergence Environment Status')}

  ${c.dim('Version')}        ${existing.installedVersion} ${c.dim(`(${existing.installType})`)} · ${statusLabel}
  ${c.dim('Home')}           ${existing.homeDir}
  ${c.dim('Config')}         ${existing.envExists ? c.green('Configured (.env)') : c.yellow('Missing (.env)')}
  ${c.dim('Data')}           ${existing.dataDir} ${c.dim(`(${existing.existingDatabases.length} database${existing.existingDatabases.length === 1 ? '' : 's'})`)}
  ${c.dim('Workspaces')}     ${existing.workspaceDir} ${c.dim(`(${existing.existingWorkspacesCount} project${existing.existingWorkspacesCount === 1 ? '' : 's'})`)}
  ${c.dim('Instance')}       ${instanceLabel}
  ${c.dim('Autostart')}      ${autostartLabel}
`);
  process.exit(0);
}

// Doctor Command
if (subCommand === 'doctor' || process.argv.includes('--doctor')) {
  console.log(`\n${c.bold('Supergence Health Diagnostics')}\n`);
  const report = await installationManager.diagnose();

  for (const check of report.checks) {
    const mark = check.ok ? c.green('✔') : c.red('✖');
    const name = check.name.padEnd(26);
    console.log(`  ${mark}  ${name} ${c.dim(check.detail)}`);
  }

  const result = report.allOk
    ? c.green('All systems operational.')
    : c.yellow('Some checks require attention.');

  console.log(`\n  ${c.bold('Result:')} ${result}\n`);
  process.exit(report.allOk ? 0 : 1);
}

// Check-Update Command
if (subCommand === 'check-update' || process.argv.includes('--check-update')) {
  console.log(c.dim('Checking release channels...'));
  const remote = await installationManager.checkRemoteUpdate();

  console.log(`
${c.bold('Supergence Release Status')}

  ${c.dim('Installed:')}  v${remote.currentVersion}
  ${c.dim('Latest:')}     v${remote.latestVersion}
`);

  if (remote.updateAvailable) {
    console.log(
      `  ${c.yellow('Update available.')} Run ${c.bold('supergence update')} to upgrade.\n`,
    );
  } else {
    console.log(`  ${c.green('✔')} Supergence is on the latest release.\n`);
  }
  process.exit(0);
}

// Update Command
if (subCommand === 'update' || process.argv.includes('--update')) {
  const force = process.argv.includes('--force');
  console.log(`\n${c.bold('Supergence Updater')}\n`);

  const existing = await installationManager.detectExistingInstallation();
  console.log(`  ${c.dim('Current:')}  v${existing.installedVersion} (${existing.installType})`);

  const remote = await installationManager.checkRemoteUpdate();
  console.log(`  ${c.dim('Latest:')}   v${remote.latestVersion}`);

  if (!remote.updateAvailable && !force) {
    console.log(`\n  ${c.green('✔')} Already up to date.`);
    const migration = installationManager.migrateEnvironment();
    if (migration.addedKeys?.length) {
      console.log(
        `  ${c.green('✔')} Synchronized ${migration.addedKeys.length} new environment settings.`,
      );
    }
    console.log(`  ${c.dim('Use --force to reinstall if needed.')}\n`);
    process.exit(0);
  }

  console.log(`\n  ${c.cyan('Updating to v' + remote.latestVersion + '...')}`);
  const result = await installationManager.performUpdate({ force, restart: true });

  if (result.success) {
    console.log(`  ${c.green('✔')} Successfully updated to v${result.toVersion}`);
    if (result.migration?.addedKeys?.length) {
      console.log(
        `  ${c.green('✔')} Migrated ${result.migration.addedKeys.length} new configuration settings`,
      );
    }
    if (result.restarted) {
      console.log(
        `  ${c.green('✔')} Restarted active instance on port ${existing.runningInstance.port}`,
      );
    } else {
      console.log(`\n  Run ${c.bold('supergence')} to launch your updated workspace.\n`);
    }
    process.exit(0);
  } else {
    console.error(`\n  ${c.red('✖ Update failed:')} ${result.error || 'Unknown error'}`);
    if (result.output && isVerbose) console.error(result.output);
    process.exit(1);
  }
}

// Stop Command
if (subCommand === 'stop' || process.argv.includes('--stop')) {
  const result = await installationManager.stopRunningInstance();
  if (result.success) {
    console.log(`${c.green('✔')} Supergence stopped (PID ${result.pid}).`);
  } else {
    console.log(`${c.dim('No active instance was running.')}`);
  }
  process.exit(0);
}

// Restart Command
if (subCommand === 'restart' || process.argv.includes('--restart')) {
  const stopped = await installationManager.stopRunningInstance();
  if (stopped.success) {
    console.log(`${c.dim('Stopped previous instance (PID ' + stopped.pid + ').')}`);
  }
}

// Autostart Flags
if (process.argv.includes('--status-autostart')) {
  const status = autostartManager.getStatus();
  console.log(`\n${c.bold('Supergence Autostart Status')}`);
  console.log(`  ${c.dim('Platform')}    ${status.platformLabel} (${status.platform})`);
  console.log(`  ${c.dim('Method')}      ${status.method}`);
  console.log(
    `  ${c.dim('Status')}      ${status.enabled ? c.green('Enabled') : c.dim('Disabled')}`,
  );
  if (status.registeredPaths?.length) {
    console.log(`  ${c.dim('Paths')}`);
    status.registeredPaths.forEach((p) => console.log(`    ${c.dim('-')} ${p}`));
  }
  console.log('');
  process.exit(0);
}

if (process.argv.includes('--install-autostart') || process.argv.includes('--enable-autostart')) {
  const result = autostartManager.enable();
  if (result.success) {
    console.log(`${c.green('✔')} ${result.message}`);
    process.exit(0);
  } else {
    console.error(`${c.red('✖')} ${result.error}`);
    process.exit(1);
  }
}

if (
  process.argv.includes('--uninstall-autostart') ||
  process.argv.includes('--disable-autostart')
) {
  const result = autostartManager.disable();
  if (result.success) {
    console.log(`${c.green('✔')} ${result.message}`);
    process.exit(0);
  } else {
    console.error(`${c.red('✖')} ${result.error}`);
    process.exit(1);
  }
}

// 1. Verify Node.js version
const nodeVersion = process.versions.node;
const majorVersion = parseInt(nodeVersion.split('.')[0], 10);
if (majorVersion < 20) {
  console.error(
    `\n${c.red('✖ Error:')} Node.js v${nodeVersion} detected. Supergence requires Node.js 20 or higher.\n` +
      `  Please upgrade Node.js at https://nodejs.org\n`,
  );
  process.exit(1);
}

// 2. Discover existing installation and synchronize environment
const existingInstallation = await installationManager.detectExistingInstallation();
installationManager.migrateEnvironment();

// 3. Auto-install dependencies if node_modules is missing
const nodeModulesPath = path.join(ROOT_DIR, 'node_modules');
if (!fs.existsSync(nodeModulesPath)) {
  console.log(c.dim('Installing dependencies...'));
  try {
    execSync('npm install', { cwd: ROOT_DIR, stdio: isVerbose ? 'inherit' : 'ignore' });
  } catch (err) {
    console.error(`${c.red('✖ Error installing dependencies:')} ${err.message}`);
    process.exit(1);
  }
}

// 4. Ensure client build or dev readiness
const distPath = path.join(ROOT_DIR, 'dist');
if (!fs.existsSync(distPath)) {
  try {
    execSync('npm run build', { cwd: ROOT_DIR, stdio: isVerbose ? 'inherit' : 'ignore' });
  } catch (_) {}
}

// 5. Cross-platform browser launcher
function openBrowser(url) {
  const startCommands = {
    darwin: `open "${url}"`,
    win32: `start "" "${url}"`,
    linux: `xdg-open "${url}"`,
  };
  const cmd = startCommands[process.platform] || `xdg-open "${url}"`;
  try {
    execSync(cmd, { stdio: 'ignore' });
  } catch (_) {}
}

// 6. Auto-enroll autostart if eligible
autostartManager.autoEnrollIfEligible();

// 7. Check if an active instance is already running
async function checkExistingInstance(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 400 }, (res) =>
      resolve(res.statusCode === 200),
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

const portArgIndex = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
const cliPort =
  portArgIndex !== -1 && process.argv[portArgIndex + 1]
    ? parseInt(process.argv[portArgIndex + 1], 10)
    : null;
const configuredPort = cliPort || parseInt(process.env.PORT, 10) || 3009;
const candidatePorts = cliPort
  ? [cliPort]
  : [configuredPort, 3009, 3008].filter((p, i, a) => a.indexOf(p) === i);

let activeRunningPort = null;
for (const p of candidatePorts) {
  if (await checkExistingInstance(p)) {
    activeRunningPort = p;
    break;
  }
}

const currentVer = installationManager.getCurrentVersion();

if (activeRunningPort) {
  const pidInfo = existingInstallation.runningInstance.pid
    ? ` (PID ${existingInstallation.runningInstance.pid})`
    : '';

  console.log(`
  ${c.bold('Supergence')} ${c.dim(`v${currentVer}`)}

  ${c.yellow('●')} An active instance is already running on port ${activeRunningPort}${pidInfo}.
  ${c.dim('➜')}  ${c.bold('Workspace:')}  ${c.cyan(`http://127.0.0.1:${activeRunningPort}/`)}

  ${c.dim('Commands:')}
    supergence restart    Restart instance
    supergence stop       Stop instance
`);

  if (!process.argv.includes('--no-open') && !process.argv.includes('--headless')) {
    openBrowser(`http://127.0.0.1:${activeRunningPort}`);
  }
  process.exit(0);
}

// 8. Launch Backend Engine
console.log(c.dim(`\n  Starting Supergence engine (port ${configuredPort})...`));
const startTime = Date.now();
const serverScript = path.join(ROOT_DIR, 'server', 'index.js');
const loaderScript = pathToFileURL(path.join(ROOT_DIR, 'server', 'security', 'loader-hook.js')).href;
const serverProcess = spawn(process.execPath, ['--import', loaderScript, serverScript], {
  cwd: ROOT_DIR,
  stdio: ['inherit', 'pipe', isVerbose ? 'inherit' : 'pipe'],
  env: {
    ...process.env,
    PORT: String(configuredPort),
    SIS_DATA_DIR: effectiveDataDir,
    SIS_WORKSPACE_DIR: effectiveWorkspaceDir,
    SIS_ALLOW_VITE_ORIGIN: '1',
    SIS_DESKTOP_SESSION: '0',
  },
});

installationManager.recordRuntimeInstance(configuredPort, serverProcess.pid);

let bannerShown = false;
let shuttingDown = false;
let startupOutput = '';

serverProcess.on('error', (err) => {
  installationManager.clearRuntimeInstance();
  console.error(c.red(`\n  [Error] Failed to start Supergence engine: ${err.message}`));
  process.exit(1);
});

serverProcess.on('exit', (code, signal) => {
  installationManager.clearRuntimeInstance();
  if (shuttingDown) return;
  if (!bannerShown) {
    const reason = signal ? `signal ${signal}` : `exit code ${code ?? 1}`;
    console.error(c.red(`\n  [Error] Supergence engine exited before becoming ready (${reason}).`));
    process.exit(code && code !== 0 ? code : 1);
  }
  process.exit(code ?? 0);
});

if (!isVerbose && serverProcess.stderr) {
  serverProcess.stderr.on('data', (chunk) => {
    // Only forward meaningful errors, skip routine Node experimental warnings
    const text = chunk.toString();
    if (!text.includes('ExperimentalWarning')) {
      process.stderr.write(chunk);
    }
  });
}

serverProcess.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  startupOutput = (startupOutput + text).slice(-4096);

  if (isVerbose) {
    process.stdout.write(chunk);
  }

  const sessionMatch = startupOutput.match(
    /http:\/\/127\.0\.0\.1:\d+\/__session\?token=[a-f0-9]{64}(?=\s|$)/i,
  );

  if (sessionMatch && !bannerShown) {
    bannerShown = true;
    const sessionUrl = sessionMatch[0];
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    const localUrl = `http://127.0.0.1:${configuredPort}/`;

    console.log(`
  ${c.bold('Supergence')} ${c.dim(`v${currentVer}`)}

  ${c.green('➜')}  ${c.bold('Local:')}    ${c.cyan(localUrl)}
  ${c.dim('➜')}  ${c.dim('Session:')}  ${c.dim(sessionUrl)}
  ${c.dim('➜')}  ${c.dim('Home:')}     ${c.dim(effectiveDataDir)}

  ${c.green('✔')} Ready in ${duration}s. ${c.dim('(Press Ctrl+C to stop)')}
`);

    // Non-blocking update notice check
    installationManager
      .checkRemoteUpdate(1500)
      .then((remote) => {
        if (remote.updateAvailable) {
          console.log(
            `  ${c.yellow('●')} Update available: ${remote.currentVersion} → ${c.bold(remote.latestVersion)} ${c.dim('(run `supergence update`)')}\n`,
          );
        }
      })
      .catch(() => {});

    if (!process.argv.includes('--no-open') && !process.argv.includes('--headless')) {
      setTimeout(() => openBrowser(sessionUrl), 600);
    }
  }
});

function cleanup() {
  shuttingDown = true;
  installationManager.clearRuntimeInstance();
  serverProcess.kill('SIGTERM');
  console.log(`\n${c.dim('Supergence stopped.')}`);
  setTimeout(() => process.exit(0), 400);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
