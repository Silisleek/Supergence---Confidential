import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execSync, spawn } from 'node:child_process';
import { resolveStorageLocations } from './storageLocations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '../..');

/**
 * Supergence Installation & Lifecycle Update Manager
 *
 * Detects existing installations, user configurations, databases, and running instances.
 * Performs safe updates across global npm installations and source clones,
 * migrating user environments and preserving custom data with zero data loss.
 */
export class InstallationManager {
  constructor(options = {}) {
    this.rootDir = options.rootDir ? path.resolve(options.rootDir) : DEFAULT_ROOT_DIR;
    this.userHomeDir =
      options.userHomeDir || process.env.SUPERGENCE_HOME || path.join(os.homedir(), '.supergence');
    this.execPath = options.execPath || process.execPath;
    this.platform = options.platform || process.platform;
    this.runCommand = options.runCommand || execSync;
    this.fetchFn = options.fetchFn || globalThis.fetch;

    this.isLocalDevRepo =
      options.isLocalDevRepo !== undefined
        ? options.isLocalDevRepo
        : !this.rootDir.includes('node_modules') &&
          fs.existsSync(path.join(this.rootDir, 'server')) &&
          (fs.existsSync(path.join(this.rootDir, '.env')) ||
            fs.existsSync(path.join(this.rootDir, 'data')));

    const storage = resolveStorageLocations();
    if (this.isLocalDevRepo) {
      this.effectiveEnvPath =
        options.envPath || process.env.SIS_ENV_PATH || path.join(this.rootDir, '.env');
      this.effectiveDataDir =
        options.dataDir || process.env.SIS_DATA_DIR || storage.dataDir;
      this.effectiveWorkspaceDir =
        options.workspaceDir ||
        process.env.SIS_WORKSPACE_DIR ||
        storage.workspaceDir;
    } else {
      this.effectiveEnvPath =
        options.envPath || process.env.SIS_ENV_PATH || path.join(this.userHomeDir, '.env');
      this.effectiveDataDir =
        options.dataDir || process.env.SIS_DATA_DIR || storage.dataDir;
      this.effectiveWorkspaceDir =
        options.workspaceDir ||
        process.env.SIS_WORKSPACE_DIR ||
        storage.workspaceDir;
    }

    this.versionFile = path.join(this.effectiveDataDir, 'version.json');
    this.runtimeFile = path.join(this.effectiveDataDir, 'runtime.json');
  }

  /**
   * Semantic version comparison helper:
   * Returns:
   *   1  if v1 > v2
   *  -1  if v1 < v2
   *   0  if v1 === v2
   */
  compareSemver(v1, v2) {
    if (!v1 || !v2) return 0;
    const clean = (v) => String(v).replace(/^v/i, '').trim();
    const parse = (v) => {
      const parts = clean(v).split('-');
      const nums = parts[0].split('.').map((n) => parseInt(n, 10) || 0);
      while (nums.length < 3) nums.push(0);
      const prerelease = parts.slice(1).join('-');
      return { nums, prerelease };
    };

    const p1 = parse(v1);
    const p2 = parse(v2);

    for (let i = 0; i < 3; i++) {
      if (p1.nums[i] > p2.nums[i]) return 1;
      if (p1.nums[i] < p2.nums[i]) return -1;
    }

    // Identical numbers, check pre-release (standard: release > pre-release)
    if (!p1.prerelease && p2.prerelease) return 1;
    if (p1.prerelease && !p2.prerelease) return -1;
    if (p1.prerelease && p2.prerelease) {
      return p1.prerelease.localeCompare(p2.prerelease);
    }
    return 0;
  }

  /**
   * Returns current package version from root package.json
   */
  getCurrentVersion() {
    try {
      const pkgPath = path.join(this.rootDir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        return pkg.version || '1.0.0';
      }
    } catch (_) {}
    return '1.0.0';
  }

  /**
   * Determine the installation type:
   * 'git-repo' | 'global-npm' | 'local-dev'
   */
  detectInstallType() {
    const gitDir = path.join(this.rootDir, '.git');
    if (fs.existsSync(gitDir)) {
      return 'git-repo';
    }
    if (this.rootDir.includes('node_modules')) {
      return 'global-npm';
    }
    return this.isLocalDevRepo ? 'local-dev' : 'global-npm';
  }

  /**
   * Check if a server instance is running on the given port via HTTP health probe.
   */
  async checkPortAlive(port, timeoutMs = 800) {
    return new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: timeoutMs }, (res) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  }

  /**
   * Detect running instance details via runtime.json and port probing.
   */
  async detectRunningInstance(ports = [3009, 3008]) {
    let runtimeMeta = null;
    if (fs.existsSync(this.runtimeFile)) {
      try {
        runtimeMeta = JSON.parse(fs.readFileSync(this.runtimeFile, 'utf8'));
      } catch (_) {}
    }

    // Verify if recorded PID is alive
    let pidAlive = false;
    if (runtimeMeta?.pid) {
      try {
        process.kill(runtimeMeta.pid, 0);
        pidAlive = true;
      } catch (_) {
        pidAlive = false;
      }
    }

    const testPorts = runtimeMeta?.port
      ? [runtimeMeta.port, ...ports.filter((p) => p !== runtimeMeta.port)]
      : ports;

    for (const port of testPorts) {
      const alive = await this.checkPortAlive(port);
      if (alive) {
        return {
          isRunning: true,
          port,
          pid: runtimeMeta?.port === port && pidAlive ? runtimeMeta.pid : null,
          version: runtimeMeta?.version || null,
          url: `http://127.0.0.1:${port}`,
          startedAt: runtimeMeta?.startedAt || null,
        };
      }
    }

    // If port wasn't responding, but runtime.json exists and process is dead, clean up stale file
    if (fs.existsSync(this.runtimeFile) && !pidAlive) {
      try {
        fs.unlinkSync(this.runtimeFile);
      } catch (_) {}
    }

    return {
      isRunning: false,
      port: null,
      pid: null,
      version: null,
      url: null,
    };
  }

  /**
   * Record runtime server metadata when engine starts.
   */
  recordRuntimeInstance(port, pid = process.pid, version = null) {
    try {
      fs.mkdirSync(this.effectiveDataDir, { recursive: true });
      const meta = {
        pid,
        port,
        version: version || this.getCurrentVersion(),
        startedAt: new Date().toISOString(),
        url: `http://127.0.0.1:${port}`,
      };
      fs.writeFileSync(this.runtimeFile, JSON.stringify(meta, null, 2), 'utf8');
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Remove runtime instance metadata on engine shutdown.
   */
  clearRuntimeInstance() {
    try {
      if (fs.existsSync(this.runtimeFile)) {
        fs.unlinkSync(this.runtimeFile);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Get complete status of existing Supergence installation, configuration, and data.
   */
  async detectExistingInstallation() {
    const installType = this.detectInstallType();
    const installedVersion = this.getCurrentVersion();
    const homeExists = fs.existsSync(this.userHomeDir);
    const envExists = fs.existsSync(this.effectiveEnvPath);
    const dataDirExists = fs.existsSync(this.effectiveDataDir);
    const workspaceDirExists = fs.existsSync(this.effectiveWorkspaceDir);

    let previousVersion = null;
    let lastUpdated = null;
    if (fs.existsSync(this.versionFile)) {
      try {
        const vData = JSON.parse(fs.readFileSync(this.versionFile, 'utf8'));
        previousVersion = vData.version || null;
        lastUpdated = vData.updated || null;
      } catch (_) {}
    }

    // Inspect existing databases in dataDir
    const existingDatabases = [];
    if (dataDirExists) {
      try {
        const files = fs.readdirSync(this.effectiveDataDir);
        for (const file of files) {
          if (file.endsWith('.db') || file.endsWith('.sqlite')) {
            const stat = fs.statSync(path.join(this.effectiveDataDir, file));
            existingDatabases.push({
              name: file,
              sizeBytes: stat.size,
              modified: stat.mtime,
            });
          }
        }
      } catch (_) {}
    }

    // Inspect existing workspaces/projects
    let existingWorkspacesCount = 0;
    if (workspaceDirExists) {
      try {
        const entries = fs.readdirSync(this.effectiveWorkspaceDir, {
          withFileTypes: true,
        });
        existingWorkspacesCount = entries.filter((e) => e.isDirectory()).length;
      } catch (_) {}
    }

    const runningInstance = await this.detectRunningInstance();

    return {
      installType,
      installedVersion,
      previousVersion,
      lastUpdated,
      isFirstRun: !previousVersion && !envExists && !dataDirExists,
      rootDir: this.rootDir,
      homeDir: this.userHomeDir,
      envPath: this.effectiveEnvPath,
      envExists,
      dataDir: this.effectiveDataDir,
      dataDirExists,
      workspaceDir: this.effectiveWorkspaceDir,
      workspaceDirExists,
      existingDatabases,
      existingWorkspacesCount,
      runningInstance,
    };
  }

  /**
   * Check latest version available on NPM registry or Git upstream.
   */
  async checkRemoteUpdate(timeoutMs = 3000) {
    const currentVersion = this.getCurrentVersion();
    const installType = this.detectInstallType();

    try {
      if (installType === 'git-repo') {
        return await this._checkGitRemoteUpdate(currentVersion);
      }
      return await this._checkNpmRegistryUpdate(currentVersion, timeoutMs);
    } catch (err) {
      return {
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        status: 'offline',
        message: `Offline or registry unreachable: ${err.message}`,
        installType,
      };
    }
  }

  async _checkNpmRegistryUpdate(currentVersion, timeoutMs = 3000) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const res = await this.fetchFn('https://registry.npmjs.org/supergence/latest', {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeoutId);

      if (res.status === 404) {
        return {
          updateAvailable: false,
          currentVersion,
          latestVersion: currentVersion,
          status: 'unpublished',
          message: 'Pre-release / unpublished build (latest on npm not yet available).',
          installType: 'global-npm',
        };
      }

      if (!res.ok) {
        throw new Error(`Registry returned HTTP ${res.status}`);
      }

      const data = await res.json();
      const latestVersion = data.version || currentVersion;
      const cmp = this.compareSemver(latestVersion, currentVersion);
      const updateAvailable = cmp > 0;

      return {
        updateAvailable,
        currentVersion,
        latestVersion,
        status: updateAvailable ? 'update-available' : 'up-to-date',
        message: updateAvailable
          ? `Supergence update available: v${currentVersion} → v${latestVersion}`
          : `Supergence is up to date (v${currentVersion}).`,
        installType: 'global-npm',
      };
    } catch (err) {
      return {
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        status: 'offline',
        message: `Could not check npm registry: ${err.message}`,
        installType: 'global-npm',
      };
    }
  }

  async _checkGitRemoteUpdate(currentVersion) {
    try {
      const branch = this.runCommand('git rev-parse --abbrev-ref HEAD', {
        cwd: this.rootDir,
        encoding: 'utf8',
      }).trim();
      const remote = this.runCommand('git remote', {
        cwd: this.rootDir,
        encoding: 'utf8',
      })
        .trim()
        .split('\n')[0];

      if (!remote) {
        return {
          updateAvailable: false,
          currentVersion,
          latestVersion: currentVersion,
          status: 'no-remote',
          message: 'Local git repository has no configured remote.',
          installType: 'git-repo',
        };
      }

      // Non-blocking fetch
      try {
        this.runCommand(`git fetch --quiet ${remote} ${branch}`, {
          cwd: this.rootDir,
          timeout: 4000,
        });
      } catch (_) {}

      const localCommit = this.runCommand('git rev-parse HEAD', {
        cwd: this.rootDir,
        encoding: 'utf8',
      }).trim();
      const upstreamCommit = this.runCommand(`git rev-parse ${remote}/${branch}`, {
        cwd: this.rootDir,
        encoding: 'utf8',
      }).trim();

      const updateAvailable = localCommit !== upstreamCommit;
      return {
        updateAvailable,
        currentVersion,
        latestVersion: updateAvailable ? `${currentVersion}+git` : currentVersion,
        status: updateAvailable ? 'update-available' : 'up-to-date',
        message: updateAvailable
          ? `New commits found on ${remote}/${branch}`
          : `Local repository is up to date with ${remote}/${branch}`,
        installType: 'git-repo',
      };
    } catch (err) {
      return {
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        status: 'git-error',
        message: `Git update check failed: ${err.message}`,
        installType: 'git-repo',
      };
    }
  }

  /**
   * Safely migrates existing configuration, environment variables, and directories.
   * Preserves user customizations while seamlessly incorporating new settings.
   */
  migrateEnvironment() {
    const currentVersion = this.getCurrentVersion();
    const addedKeys = [];

    // 1. Ensure core directories exist
    fs.mkdirSync(this.effectiveDataDir, { recursive: true });
    fs.mkdirSync(this.effectiveWorkspaceDir, { recursive: true });
    fs.mkdirSync(path.join(this.effectiveDataDir, 'backups'), {
      recursive: true,
    });
    fs.mkdirSync(path.join(this.effectiveDataDir, 'logs'), { recursive: true });

    // 2. Parse example .env
    const envExamplePath = path.join(this.rootDir, '.env.example');
    let exampleContent = '';
    if (fs.existsSync(envExamplePath)) {
      exampleContent = fs.readFileSync(envExamplePath, 'utf8');
    }

    // 3. Auto-seed or migrate user .env
    if (!fs.existsSync(this.effectiveEnvPath)) {
      if (exampleContent) {
        fs.writeFileSync(this.effectiveEnvPath, exampleContent, 'utf8');
        addedKeys.push('*all*');
      }
    } else if (exampleContent) {
      // Existing .env found: extract existing keys
      const existingContent = fs.readFileSync(this.effectiveEnvPath, 'utf8');
      const existingKeys = new Set();
      for (const line of existingContent.split('\n')) {
        const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
        if (match) existingKeys.add(match[1]);
      }

      // Check for missing keys in .env.example and append them
      const exampleLines = exampleContent.split('\n');
      const toAppend = [];
      let pendingComments = [];

      for (const line of exampleLines) {
        if (line.trim().startsWith('#') || line.trim() === '') {
          pendingComments.push(line);
          continue;
        }
        const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
        if (match) {
          const key = match[1];
          if (!existingKeys.has(key)) {
            if (pendingComments.length > 0) {
              toAppend.push(...pendingComments);
            }
            toAppend.push(line);
            addedKeys.push(key);
          }
          pendingComments = [];
        } else {
          pendingComments = [];
        }
      }

      if (toAppend.length > 0) {
        const appendBlock =
          '\n# --- Auto-migrated by Supergence Update ---\n' + toAppend.join('\n') + '\n';
        fs.appendFileSync(this.effectiveEnvPath, appendBlock, 'utf8');
      }
    }

    // 4. Update version stamp
    const versionRecord = {
      version: currentVersion,
      updated: new Date().toISOString(),
      platform: this.platform,
      installType: this.detectInstallType(),
    };
    fs.writeFileSync(this.versionFile, JSON.stringify(versionRecord, null, 2), 'utf8');

    return {
      migrated: true,
      currentVersion,
      addedKeys,
      envPath: this.effectiveEnvPath,
      dataDir: this.effectiveDataDir,
      workspaceDir: this.effectiveWorkspaceDir,
    };
  }

  /**
   * Stop an active Supergence server instance.
   */
  async stopRunningInstance(pid = null, port = 3009) {
    let targetPid = pid;

    if (!targetPid) {
      const running = await this.detectRunningInstance([port, 3008]);
      if (running.isRunning) {
        targetPid = running.pid;
      }
    }

    if (targetPid) {
      try {
        if (this.platform === 'win32') {
          this.runCommand(`taskkill /F /PID ${targetPid}`, { stdio: 'ignore' });
        } else {
          process.kill(targetPid, 'SIGTERM');
        }
        this.clearRuntimeInstance();
        return { success: true, pid: targetPid };
      } catch (err) {
        return { success: false, pid: targetPid, error: err.message };
      }
    }

    return { success: false, error: 'No running instance identified.' };
  }

  /**
   * Executes the full update pipeline based on installation type:
   * 1. Detect existing setup & running instance
   * 2. Pull / install latest software
   * 3. Migrate environment & configurations
   * 4. Restart running instance if requested
   */
  async performUpdate(options = {}) {
    const force = Boolean(options.force);
    const inProcess = Boolean(options.inProcess);
    const shouldRestart = !inProcess && options.restart !== false;
    const existing = await this.detectExistingInstallation();
    const remote = await this.checkRemoteUpdate();

    if (!remote.updateAvailable && !force) {
      // Already up to date, just ensure environment is migrated
      const migration = this.migrateEnvironment();
      return {
        success: true,
        updated: false,
        alreadyUpToDate: true,
        currentVersion: existing.installedVersion,
        latestVersion: remote.latestVersion,
        migration,
        message: `Supergence is already on the latest version (v${existing.installedVersion}).`,
      };
    }

    let updateOutput = '';
    const wasRunning = existing.runningInstance.isRunning;
    const runningPort = existing.runningInstance.port || 3009;

    // If running externally, stop before updating
    if (!inProcess && wasRunning && existing.runningInstance.pid) {
      await this.stopRunningInstance(existing.runningInstance.pid, runningPort);
    }

    if (existing.installType === 'git-repo') {
      try {
        updateOutput += this.runCommand('git pull --rebase', {
          cwd: this.rootDir,
          encoding: 'utf8',
        });
        updateOutput +=
          '\n' +
          this.runCommand('npm install', {
            cwd: this.rootDir,
            encoding: 'utf8',
          });
      } catch (err) {
        return {
          success: false,
          error: `Failed to update git repository: ${err.message}`,
          output: updateOutput,
        };
      }
    } else {
      // Global npm update
      try {
        updateOutput = this.runCommand('npm install -g supergence@latest', {
          encoding: 'utf8',
        });
      } catch (err) {
        return {
          success: false,
          error: `Failed to execute npm install -g: ${err.message}`,
          output: updateOutput,
        };
      }
    }

    // Migrate environment and data schemas
    const migration = this.migrateEnvironment();
    const newVersion = this.getCurrentVersion();

    // Restart server if it was previously running
    let restarted = false;
    if (wasRunning && shouldRestart) {
      try {
        const launcherScript = path.join(this.rootDir, 'bin', 'supergence.mjs');
        const child = spawn(this.execPath, [launcherScript, '--port', String(runningPort)], {
          detached: true,
          stdio: 'ignore',
          cwd: this.rootDir,
        });
        child.unref();
        restarted = true;
      } catch (_) {}
    }

    return {
      success: true,
      updated: true,
      fromVersion: existing.installedVersion,
      toVersion: newVersion,
      installType: existing.installType,
      migration,
      restarted,
      message: `Successfully updated Supergence to v${newVersion}!`,
      output: updateOutput,
    };
  }

  /**
   * Diagnostic health check for the Supergence installation.
   */
  async diagnose() {
    const existing = await this.detectExistingInstallation();
    const nodeVer = process.versions.node;
    const major = parseInt(nodeVer.split('.')[0], 10);
    const checks = [];

    // 1. Node Version Check
    checks.push({
      name: 'Node.js Runtime',
      ok: major >= 20,
      detail: `Node.js v${nodeVer} (requires >= 20.0.0)`,
    });

    // 2. Storage & Directory Permissions Check
    let writeOk = false;
    try {
      fs.mkdirSync(this.effectiveDataDir, { recursive: true });
      const testFile = path.join(this.effectiveDataDir, `.diag_test_${Date.now()}`);
      fs.writeFileSync(testFile, 'test', 'utf8');
      fs.unlinkSync(testFile);
      writeOk = true;
    } catch (_) {}
    checks.push({
      name: 'Data Directory Access',
      ok: writeOk,
      detail: `${this.effectiveDataDir} (${writeOk ? 'read/write verified' : 'permission denied'})`,
    });

    // 3. Workspace Directory Check
    let wsOk = false;
    try {
      fs.mkdirSync(this.effectiveWorkspaceDir, { recursive: true });
      wsOk = true;
    } catch (_) {}
    checks.push({
      name: 'Workspace Directory',
      ok: wsOk,
      detail: `${this.effectiveWorkspaceDir} (${wsOk ? 'accessible' : 'inaccessible'})`,
    });

    // 4. Configuration Check
    checks.push({
      name: 'Environment Config (.env)',
      ok: existing.envExists,
      detail: existing.envExists
        ? `Configured at ${this.effectiveEnvPath}`
        : 'Missing (.env will be auto-generated on launch)',
    });

    // 5. Memory / Database Integrity
    checks.push({
      name: 'Persistent Databases',
      ok: true,
      detail:
        existing.existingDatabases.length > 0
          ? `${existing.existingDatabases.length} active database(s) found`
          : 'Zero databases (fresh install ready for first run)',
    });

    // 6. Running Instance
    checks.push({
      name: 'Active Process Status',
      ok: true,
      detail: existing.runningInstance.isRunning
        ? `Online on port ${existing.runningInstance.port} (PID: ${existing.runningInstance.pid || 'detected'})`
        : 'Offline (ready to launch)',
    });

    return {
      allOk: checks.every((c) => c.ok),
      checks,
      existing,
    };
  }
}

export const defaultInstallationManager = new InstallationManager();
export default defaultInstallationManager;
