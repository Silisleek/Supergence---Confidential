import { createAssistantConversation, getConversation, listConversations } from '../conversations.js';
import { runtimeAccess } from '../services/runtimeAccess.js';
import { checkProjectPage } from '../services/projectPageCheck.js';
import teamChats from '../services/agentConversations.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import workspace from '../workspace/manager.js';
import { callAI } from '../api/openrouter.js';
import brain from '../orchestrator/brain.js';
import { ProactiveSuggestions } from '../services/proactiveSuggestions.js';

export async function registerProactiveSuggestionRoutes(app, busy) {
  const directory =
    process.env.SIS_DATA_DIR || fileURLToPath(new URL('../../data', import.meta.url));
  const service = await new ProactiveSuggestions({
    directory: path.resolve(directory),
    workspace: workspace.root,
    complete: callAI,
    busy,
    inspectPage: async (url) => {
      if (!runtimeAccess.settings.browser) throw new Error('Browser access is turned off.');
      const result = await checkProjectPage(url);
      if (!runtimeAccess.settings.browser) throw new Error('Browser access was turned off during the check.');
      return result;
    },
    reviewFinding: async (item, stillEnabled) => {
      const roster = await teamChats.roster();
      const agents = ['agent-dialectics', 'agent-cs'].map((id) => roster.find((a) =>
        a.id === id && a.enabled !== false && a.active !== false &&
        !['DISABLED', 'INACTIVE', 'OFFLINE'].includes(String(a.status).toUpperCase()))).filter(Boolean);
      if (!agents.length || !stillEnabled()) return;
      await teamChats.collaborate(item.conversationId, {
        content: `${item.why}\n\nObserved page: ${item.evidence[0].url}`,
        agents, evidenceReview: true, stillEnabled,
      });
    },
    publish: (item) => {
      const sources = item.evidence.map((e) => e.url || (e.path ? `${e.folder}/${e.path}` : e.title || e.section)).filter(Boolean);
      item.conversationId = `check-in-${item.id}`;
      createAssistantConversation(item.conversationId, item.title,
        [item.why, ...sources, `Would you like me to work on this next? ${item.prompt}`].join('\n\n'));
    },
    broadcast: (event, data) => brain.broadcast?.(event, data),
  }).init();
  app.post('/api/proactive-suggestions/welcome', (_req, res) => {
    const existing = getConversation('supergence-welcome');
    const recent = !existing && listConversations().find((chat) =>
      !chat.id.startsWith('check-in-') && !chat.activeRequest);
    const question = recent
      ? `Would you like to pick up "${recent.title}" or work on something else next?`
      : 'What should I keep an eye on for you? Tell me about the project you want to grow or the first thing you want me to fix.';
    const conversation = existing || createAssistantConversation('supergence-welcome', 'Getting started', question);
    res.json({ conversationId: conversation.id });
  });
  app.get('/api/proactive-suggestions', (_req, res) => res.json(service.snapshot()));
  app.patch('/api/proactive-suggestions/settings', async (req, res) => {
    try {
      const snapshot = await service.update(req.body);
      res.json(snapshot);
      void service.tick().catch((error) => console.warn('[Project check-in]', error.message));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.post('/api/proactive-suggestions/check', async (_req, res) => {
    try {
      res.json(await service.check());
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.post('/api/proactive-suggestions/activity', (req, res) => {
    service.recordActivity(req.body);
    res.json({ recorded: service.state.settings.enabled && service.state.settings.activity });
  });
  app.post('/api/proactive-suggestions/read', async (req, res) => {
    try {
      res.json(await service.markRead(req.body.id));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  return service;
}
