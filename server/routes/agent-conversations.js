import conversations from '../services/agentConversations.js';

export function registerAgentConversationRoutes(app) {
  const route = (method, url, handler) =>
    app[method](url, async (req, res) => {
      try {
        res.json({ success: true, ...(await handler(req)) });
      } catch (error) {
        res
          .status(/already waiting/.test(error.message) ? 409 : 400)
          .json({ success: false, error: error.message });
      }
    });
  route('get', '/api/team-chat', (req) => {
    const convId = String(req.query.conversationId || '').trim();
    const thread = convId ? conversations.team(convId) : null;
    return {
      thread,
      allMessages: conversations.getAllTeamMessages({
        limit: 200,
        agentId: req.query.agentId || null,
      }),
    };
  });
  route('get', '/api/team-chat/all', (req) => ({
    allMessages: conversations.getAllTeamMessages({
      limit: 200,
      agentId: req.query.agentId || null,
    }),
  }));
  route('post', '/api/team-chat/reactions', async (req) => {
    const messageId = req.body?.messageId;
    const emoji = req.body?.emoji;
    const actorId = req.body?.actorId || req.body?.userId || req.body?.agentId || 'user';
    return conversations.toggleReaction(messageId, emoji, actorId);
  });
  route('post', '/api/team-chat/messages', async (req) => {
    const conversationId = String(req.body?.conversationId || 'team-global').trim();
    let targetAgentId = req.body?.targetAgentId;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const replyTo = req.body?.replyTo || null;

    // Mentions routing: always resolve explicit @mentions in message text
    const roster = await conversations.roster();
    const mentionMatches = [...content.matchAll(/@([a-zA-Z0-9_-]+)/g)].map((m) => m[1].toLowerCase());
    const mentionedAgents = [];

    if (mentionMatches.includes('all') || mentionMatches.includes('team')) {
      targetAgentId = 'all';
    } else if (mentionMatches.length > 0) {
      for (const m of mentionMatches) {
        const match = roster.find(
          (a) =>
            a.id.toLowerCase() === m ||
            a.name.toLowerCase() === m ||
            (a.name.toLowerCase().startsWith('super') && a.name.slice(5).toLowerCase() === m),
        );
        if (match && !mentionedAgents.some((a) => a.id === match.id)) {
          mentionedAgents.push(match);
        }
      }
      if (
        mentionedAgents.length === 1 &&
        (!targetAgentId || targetAgentId === 'all' || targetAgentId === 'broadcast' || targetAgentId === 'team')
      ) {
        targetAgentId = mentionedAgents[0].id;
      }
    }

    if (mentionedAgents.length > 1) {
      const outcome = await conversations.consultTeamParallel(conversationId, {
        content,
        targetAgentIds: mentionedAgents.map((a) => a.id),
        replyTo,
      });
      return { thread: outcome.thread, broadcast: true, results: outcome.results };
    }

    if (targetAgentId === 'all' || targetAgentId === 'broadcast' || targetAgentId === 'team') {
      const { default: agentTeamManager } = await import('../services/agentTeam.js');
      const wantsMulti = /@(?:all|team)\b|\b(?:everyone|all agents|whole team)\b/i.test(content);
      const matched = agentTeamManager.matchAgentsForMessage(content, wantsMulti ? 3 : 1);
      if (matched.length > 1) {
        const outcome = await conversations.consultTeamParallel(conversationId, {
          content,
          targetAgentIds: matched.map((a) => a.id),
          replyTo,
        });
        return { thread: outcome.thread, broadcast: true, results: outcome.results };
      }
      const resolvedTarget = matched[0]?.id || 'agent-cs';
      const thread = await conversations.sendTeam(conversationId, {
        content,
        targetAgentId: resolvedTarget,
        replyTo,
      });
      return { thread, broadcast: true, agent: matched[0] || null };
    }

    return {
      thread: await conversations.sendTeam(conversationId, {
        content,
        targetAgentId,
        replyTo,
      }),
    };
  });
  route('get', '/api/agent-conversations', () => ({ threads: conversations.list() }));
  route('post', '/api/agent-conversations', async (req) => ({
    thread: await conversations.create({ agentIds: req.body?.agentIds, title: req.body?.title }),
  }));
  route('get', '/api/agent-conversations/:id', (req) => ({
    thread: conversations.get(req.params.id),
  }));
  route('delete', '/api/agent-conversations/:id', (req) => conversations.remove(req.params.id));
  // Sender identity is always user on the public UI route. Agent identity comes only from tools.
  route('post', '/api/agent-conversations/:id/messages', async (req) => ({
    thread: await conversations.send(req.params.id, {
      content: req.body?.content,
      targetAgentId: req.body?.targetAgentId,
      senderAgentId: 'user',
    }),
  }));
}
