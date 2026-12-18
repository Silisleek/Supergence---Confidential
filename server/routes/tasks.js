import express from 'express';
import taskScheduler, { createFixtureExecutor } from '../services/taskScheduler.js';

export function registerTaskRoutes(app) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const conversationId = req.query.conversationId ? String(req.query.conversationId) : null;
    const tasks = taskScheduler.list(conversationId);
    const activeCount = tasks.filter((t) =>
      ['queued', 'awaiting_approval', 'running', 'verifying'].includes(t.status),
    ).length;
    res.json({ success: true, tasks, activeCount });
  });

  router.post('/fixture', (req, res) => {
    try {
      const {
        conversationId = 'global',
        voiceSessionId = null,
        turnId = null,
        title = 'Independent fixture task',
        resourceKey = null,
        durationMs = 2400,
        steps = 6,
        recordPartialEffectAtStep = null,
        requiresApproval = false,
        approvalGrant = null,
        target = null,
        effectDescription = null,
      } = req.body || {};

      const task = taskScheduler.enqueue({
        conversationId,
        voiceSessionId,
        turnId,
        title,
        kind: 'fixture',
        resourceKey,
        requiresApproval,
        approvalGrant,
        target,
        effectDescription,
        executor: createFixtureExecutor({
          durationMs: Math.min(30000, Math.max(100, Number(durationMs) || 2400)),
          steps: Math.min(50, Math.max(1, Number(steps) || 6)),
          recordPartialEffectAtStep,
          effectLabel: title,
        }),
      });

      res.json({ success: true, task });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post('/command', (req, res) => {
    const { text = '', conversationId = null } = req.body || {};
    const result = taskScheduler.resolveVoiceCommand(text, conversationId);
    res.json({ success: true, ...result });
  });

  router.post('/stop-all', (req, res) => {
    const { conversationId = null } = req.body || {};
    const canceled = taskScheduler.cancelAll(conversationId);
    res.json({
      success: true,
      canceled,
      tasks: taskScheduler.list(conversationId),
    });
  });

  router.post('/:taskId/stop', (req, res) => {
    const { taskId } = req.params;
    const { reason = 'Stopped by user' } = req.body || {};
    const result = taskScheduler.cancel(taskId, reason);
    if (!result.ok) {
      return res.status(404).json({ success: false, error: result.error });
    }
    return res.json({ success: true, ...result });
  });

  router.post('/:taskId/approve', (req, res) => {
    const { taskId } = req.params;
    const result = taskScheduler.approve(taskId, req.body?.grant || null);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({ success: true, ...result });
  });

  app.use('/api/sis/tasks', router);
}

export default registerTaskRoutes;
