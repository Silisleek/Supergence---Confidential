// SIS 1.0 — Screen Perception, Region Inspection, Overlay & Concurrent Autopilot Routes

import { resolveClientAndModel } from '../api/provider.js';
import screenPerception from '../services/screenPerception.js';
import {
  inspectScreenRegion,
  listScreenAutopilotRuns,
  startScreenAutopilot,
  stopScreenAutopilot,
  writeScreenNote,
} from '../services/screenAutopilot.js';

export function registerScreenRoutes(app) {
  app.get('/api/screen/status', (_req, res) => {
    let activeModel = null;
    try {
      const resolved = resolveClientAndModel();
      activeModel = resolved.model || null;
    } catch {}
    res.json({
      success: true,
      available: screenPerception.isAvailable(),
      model: activeModel,
      runs: listScreenAutopilotRuns(),
    });
  });

  app.post('/api/screen/perceive', async (req, res) => {
    try {
      const { region, includeOcr, includeUia, includeAsciiMap, includeImage } = req.body || {};
      const result = await screenPerception.perceiveScreen({
        region: region || null,
        includeOcr: includeOcr !== false,
        includeUia: includeUia !== false,
        includeAsciiMap: includeAsciiMap !== false,
        includeImage: includeImage === true,
      });
      res.status(result.success ? 200 : 502).json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/screen/act', async (req, res) => {
    try {
      const result = await screenPerception.actOnScreen(req.body || {});
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/screen/write', async (req, res) => {
    try {
      const { text, title, durationMs, position } = req.body || {};
      const result = await writeScreenNote({ text, title, durationMs, position });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/screen/inspect-region', async (req, res) => {
    try {
      const { x, y, width, height, question, writeToScreen, durationMs } = req.body || {};
      const result = await inspectScreenRegion({
        x,
        y,
        width,
        height,
        question,
        writeToScreen: writeToScreen !== false,
        durationMs: durationMs ?? 7000,
      });
      res.status(result.success ? 200 : 502).json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/screen/autopilot', (req, res) => {
    try {
      const { instruction, delayMs, maxSteps, writeToScreen } = req.body || {};
      const run = startScreenAutopilot({
        instruction,
        delayMs: delayMs ?? 2500,
        maxSteps: maxSteps ?? 8,
        writeToScreen: writeToScreen !== false,
      });
      res.json({ success: true, ...run });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/screen/autopilot/stop', (req, res) => {
    const { runId } = req.body || {};
    stopScreenAutopilot(runId);
    res.json({ success: true });
  });
}
