import conversations from '../services/agentConversations.js';

const groups = {
  Marketing: ['agent-economics', 'agent-dialectics'],
  Socials: ['core-astra', 'agent-economics'],
  Coding: ['agent-cs', 'agent-dialectics'],
  Testing: ['agent-dialectics', 'agent-cs'],
};

function readGroup(value) {
  if (!value) return null;
  if (!Object.hasOwn(groups, value)) throw new Error('Unknown team.');
  return value;
}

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
    const group = readGroup(req.query.group);
    let thread = convId ? conversations.team(convId, group) : null;
    const allMessages = conversations.getAllTeamMessages({ limit: 200 });
    if (convId && !group) {
      const auxiliary = allMessages.filter((message) =>
        message.projectId === convId && !message.group && message.threadId !== thread?.id,
      );
      if (auxiliary.length) {
        thread = { ...(thread || { id: null, status: 'idle', projectId: convId }),
          messages: [...(thread?.messages || []), ...auxiliary]
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))),
        };
      }
    }
    return {
      thread,
      allMessages: req.query.agentId && req.query.agentId !== 'all'
        ? allMessages.filter((message) => message.senderId === req.query.agentId || message.targetAgentId === req.query.agentId)
        : allMessages,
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
    return conversations.toggleReaction(messageId, emoji, 'user');
  });
  route('post', '/api/team-chat/message-action', (req) => {
    const { operation, messageId, content } = req.body || {};
    if (!['edit', 'reply'].includes(operation)) throw new Error('Unknown team message action.');
    return conversations.updateTeamMessage({ messageId, operation, content, actorId: 'user' });
  });
  route('post', '/api/team-chat/messages', async (req) => {
    const conversationId = String(req.body?.conversationId || 'team-global').trim();
    let group = readGroup(req.body?.group);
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

    if (mentionedAgents.length > 1 || ['all', 'broadcast', 'team'].includes(targetAgentId)) {
      if (!group && !mentionedAgents.length) {
        const brief = content.toLowerCase();
        const specialties = [
          ['Testing', /\b(qa|testers?|testing|regression)\b/],
          ['Socials', /\b(socials?|social media|posts?|linkedin|instagram)\b/],
          ['Marketing', /\b(marketing|campaign|positioning|launch|growth)\b/],
          ['Coding', /\b(coding|implement|debug|refactor|bug)\b/],
        ];
        group = specialties.find(([, matches]) => matches.test(brief))?.[0] || null;
      }
      const { default: manager } = await import('../services/agentTeam.js');
      const available = roster.filter((a) => a.active !== false && a.enabled !== false &&
        !['OFFLINE', 'DISABLED', 'INACTIVE'].includes(String(a.status).toUpperCase()));
      const preferred = group ? groups[group] : manager.matchAgentsForMessage(content, 2).map((a) => a.id);
      const ids = mentionedAgents.length > 1 ? mentionedAgents.map((a) => a.id) :
        [...new Set([...preferred, 'agent-dialectics', 'agent-cs'])].slice(0, 4);
      const agents = ids.map((id) => available.find((a) => a.id === id)).filter(Boolean);
      const selected = mentionedAgents.length > 2 ? agents : agents.slice(0, 2);
      const { thread, results } = await conversations.consultTeam(conversationId, {
        content, targetAgentIds: selected.map((agent) => agent.id), replyTo, group,
      });
      return { thread, broadcast: true, results, agent: selected[0] };
    }

    return {
      thread: await conversations.sendTeam(conversationId, {
        content,
        targetAgentId,
        group,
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
