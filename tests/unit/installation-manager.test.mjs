import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  InstallationManager,
  defaultInstallationManager,
} from '../../server/services/installationManager.js';

test('InstallationManager - compareSemver logic handles versions and pre-releases', () => {
  const mgr = new InstallationManager();

  // Basic version comparisons
  assert.equal(mgr.compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(mgr.compareSemver('1.0.1', '1.0.0'), 1);
  assert.equal(mgr.compareSemver('1.0.0', '1.0.1'), -1);
  assert.equal(mgr.compareSemver('2.0.0', '1.9.9'), 1);
  assert.equal(mgr.compareSemver('1.1.0', '1.0.9'), 1);
  assert.equal(mgr.compareSemver('v1.2.3', '1.2.3'), 0);

  // Pre-release comparisons (standard release > pre-release)
  assert.equal(mgr.compareSemver('1.0.0', '1.0.0-beta.1'), 1);
  assert.equal(mgr.compareSemver('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(mgr.compareSemver('1.0.0-alpha', '1.0.0-beta'), -1);
});

test('InstallationManager - detects installation type correctly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-install-type-test-'));

  // 1. Simulating git-repo
  const gitDir = path.join(tmpDir, 'git-test', '.git');
  fs.mkdirSync(gitDir, { recursive: true });
  const gitMgr = new InstallationManager({
    rootDir: path.join(tmpDir, 'git-test'),
  });
  assert.equal(gitMgr.detectInstallType(), 'git-repo');

  // 2. Simulating global-npm (path contains node_modules)
  const npmDir = path.join(tmpDir, 'global_prefix', 'node_modules', 'supergence');
  fs.mkdirSync(npmDir, { recursive: true });
  const npmMgr = new InstallationManager({ rootDir: npmDir });
  assert.equal(npmMgr.detectInstallType(), 'global-npm');

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('InstallationManager - discovers existing installation, databases, and configuration', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-discovery-test-'));
  const fakeHome = path.join(tmpDir, 'user_home');
  const fakeData = path.join(fakeHome, 'data');
  const fakeWorkspace = path.join(fakeHome, 'workspace');
  const fakeEnv = path.join(fakeHome, '.env');

  fs.mkdirSync(fakeData, { recursive: true });
  fs.mkdirSync(path.join(fakeWorkspace, 'project-alpha'), { recursive: true });
  fs.mkdirSync(path.join(fakeWorkspace, 'project-beta'), { recursive: true });

  // Create fake database and .env
  fs.writeFileSync(path.join(fakeData, 'arem-memory.db'), 'SQLITE_TEST_CONTENT', 'utf8');
  fs.writeFileSync(fakeEnv, 'PORT=3009\nAPI_KEY=test-key-123\n', 'utf8');

  // Write version.json
  fs.writeFileSync(
    path.join(fakeData, 'version.json'),
    JSON.stringify({ version: '0.9.8', updated: '2026-01-01T00:00:00Z' }),
    'utf8',
  );

  const mgr = new InstallationManager({
    rootDir: tmpDir,
    userHomeDir: fakeHome,
    dataDir: fakeData,
    workspaceDir: fakeWorkspace,
    envPath: fakeEnv,
    isLocalDevRepo: false,
  });

  const discovered = await mgr.detectExistingInstallation();

  assert.equal(discovered.isFirstRun, false);
  assert.equal(discovered.envExists, true);
  assert.equal(discovered.dataDirExists, true);
  assert.equal(discovered.workspaceDirExists, true);
  assert.equal(discovered.previousVersion, '0.9.8');
  assert.equal(discovered.existingDatabases.length, 1);
  assert.equal(discovered.existingDatabases[0].name, 'arem-memory.db');
  assert.equal(discovered.existingWorkspacesCount, 2);

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('InstallationManager - migrates .env by preserving existing user settings and adding missing template keys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-migration-test-'));
  const fakeHome = path.join(tmpDir, 'user_home');
  const fakeData = path.join(fakeHome, 'data');
  const fakeEnv = path.join(fakeHome, '.env');

  // Mock template with original and new keys
  const templateEnv = path.join(tmpDir, '.env.example');
  fs.writeFileSync(
    templateEnv,
    '# Existing user setting\nPORT=3009\n# Custom model\nMODEL=opus-4.6\n# Newly added feature\nNEW_FEATURE_FLAG=enabled\n',
    'utf8',
  );

  // Existing user .env with customized PORT
  fs.mkdirSync(fakeHome, { recursive: true });
  fs.writeFileSync(fakeEnv, '# My customized config\nPORT=4000\nAPI_KEY=secret_abc123\n', 'utf8');

  const mgr = new InstallationManager({
    rootDir: tmpDir,
    userHomeDir: fakeHome,
    dataDir: fakeData,
    workspaceDir: path.join(fakeHome, 'workspace'),
    envPath: fakeEnv,
    isLocalDevRepo: false,
  });

  const result = mgr.migrateEnvironment();

  assert.equal(result.migrated, true);
  assert.ok(result.addedKeys.includes('MODEL'));
  assert.ok(result.addedKeys.includes('NEW_FEATURE_FLAG'));

  const migratedContent = fs.readFileSync(fakeEnv, 'utf8');
  // Existing customized PORT was NOT overwritten
  assert.ok(migratedContent.includes('PORT=4000'));
  assert.ok(migratedContent.includes('API_KEY=secret_abc123'));
  // New keys were added
  assert.ok(migratedContent.includes('NEW_FEATURE_FLAG=enabled'));
  assert.ok(migratedContent.includes('MODEL=opus-4.6'));

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('InstallationManager - checks remote update with graceful offline and unpublished fallbacks', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-remote-update-test-'));

  // 1. Mock unpublished (404)
  const mock404Fetch = async () => ({
    ok: false,
    status: 404,
  });
  const mgr404 = new InstallationManager({
    rootDir: tmpDir,
    fetchFn: mock404Fetch,
  });
  const res404 = await mgr404.checkRemoteUpdate();
  assert.equal(res404.updateAvailable, false);
  assert.equal(res404.status, 'unpublished');

  // 2. Mock update available (newer release on registry)
  const mockUpdateFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ version: '2.0.0' }),
  });
  const mgrUpdate = new InstallationManager({
    rootDir: tmpDir,
    fetchFn: mockUpdateFetch,
  });
  const resUpdate = await mgrUpdate.checkRemoteUpdate();
  assert.equal(resUpdate.updateAvailable, true);
  assert.equal(resUpdate.latestVersion, '2.0.0');
  assert.equal(resUpdate.status, 'update-available');

  // 3. Mock network offline error
  const mockOfflineFetch = async () => {
    throw new Error('ENOTFOUND registry.npmjs.org');
  };
  const mgrOffline = new InstallationManager({
    rootDir: tmpDir,
    fetchFn: mockOfflineFetch,
  });
  const resOffline = await mgrOffline.checkRemoteUpdate();
  assert.equal(resOffline.updateAvailable, false);
  assert.equal(resOffline.status, 'offline');

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('InstallationManager - runtime instance recording and cleanup', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-runtime-test-'));
  const fakeData = path.join(tmpDir, 'data');

  const mgr = new InstallationManager({
    dataDir: fakeData,
  });

  assert.equal(fs.existsSync(mgr.runtimeFile), false);

  // Record instance
  const recorded = mgr.recordRuntimeInstance(3009, 12345, '1.0.0');
  assert.equal(recorded, true);
  assert.equal(fs.existsSync(mgr.runtimeFile), true);

  const content = JSON.parse(fs.readFileSync(mgr.runtimeFile, 'utf8'));
  assert.equal(content.pid, 12345);
  assert.equal(content.port, 3009);
  assert.equal(content.version, '1.0.0');

  // Clear instance
  mgr.clearRuntimeInstance();
  assert.equal(fs.existsSync(mgr.runtimeFile), false);

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('InstallationManager - diagnose() executes complete health verification', async () => {
  const mgr = defaultInstallationManager;
  const report = await mgr.diagnose();

  assert.ok(report.checks.length >= 5);
  const runtimeCheck = report.checks.find((c) => c.name === 'Node.js Runtime');
  assert.ok(runtimeCheck);
  assert.equal(runtimeCheck.ok, true);

  const storageCheck = report.checks.find((c) => c.name === 'Data Directory Access');
  assert.ok(storageCheck);
  assert.equal(storageCheck.ok, true);
});
