import { composioBridge } from '../services/composioBridge.js';
import { evolutionSettings } from '../services/evolutionSettings.js';
import { actionMonitor } from '../security/action-monitor.js';

export function registerConnectorsRoutes(app) {
  // Status of Composio and the shipped connector catalog
  app.get('/api/connectors/status', (req, res) => {
    try {
      res.json({
        success: true,
        status: composioBridge.getStatus(),
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // App catalog with search, category filtering, and connection status
  app.get('/api/connectors/catalog', (req, res) => {
    try {
      const category = req.query.category || 'All';
      const search = req.query.search || '';
      const catalog = composioBridge.getCatalog({ category, search });
      res.json({
        success: true,
        ...catalog,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Save Composio key and user credentials
  app.post('/api/connectors/config', (req, res) => {
    try {
      const { apiKey, userId, toolkits } = req.body || {};
      const patch = { composio: {} };
      if (apiKey !== undefined) patch.composio.apiKey = apiKey;
      if (userId !== undefined) patch.composio.userId = userId;
      if (toolkits !== undefined) patch.composio.toolkits = toolkits;

      evolutionSettings.update(patch);
      actionMonitor.record('composio_config', 'user-updated', {
        risk: 'medium',
        findings: ['User updated connector configuration.'],
      });

      res.json({
        success: true,
        message: 'Connector configuration updated.',
        status: composioBridge.getStatus(),
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Connect an individual app (e.g. github, slack, gmail)
  app.post('/api/connectors/connect-app', async (req, res) => {
    try {
      const { slug } = req.body || {};
      if (!slug) return res.status(400).json({ success: false, error: 'App slug is required.' });
      const result = await composioBridge.connectApp(slug);
      res.json({ success: true, ...result, status: composioBridge.getStatus() });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Disconnect an app
  app.post('/api/connectors/disconnect-app', async (req, res) => {
    try {
      const { slug } = req.body || {};
      if (!slug) return res.status(400).json({ success: false, error: 'App slug is required.' });
      const result = await composioBridge.disconnectApp(slug);
      res.json({ success: true, ...result, status: composioBridge.getStatus() });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Create or refresh Composio session
  app.post('/api/connectors/create-session', async (req, res) => {
    try {
      const result = await composioBridge.connect();
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Discover live tools schemas for connected apps
  app.get('/api/connectors/tools', async (req, res) => {
    try {
      const tools = await composioBridge.discover();
      res.json({ success: true, tools });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Execute or request action
  app.post('/api/connectors/execute', async (req, res) => {
    try {
      const { tool, arguments: args } = req.body || {};
      const request = composioBridge.requestAction({ tool, arguments: args });
      res.json({ success: true, request });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
}
