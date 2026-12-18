/**
 * Always-running Supergence Instance Beacon.
 * Keeps the instance registered in %LOCALAPPDATA%\Supergence\instances.json
 * and HKCU\Software\Supergence\Instances\<id> so the installer and all other
 * Supergence instances always know this installation exists and its live state.
 */
const http = require('http');
const { upsertInstanceRecord, isPidAlive } = require('./instance-registry.cjs');

const instanceId = process.env.SUPERGENCE_INSTANCE_ID;
const instanceName = process.env.SUPERGENCE_INSTANCE_NAME || 'Supergence 1';
const installDir = process.env.SUPERGENCE_INSTALL_DIR || '';
const userDataDir = process.env.SUPERGENCE_USER_DATA_DIR || '';
const executablePath = process.env.SUPERGENCE_EXEC_PATH || '';
const version = process.env.SUPERGENCE_VERSION || '1.0.0';
const appPid = Number(process.env.SUPERGENCE_APP_PID || 0);
const appPort = Number(process.env.SUPERGENCE_APP_PORT || 0);

if (!instanceId) {
  process.exit(0);
}

function heartbeat() {
  const appAlive = isPidAlive(appPid);
  try {
    upsertInstanceRecord({
      id: instanceId,
      name: instanceName,
      installDir,
      userDataDir,
      executablePath,
      version,
      port: appAlive ? appPort : 0,
      pid: appAlive ? appPid : 0,
      beaconPid: process.pid,
      status: appAlive ? 'running' : 'stopped',
    });
  } catch {}
}

// Keep a tiny loopback beacon socket open so Windows/installer can also see a live listener if needed
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      service: 'supergence-instance-beacon',
      id: instanceId,
      name: instanceName,
      installDir,
      appPid: isPidAlive(appPid) ? appPid : 0,
      appPort: isPidAlive(appPid) ? appPort : 0,
      beaconPid: process.pid,
    }),
  );
});

server.listen(0, '127.0.0.1', () => {
  heartbeat();
});

const timer = setInterval(heartbeat, 10000);
timer.unref?.();

process.on('SIGTERM', () => {
  clearInterval(timer);
  try {
    server.close();
  } catch {}
  process.exit(0);
});
