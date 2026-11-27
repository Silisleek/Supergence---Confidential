import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

/**
 * Supergence Sovereign Storage Locations
 * Canonical path resolver for professional desktop and runtime storage.
 *
 * Defaults:
 *   Windows:
 *     Install / Base: C:\Supergence
 *     Data Directory: C:\Supergence\data
 *     Workspace Base: C:\Supergence\workspace
 *     Chat Sandboxes: C:\Supergence\workspace\chats
 *     Config File:    C:\Supergence\supergence-config.json
 *
 *   POSIX (macOS/Linux):
 *     Install / Base: ~/.supergence
 *     Data Directory: ~/.supergence/data
 *     Workspace Base: ~/.supergence/workspace
 *     Chat Sandboxes: ~/.supergence/workspace/chats
 *     Config File:    ~/.supergence/supergence-config.json
 *
 * Precedence:
 *   1. Explicit process.env.SIS_DATA_DIR / SIS_WORKSPACE_DIR (preserves isolated unit test runs)
 *   2. Custom user config in supergence-config.json
 *   3. Canonical Windows path (C:\Supergence\data) with fallback to LocalAppData if C:\ is read-only
 *   4. Canonical POSIX path (~/.supergence/data)
 */

let cachedLocations = null;

function isDirectoryWritable(testDir) {
  try {
    fs.mkdirSync(testDir, { recursive: true });
    const probe = path.join(testDir, `.probe-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveCanonicalRoot() {
  if (process.platform === 'win32') {
    const canonicalWin = 'C:\\Supergence';
    if (isDirectoryWritable(canonicalWin)) {
      return canonicalWin;
    }
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localApp, 'Supergence');
  }

  const supergenceHome = process.env.SUPERGENCE_HOME || path.join(os.homedir(), '.supergence');
  return supergenceHome;
}

function findConfigFile(installRoot) {
  const candidates = [
    path.join(installRoot, 'supergence-config.json'),
    ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'Supergence', 'supergence-config.json')] : []),
    path.join(os.homedir(), '.supergence', 'supergence-config.json'),
    path.join(PROJECT_ROOT, 'supergence-config.json'),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return path.join(installRoot, 'supergence-config.json');
}

function loadConfigFile(configPath) {
  try {
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch (_) {}
  return {};
}

/**
 * Ensures essential foundation files exist in the target data directory.
 * Initializes directory skeleton and copies essential memory/profile seeds.
 */
function seedInitialDataIfNeeded(targetDataDir) {
  try {
    fs.mkdirSync(targetDataDir, { recursive: true });
    const essentialSubdirs = [
      'conversations',
      'memory',
      'skills',
      'theories',
      'tools',
      'arem',
      'teams',
      'improvement',
      'benchmarks',
      'research',
      'agent-profiles',
    ];
    for (const sub of essentialSubdirs) {
      fs.mkdirSync(path.join(targetDataDir, sub), { recursive: true });
    }

    const templateDataDir = path.join(PROJECT_ROOT, 'data');
    if (!fs.existsSync(templateDataDir)) return;

    // Seed core memory files if missing
    for (const memFile of ['knowledge-graph.json', 'long-term.json']) {
      const target = path.join(targetDataDir, 'memory', memFile);
      const template = path.join(templateDataDir, 'memory', memFile);
      if (!fs.existsSync(target) && fs.existsSync(template)) {
        try {
          fs.copyFileSync(template, target);
        } catch (_) {}
      }
    }

    // Seed agent-profiles if missing or empty
    const targetProfiles = path.join(targetDataDir, 'agent-profiles');
    const templateProfiles = path.join(templateDataDir, 'agent-profiles');
    if (
      fs.existsSync(templateProfiles) &&
      (!fs.existsSync(targetProfiles) || fs.readdirSync(targetProfiles).length === 0)
    ) {
      try {
        fs.cpSync(templateProfiles, targetProfiles, { recursive: true });
      } catch (_) {}
    }
  } catch (err) {
    console.warn?.('[StorageLocations] Notice during initial seed:', err.message);
  }
}

export function resolveStorageLocations(forceReload = false) {
  if (cachedLocations && !forceReload) {
    return cachedLocations;
  }

  // 1. Determine canonical base root
  const installRoot = resolveCanonicalRoot();
  const configPath = findConfigFile(installRoot);
  const userConfig = loadConfigFile(configPath);

  // 2. Resolve data directory
  let dataDir;
  if (process.env.SIS_DATA_DIR) {
    dataDir = path.resolve(process.env.SIS_DATA_DIR);
  } else if (userConfig.dataPath) {
    dataDir = path.resolve(userConfig.dataPath);
  } else {
    dataDir = path.join(installRoot, 'data');
  }

  // 3. Resolve workspace directory
  let workspaceDir;
  if (process.env.SIS_WORKSPACE_DIR) {
    workspaceDir = path.resolve(process.env.SIS_WORKSPACE_DIR);
  } else if (userConfig.workspacePath) {
    workspaceDir = path.resolve(userConfig.workspacePath);
  } else {
    workspaceDir = path.join(installRoot, 'workspace');
  }

  const chatsWorkspaceDir = path.join(workspaceDir, 'chats');

  // Ensure directories exist
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(chatsWorkspaceDir, { recursive: true });
    seedInitialDataIfNeeded(dataDir);
  } catch (_) {}

  cachedLocations = {
    installRoot,
    projectRoot: installRoot, // Shows clean installed root to user (e.g. C:\Supergence)
    devProjectRoot: PROJECT_ROOT,
    dataDir,
    workspaceDir,
    chatsWorkspaceDir,
    configPath,
    osPaths: {
      desktop: path.join(os.homedir(), 'Desktop'),
      documents: path.join(os.homedir(), 'Documents'),
      downloads: path.join(os.homedir(), 'Downloads'),
    },
  };

  return cachedLocations;
}

/**
 * Initializes process.env with canonical storage paths if not already populated.
 * Call this at process startup.
 */
export function initializeStorageEnvironment() {
  const locations = resolveStorageLocations();
  if (!process.env.SIS_DATA_DIR) {
    process.env.SIS_DATA_DIR = locations.dataDir;
  }
  if (!process.env.SIS_WORKSPACE_DIR) {
    process.env.SIS_WORKSPACE_DIR = locations.workspaceDir;
  }
  return locations;
}

/**
 * Updates storage paths in supergence-config.json and runtime cache.
 */
export function updateStorageLocations(newPaths = {}, options = {}) {
  const current = resolveStorageLocations(true);
  const targetConfig = options.configPath || current.configPath;
  const updatedData = newPaths.dataPath ? path.resolve(newPaths.dataPath) : current.dataDir;
  const updatedWorkspace = newPaths.workspacePath ? path.resolve(newPaths.workspacePath) : current.workspaceDir;

  fs.mkdirSync(updatedData, { recursive: true });
  fs.mkdirSync(updatedWorkspace, { recursive: true });
  fs.mkdirSync(path.join(updatedWorkspace, 'chats'), { recursive: true });
  seedInitialDataIfNeeded(updatedData);

  const existingConfig = loadConfigFile(targetConfig);
  const updatedConfig = {
    ...existingConfig,
    dataPath: updatedData,
    workspacePath: updatedWorkspace,
    updatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(targetConfig), { recursive: true });
  fs.writeFileSync(targetConfig, JSON.stringify(updatedConfig, null, 2), 'utf8');

  process.env.SIS_DATA_DIR = updatedData;
  process.env.SIS_WORKSPACE_DIR = updatedWorkspace;
  cachedLocations = null;

  return resolveStorageLocations(true);
}

// Automatically ensure process.env is configured on module import
initializeStorageEnvironment();
