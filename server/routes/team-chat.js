import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const TEAM_CHAT_STORE = path.join(DATA_DIR, 'team-chat-history.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// In-memory messages store with persistent disk backing
let messagesStore = [];

function loadStore() {
  try {
    if (fs.existsSync(TEAM_CHAT_STORE)) {
      const data = JSON.parse(fs.readFileSync(TEAM_CHAT_STORE, 'utf8'));
      if (Array.isArray(data)) {
        messagesStore = data;
        return;
      }
    }
  } catch (err) {
    console.warn('[TeamChat] Could not load chat history:', err.message);
  }
  messagesStore = [];
}

function saveStore() {
  try {
    fs.writeFileSync(TEAM_CHAT_STORE, JSON.stringify(messagesStore, null, 2), 'utf8');
  } catch (err) {
    console.warn('[TeamChat] Could not save chat history:', err.message);
  }
}

loadStore();

export function registerTeamChatRoutes(app, agentTeamManager) {
  // GET /api/team-chat
  app.get('/api/team-chat', (req, res) => {
    try {
      const convId = req.query.conversationId || 'team-global';
      const scope = req.query.scope || 'all';

      let filtered = [...messagesStore];
      if (scope === 'project' && req.query.conversationId) {
        filtered = filtered.filter(
          (m) => !m.conversationId || m.conversationId === req.query.conversationId,
        );
      }

      res.json({
        success: true,
        thread: {
          id: convId,
          status: 'idle',
          messages: filtered,
        },
        allMessages: filtered,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // POST /api/team-chat/messages
  app.post('/api/team-chat/messages', async (req, res) => {
    try {
      const { conversationId, targetAgentId, content, replyTo } = req.body || {};
      if (!content || !content.trim()) {
        return res.status(400).json({ success: false, error: 'Message content is required' });
      }

      const allAgents = agentTeamManager ? agentTeamManager.getAllAgents() : [];
      let targetAgent = null;
      let targetName = 'Whole Team';

      if (targetAgentId && targetAgentId !== 'all') {
        targetAgent = allAgents.find((a) => a.id === targetAgentId || a.name?.toLowerCase() === targetAgentId.toLowerCase());
        targetName = targetAgent?.name || targetAgentId;
      }

      const userMsg = {
        id: `msg-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
        conversationId: conversationId || 'team-global',
        senderId: 'user',
        senderName: 'You',
        targetAgentId: targetAgentId || 'all',
        targetName,
        content: content.trim(),
        replyTo: replyTo || null,
        reactions: {},
        createdAt: new Date().toISOString(),
      };

      messagesStore.push(userMsg);

      const respondingAgent = targetAgent || allAgents[0] || {
        id: 'agent-cs',
        name: 'Superbit',
        role: 'Systems Architecture & Engineering Lead',
      };

      let agentReply = null;
      try {
        const { quickAI } = await import('../api/openrouter.js');
        const aiText = await quickAI({
          systemPrompt: `You are ${respondingAgent.name} (${respondingAgent.role || 'AI teammate'}) collaborating in team chat. Respond concisely and honestly.`,
          messages: [{ role: 'user', content: content.trim() }],
          temperature: 0.3,
        });
        if (typeof aiText === 'string' && aiText.trim()) {
          agentReply = {
            id: `msg-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
            conversationId: conversationId || 'team-global',
            senderId: respondingAgent.id,
            senderName: respondingAgent.name,
            targetAgentId: 'user',
            targetName: 'You',
            content: aiText.trim(),
            replyTo: userMsg.id,
            reactions: {},
            createdAt: new Date().toISOString(),
          };
          messagesStore.push(agentReply);
        }
      } catch (_err) {
        // AI provider unavailable; do not fabricate a canned reply.
      }

      saveStore();

      res.json({
        success: true,
        message: userMsg,
        reply: agentReply,
        aiAvailable: Boolean(agentReply),
        status: agentReply ? 'idle' : 'unavailable',
        ...(agentReply
          ? {}
          : { notice: 'Agent response unavailable: no active AI provider configured.' }),
        thread: {
          id: conversationId || 'team-global',
          status: agentReply ? 'idle' : 'unavailable',
          messages: messagesStore,
        },
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // POST /api/team-chat/reactions
  app.post('/api/team-chat/reactions', (req, res) => {
    try {
      const { messageId, emoji } = req.body || {};
      if (!messageId || !emoji) {
        return res.status(400).json({ success: false, error: 'messageId and emoji are required' });
      }

      const msg = messagesStore.find((m) => m.id === messageId);
      if (!msg) {
        return res.status(404).json({ success: false, error: 'Message not found' });
      }

      if (!msg.reactions) msg.reactions = {};

      const current = msg.reactions[emoji] || { count: 0, userReacted: false };
      if (current.userReacted) {
        current.count = Math.max(0, current.count - 1);
        current.userReacted = false;
        if (current.count === 0) {
          delete msg.reactions[emoji];
        } else {
          msg.reactions[emoji] = current;
        }
      } else {
        current.count += 1;
        current.userReacted = true;
        msg.reactions[emoji] = current;
      }

      saveStore();
      res.json({ success: true, reactions: msg.reactions });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}

export default registerTeamChatRoutes;
