import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';

function getSharedRegistryRoot() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'Supergence');
  }
  return path.join(os.homedir(), '.local', 'share', 'Supergence');
}

export function getInstancesFilePath() {
  return path.join(getSharedRegistryRoot(), 'instances.json');
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function readInstancesRegistry() {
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

export function listInstalledInstances() {
  const currentId = process.env.SUPERGENCE_INSTANCE_ID || null;
  const currentPort = Number(process.env.ACTIVE_SERVER_PORT || process.env.PORT || 0);
  const registry = readInstancesRegistry();
  const list = Object.values(registry.instances || {}).map((inst) => {
    const appAlive = isPidAlive(Number(inst.pid));
    const beaconAlive = isPidAlive(Number(inst.beaconPid));
    const isCurrent = Boolean(currentId && inst.id === currentId);
    return {
      ...inst,
      pid: appAlive ? Number(inst.pid) : 0,
      beaconPid: beaconAlive ? Number(inst.beaconPid) : 0,
      port: isCurrent && currentPort ? currentPort : Number(inst.port || 0),
      status: appAlive || isCurrent ? 'running' : 'stopped',
      beaconActive: beaconAlive,
      isCurrent,
    };
  });
  list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  return list;
}

export function renameInstance(id, newName) {
  const trimmed = String(newName || '').trim().slice(0, 64);
  if (!trimmed) throw new Error('Instance name cannot be empty.');
  const registry = readInstancesRegistry();
  const existing = registry.instances[id];
  if (!existing) throw new Error('Instance not found.');
  existing.name = trimmed;
  existing.lastHeartbeat = new Date().toISOString();
  registry.instances[id] = existing;
  writeInstancesRegistry(registry);

  if (existing.installDir) {
    const manifestPath = path.join(existing.installDir, 'supergence-instance.json');
    try {
      const prev = fs.existsSync(manifestPath)
        ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
        : { id: existing.id, installDir: existing.installDir, userDataDir: existing.userDataDir };
      fs.writeFileSync(manifestPath, JSON.stringify({ ...prev, name: trimmed }, null, 2), 'utf8');
    } catch {}
  }

  if (process.platform === 'win32') {
    try {
      execFileSync(
        'reg.exe',
        ['add', `HKCU\\Software\\Supergence\\Instances\\${id}`, '/v', 'Name', '/t', 'REG_SZ', '/d', trimmed, '/f'],
        { stdio: 'ignore', windowsHide: true },
      );
    } catch {}
  }

  return existing;
}

export function launchInstance(id) {
  const registry = readInstancesRegistry();
  const existing = registry.instances[id];
  if (!existing) throw new Error('Instance not found.');
  if (!existing.executablePath || !fs.existsSync(existing.executablePath)) {
    throw new Error('Executable not found for this instance.');
  }
  const child = spawn(existing.executablePath, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return { launched: true, id, name: existing.name };
}

export function stopInstance(id) {
  const currentId = process.env.SUPERGENCE_INSTANCE_ID || null;
  if (currentId && id === currentId) {
    throw new Error('Cannot stop the current active instance from itself.');
  }
  const registry = readInstancesRegistry();
  const existing = registry.instances[id];
  if (!existing) throw new Error('Instance not found.');
  const pid = Number(existing.pid || 0);
  if (!isPidAlive(pid)) {
    return { stopped: false, message: 'Instance is already stopped.' };
  }
  process.kill(pid, 'SIGTERM');
  return { stopped: true, id, name: existing.name };
}
