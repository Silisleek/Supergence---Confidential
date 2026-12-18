const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');

function getSharedRegistryRoot() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'Supergence');
  }
  return path.join(os.homedir(), '.local', 'share', 'Supergence');
}

function getInstancesFilePath() {
  return path.join(getSharedRegistryRoot(), 'instances.json');
}

function normalizeInstallDir(dirPath) {
  return path.resolve(String(dirPath || '')).replace(/[\\/]+$/, '');
}

function deriveInstanceId(installDir) {
  const norm = normalizeInstallDir(installDir).toLowerCase();
  const hash = createHash('sha1').update(norm).digest('hex').slice(0, 8);
  const base = path.basename(norm).replace(/[^a-z0-9-_]/gi, '-').toLowerCase() || 'inst';
  return `${base}-${hash}`;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function readInstancesRegistry() {
  const filePath = getInstancesFilePath();
  try {
    if (!fs.existsSync(filePath)) return { instances: {} };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed.instances === 'object' && parsed.instances !== null) {
      return parsed;
    }
  } catch {}
  return { instances: {} };
}

function writeInstancesRegistry(data) {
  const root = getSharedRegistryRoot();
  const filePath = getInstancesFilePath();
  fs.mkdirSync(root, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function nextDefaultInstanceName(existingInstances = {}) {
  const used = new Set(
    Object.values(existingInstances).map((item) => String(item?.name || '').trim().toLowerCase()),
  );
  let idx = 1;
  while (used.has(`supergence ${idx}`)) idx += 1;
  return `Supergence ${idx}`;
}

function readLocalInstanceManifest(installDir) {
  const candidates = [
    path.join(installDir, 'supergence-instance.json'),
    path.join(installDir, 'resources', 'supergence-instance.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return { path: candidate, data: JSON.parse(fs.readFileSync(candidate, 'utf8')) };
      }
    } catch {}
  }
  return { path: candidates[0], data: null };
}

function writeLocalInstanceManifest(installDir, manifest) {
  const target = path.join(installDir, 'supergence-instance.json');
  try {
    fs.writeFileSync(target, JSON.stringify(manifest, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function syncWindowsRegistryInstance(record) {
  if (process.platform !== 'win32' || !record?.id) return;
  const regKey = `HKCU\\Software\\Supergence\\Instances\\${record.id}`;
  const pairs = [
    ['Name', String(record.name || 'Supergence')],
    ['InstallDir', String(record.installDir || '')],
    ['UserDataDir', String(record.userDataDir || '')],
    ['DataDir', String(record.dataDir || '')],
    ['ExecutablePath', String(record.executablePath || '')],
    ['Version', String(record.version || '1.0.0')],
    ['Port', String(record.port || 0)],
    ['Pid', String(record.pid || 0)],
    ['BeaconPid', String(record.beaconPid || 0)],
    ['Status', String(record.status || 'stopped')],
    ['LastSeen', String(record.lastHeartbeat || new Date().toISOString())],
  ];
  try {
    for (const [name, value] of pairs) {
      execFileSync('reg.exe', ['add', regKey, '/v', name, '/t', 'REG_SZ', '/d', value, '/f'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    }
  } catch {}
}

function resolveCurrentInstanceIdentity({ isPackaged, execPath, appVersion, defaultUserDataDir }) {
  const installDir = normalizeInstallDir(
    isPackaged ? path.dirname(execPath) : path.resolve(__dirname, '..'),
  );
  const { data: localManifest } = readLocalInstanceManifest(installDir);
  const registry = readInstancesRegistry();

  const id = localManifest?.id || deriveInstanceId(installDir);
  const existing = registry.instances[id];
  const name =
    process.env.SUPERGENCE_INSTANCE_NAME ||
    localManifest?.name ||
    existing?.name ||
    nextDefaultInstanceName(registry.instances);

  const userDataDir =
    process.env.SIS_USER_DATA_DIR ||
    localManifest?.userDataDir ||
    existing?.userDataDir ||
    (isPackaged
      ? path.join(getSharedRegistryRoot(), 'instances', id, 'userData')
      : defaultUserDataDir);

  return {
    id,
    name,
    installDir,
    userDataDir: path.resolve(userDataDir),
    executablePath: isPackaged ? execPath : process.execPath,
    version: appVersion || '1.0.0',
  };
}

function upsertInstanceRecord(patch) {
  const registry = readInstancesRegistry();
  const prev = registry.instances[patch.id] || {};
  const next = {
    ...prev,
    ...patch,
    lastHeartbeat: new Date().toISOString(),
  };
  registry.instances[patch.id] = next;
  writeInstancesRegistry(registry);
  syncWindowsRegistryInstance(next);
  return next;
}

function listInstalledInstances(currentId = null) {
  const registry = readInstancesRegistry();
  const list = Object.values(registry.instances || {}).map((inst) => {
    const appAlive = isPidAlive(Number(inst.pid));
    const beaconAlive = isPidAlive(Number(inst.beaconPid));
    return {
      ...inst,
      pid: appAlive ? Number(inst.pid) : 0,
      beaconPid: beaconAlive ? Number(inst.beaconPid) : 0,
      status: appAlive ? 'running' : 'stopped',
      beaconActive: beaconAlive,
      isCurrent: Boolean(currentId && inst.id === currentId),
    };
  });
  list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  return list;
}

function renameInstalledInstance(id, newName) {
  const trimmed = String(newName || '').trim().slice(0, 64);
  if (!trimmed) throw new Error('Instance name cannot be empty.');
  const registry = readInstancesRegistry();
  const existing = registry.instances[id];
  if (!existing) throw new Error('Instance not found.');
  existing.name = trimmed;
  existing.lastHeartbeat = new Date().toISOString();
  registry.instances[id] = existing;
  writeInstancesRegistry(registry);
  syncWindowsRegistryInstance(existing);
  if (existing.installDir) {
    const { data: local } = readLocalInstanceManifest(existing.installDir);
    if (local) {
      writeLocalInstanceManifest(existing.installDir, { ...local, name: trimmed });
    }
  }
  return existing;
}

module.exports = {
  getSharedRegistryRoot,
  getInstancesFilePath,
  deriveInstanceId,
  isPidAlive,
  resolveCurrentInstanceIdentity,
  upsertInstanceRecord,
  listInstalledInstances,
  renameInstalledInstance,
  readLocalInstanceManifest,
  writeLocalInstanceManifest,
  syncWindowsRegistryInstance,
};
