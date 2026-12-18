import {
  listInstalledInstances,
  renameInstance,
  launchInstance,
  stopInstance,
} from '../services/instanceRegistry.js';

export function registerInstanceRoutes(app) {
  app.get('/api/instances', (_req, res) => {
    try {
      const instances = listInstalledInstances();
      const current = instances.find((item) => item.isCurrent) || {
        id: process.env.SUPERGENCE_INSTANCE_ID || 'local',
        name: process.env.SUPERGENCE_INSTANCE_NAME || 'Supergence 1',
        port: Number(process.env.ACTIVE_SERVER_PORT || process.env.PORT || 3008),
        installDir: process.env.SUPERGENCE_INSTALL_DIR || process.cwd(),
        status: 'running',
        isCurrent: true,
      };
      res.json({ success: true, current, instances });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/instances/:id/rename', (req, res) => {
    try {
      const updated = renameInstance(req.params.id, req.body?.name);
      res.json({ success: true, instance: updated });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/instances/:id/launch', (req, res) => {
    try {
      const result = launchInstance(req.params.id);
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/instances/:id/stop', (req, res) => {
    try {
      const result = stopInstance(req.params.id);
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
}
