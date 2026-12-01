import { spawn } from 'node:child_process';
import path from 'node:path';
import defaultInstallationManager from '../services/installationManager.js';

let upgradeInFlight = false;

export function registerUpdateRoutes(app) {
  app.get('/api/system/update-status', async (_req, res) => {
    try {
      const [existing, remote] = await Promise.all([
        defaultInstallationManager.detectExistingInstallation(),
        defaultInstallationManager.checkRemoteUpdate(3500),
      ]);
      res.json({
        success: true,
        currentVersion: existing.installedVersion,
        installType: existing.installType,
        ...remote,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/system/upgrade', async (req, res) => {
    if (upgradeInFlight) {
      return res.status(409).json({
        success: false,
        error: 'An upgrade is already in progress.',
      });
    }
    upgradeInFlight = true;
    try {
      const force = Boolean(req.body?.force);
      const result = await defaultInstallationManager.performUpdate({
        force,
        inProcess: true,
      });

      if (!result.success) {
        upgradeInFlight = false;
        return res.status(500).json(result);
      }

      if (!result.updated) {
        upgradeInFlight = false;
        return res.json(result);
      }

      const port = Number(process.env.PORT) || 3009;
      res.on('finish', () => {
        setTimeout(() => {
          try {
            const launcherScript = path.join(
              defaultInstallationManager.rootDir,
              'bin',
              'supergence.mjs',
            );
            const child = spawn(
              defaultInstallationManager.execPath,
              [launcherScript, '--port', String(port)],
              {
                detached: true,
                stdio: 'ignore',
                cwd: defaultInstallationManager.rootDir,
              },
            );
            child.unref();
          } catch (_) {}
          process.exit(0);
        }, 300);
      });

      return res.json({ ...result, restarting: true });
    } catch (err) {
      upgradeInFlight = false;
      return res.status(500).json({ success: false, error: err.message });
    }
  });
}

export default registerUpdateRoutes;
