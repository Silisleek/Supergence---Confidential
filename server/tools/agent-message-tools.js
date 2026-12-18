import conversations from '../services/agentConversations.js';
import { runtimeAccess } from '../services/runtimeAccess.js';

export const agentMessageTools = {
  list_team_agents: {
    name: 'list_team_agents',
    description:
      'List actual available Supergence teammates and their IDs, roles and status before delegating.',
    parameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      const { default: team } = await import('../services/agentTeam.js');
      return {
        agents: team
          .getAllAgents()
          .filter(
            (agent) =>
              agent.active !== false &&
              agent.enabled !== false &&
              !['INACTIVE', 'OFFLINE', 'DISABLED'].includes(
                String(agent.status || '').toUpperCase(),
              ),
          )
          .map(({ id, name, role, domain, status }) => ({ id, name, role, domain, status })),
      };
    },
  },
  send_agent_message: {
    name: 'send_agent_message',
    description:
      'Send an actual message to another available Supergence agent and receive its real model reply. Persists the exchange in the project team chat visible to the user. The recipient can work with the same project and access controls. Use the live roster agent ID; sender identity comes from the active task context.',
    parameters: { targetAgentId: 'string', content: 'string', threadId: 'string' },
    required: ['targetAgentId', 'content'],
    execute: async ({ targetAgentId, content, threadId }) => {
      const context = runtimeAccess.currentContext() || {};
      if (context.teamWorker)
        throw new Error(
          'A delegated agent cannot start another delegation while the team chat is busy. Report your findings to the sender.',
        );
      if ((context.agentMessageDepth || 0) >= 2)
        throw new Error('Agent messaging depth limit reached.');
      context.agentMessageCount = (context.agentMessageCount || 0) + 1;
      if (context.agentMessageCount > 4)
        throw new Error('This turn reached its four agent-message limit.');
      const senderAgentId =
        !context.agentId || context.agentId === 'agent-supergence' ? 'supergence' : context.agentId;
      const projectId = context.teamProjectId || context.conversationId;
      const thread = await runtimeAccess.run(
        { agentMessageDepth: (context.agentMessageDepth || 0) + 1, teamProjectId: projectId },
        () =>
          conversations.messageAgent({
            targetAgentId,
            content,
            threadId,
            senderAgentId,
            projectId,
          }),
      );
      return {
        success: thread.status !== 'error',
        threadId: thread.id,
        status: thread.status,
        error: thread.error,
        messages: thread.messages.slice(-2),
      };
    },
  },
  update_team_message: {
    name: 'update_team_message',
    description: 'Reply to or react to a Team message in the current project, or edit your own Team message. Use its message ID from the team board. A posted reply is linked to the original message.',
    parameters: {
      type: 'object',
      properties: {
        messageId: { type: 'string' },
        operation: { type: 'string', enum: ['reply', 'react', 'edit'] },
        content: { type: 'string' },
        emoji: { type: 'string' },
      },
      required: ['messageId', 'operation'],
    },
    execute: ({ messageId, operation, content, emoji }) => {
      const context = runtimeAccess.currentContext();
      const projectId = context?.teamProjectId || context?.conversationId;
      if (!projectId || !context?.agentId) throw new Error('This action requires an active project agent.');
      const actorId = context.agentId === 'agent-supergence' ? 'supergence' : context.agentId;
      return conversations.updateTeamMessage({ messageId, operation, content, emoji, actorId, projectId });
    },
  },
  read_agent_conversation: {
    name: 'read_agent_conversation',
    description:
      'Read an existing persistent side conversation, or list conversation metadata when no threadId is supplied.',
    parameters: { threadId: 'string' },
    execute: ({ threadId }) =>
      threadId ? { thread: conversations.get(threadId) } : { threads: conversations.list() },
  },
  delegate_team_tasks: {
    name: 'delegate_team_tasks',
    description:
      'Fan out up to 4 independent subtasks to multiple Supergence specialists in parallel, executing them concurrently in the shared project workspace and returning all verified findings in one batch.',
    parameters: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          description: 'Array of { targetAgentId, objective } objects for parallel specialist execution.',
          items: {
            type: 'object',
            properties: {
              targetAgentId: { type: 'string' },
              objective: { type: 'string' },
            },
            required: ['targetAgentId', 'objective'],
          },
        },
        sharedBrief: {
          type: 'string',
          description: 'Optional shared goal/context prepended to each specialist assignment.',
        },
      },
      required: ['tasks'],
    },
    execute: async ({ tasks = [], sharedBrief = '' } = {}) => {
      const context = runtimeAccess.currentContext() || {};
      if (context.teamWorker)
        throw new Error('A delegated agent cannot fan out further delegations.');
      if (!Array.isArray(tasks) || tasks.length === 0)
        throw new Error('Provide at least one { targetAgentId, objective } task.');
      const senderAgentId =
        !context.agentId || context.agentId === 'agent-supergence' ? 'supergence' : context.agentId;
      const projectId = context.teamProjectId || context.conversationId || `team-${Date.now()}`;
      const batch = tasks
        .slice(0, 4)
        .filter((t) => t?.targetAgentId && (t?.objective || t?.task));
      if (!batch.length) throw new Error('Each task requires targetAgentId and objective.');

      const settled = await Promise.allSettled(
        batch.map((item, idx) => {
          const objectiveText = item.objective || item.task;
          const prompt = sharedBrief
            ? `Shared Goal: ${sharedBrief}\n\nYour Assigned Subtask: ${objectiveText}`
            : objectiveText;
          const safeBase = String(projectId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 130);
          const workerProjectId =
            batch.length > 1
              ? `${safeBase}_${String(item.targetAgentId).replace(/[^a-zA-Z0-9_-]/g, '_')}_${idx}`.slice(0, 180)
              : safeBase;
          return runtimeAccess.run(
            { agentMessageDepth: (context.agentMessageDepth || 0) + 1, teamProjectId: projectId },
            () =>
              conversations.consultTeamParallel(workerProjectId, {
                content: prompt,
                targetAgentIds: [item.targetAgentId],
                senderAgentId,
                provenance: 'agent-tool',
                workspaceProjectId: projectId,
              }),
          );
        }),
      );

      const results = settled.map((res, idx) => {
        const targetAgentId = batch[idx].targetAgentId;
        if (res.status === 'fulfilled') {
          const reply = res.value?.thread?.messages?.findLast(
            (message) => message.senderId === targetAgentId && message.provenance === 'model-reply',
          );
          return {
            targetAgentId,
            success: res.value?.thread?.status !== 'error',
            threadId: res.value?.thread?.id,
            reply: res.value?.thread?.status === 'error' ? '' : reply?.content || '',
            error: res.value?.thread?.error || null,
          };
        }
        return {
          targetAgentId,
          success: false,
          reply: '',
          error: res.reason?.message || 'Delegation failed.',
        };
      });

      return {
        success: results.some((r) => r.success),
        projectId,
        delegatedCount: results.length,
        results,
      };
    },
  },
  read_team_board: {
    name: 'read_team_board',
    description:
      'Read all recent messages, discussions, and findings from across the whole team (all specialized agents). Enables agents to see what others have said or completed and work together collaboratively.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Number of recent team messages to read (default 20)' },
        agentId: { type: 'string', description: 'Optional agent ID filter' },
      },
      required: [],
    },
    execute: async ({ limit = 20, agentId } = {}) => {
      const messages = conversations.getAllTeamMessages({ limit, agentId });
      return {
        success: true,
        count: messages.length,
        messages: messages.map((m) => ({
          sender: m.senderName,
          target: m.targetAgentId || 'team',
          time: m.createdAt,
          content: m.content,
        })),
      };
    },
  },
  broadcast_team_message: {
    name: 'broadcast_team_message',
    description:
      'Broadcast a message, finding, or coordination request to the whole team board so every agent can read it and assist.',
    parameters: { content: 'string' },
    required: ['content'],
    execute: async ({ content }) => {
      const context = runtimeAccess.currentContext() || {};
      const senderAgentId =
        !context.agentId || context.agentId === 'agent-supergence' ? 'supergence' : context.agentId;
      const { default: team } = await import('../services/agentTeam.js');
      const item = team.logTeamActivity({
        senderId: senderAgentId,
        senderName: senderAgentId === 'supergence' ? 'Supergence' : senderAgentId,
        targetId: 'all',
        targetName: 'Whole Team',
        type: 'TEAM_BROADCAST',
        message: content,
      });
      return {
        success: true,
        broadcast: true,
        message: 'Broadcast posted to shared team board.',
        activityId: item.id,
      };
    },
  },
};
