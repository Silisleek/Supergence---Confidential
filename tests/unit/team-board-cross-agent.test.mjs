import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runtimeAccess } from '../../server/services/runtimeAccess.js';

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-team-board-test-'));
process.env.SIS_DATA_DIR = tempDataDir;

const { default: conversations, configureAgentConversationRuntime } = await import(
  '../../server/services/agentConversations.js'
);
const { agentMessageTools } = await import('../../server/tools/agent-message-tools.js');
const { default: agentTeam } = await import('../../server/services/agentTeam.js');

test.after(() => {
  try {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  } catch {}
});

test('agentMessageTools.broadcast_team_message allows broadcasting and unifies messages on team board', async () => {
  const result = await agentMessageTools.broadcast_team_message.execute({
    content: 'Unit test broadcast: reviewing system invariants.',
  });
  assert.equal(result.success, true);
  assert.equal(result.broadcast, true);

  const msgs = conversations.getAllTeamMessages({ limit: 50 });
  assert.ok(Array.isArray(msgs), 'Should return an array of messages');
  assert.ok(msgs.length > 0, 'Should have messages in the team board');
  const first = msgs[0];
  assert.ok(first.id, 'Message must have an id');
  assert.ok(first.content, 'Message must have content');

  const prompt = conversations.getSharedTeamContextPrompt(null, 5);
  assert.ok(typeof prompt === 'string', 'Should return prompt string');
  assert.ok(prompt.includes('Shared Team Message Board'), 'Prompt should include team board header');
});

test('AgentConversations.consultTeamParallel and delegate_team_tasks run multi-agent delegation concurrently without lock collisions', async () => {
  let active = 0;
  let maxConcurrent = 0;
  const projectIds = [];
  configureAgentConversationRuntime({
    reply: async ({ agent, messages, projectId }) => {
      projectIds.push(projectId);
      active++;
      maxConcurrent = Math.max(maxConcurrent, active);
      await new Promise((r) => setTimeout(r, 40));
      active--;
      const last = messages.at(-1)?.content || '';
      return `[${agent.id}] ack: ${last.slice(0, 60)}`;
    },
  });

  const parallel = await conversations.consultTeamParallel('proj-parallel-test', {
    content: 'Review security and 3D shader performance',
    targetAgentIds: ['agent-cs', 'core-astra'],
    senderAgentId: 'user',
    provenance: 'user',
  });

  assert.equal(parallel.results.length, 2);
  assert.ok(maxConcurrent >= 2, `Expected parallel execution, got maxConcurrent=${maxConcurrent}`);
  assert.ok(parallel.results.every((r) => r.success && r.content));

  const delegated = await runtimeAccess.run({ conversationId: 'shared-project' }, () => agentMessageTools.delegate_team_tasks.execute({
    sharedBrief: 'Keep modules small and dependency-free.',
    tasks: [
      { targetAgentId: 'agent-cs', objective: 'Audit REST routes' },
      { targetAgentId: 'agent-biology', objective: 'Verify assay schema' },
    ],
  }));
  assert.equal(delegated.success, true);
  assert.equal(delegated.delegatedCount, 2);
  assert.ok(delegated.results.every((r) => r.success && r.reply.includes('Keep modules small')));
  assert.deepEqual(projectIds.slice(-2), ['shared-project', 'shared-project']);
  const board = conversations.getAllTeamMessages({ limit: 200 })
    .filter((message) => message.projectId === 'shared-project');
  assert.equal(board.filter((message) => message.provenance === 'model-reply').length, 2);
  assert.ok(board.some((message) => message.senderId === 'agent-cs'));
  assert.ok(board.some((message) => message.senderId === 'agent-biology'));
});

test('AgentConversations.getAllTeamMessages unifies all messages from across the team', async () => {
  const msgs = conversations.getAllTeamMessages({ limit: 50 });
  assert.ok(Array.isArray(msgs), 'Should return an array of messages');
  assert.ok(msgs.length > 0, 'Should have messages in the team board');
  const first = msgs[0];
  assert.ok(first.id, 'Message must have an id');
  assert.ok(first.content, 'Message must have content');
});

test('AgentConversations.getSharedTeamContextPrompt produces cross-agent shared context', async () => {
  const prompt = conversations.getSharedTeamContextPrompt(null, 5);
  assert.ok(typeof prompt === 'string', 'Should return prompt string');
  assert.ok(prompt.includes('Shared Team Message Board'), 'Prompt should include team board header');
});

test('agentMessageTools.read_team_board enables any agent to read all team messages', async () => {
  const result = await agentMessageTools.read_team_board.execute({ limit: 10 });
  assert.equal(result.success, true);
  assert.ok(result.count >= 1);
  assert.ok(Array.isArray(result.messages));
});

test('AgentTeamManager.matchAgentsForMessage ranks matching specialist agents cleanly', () => {
  const matched = agentTeam.matchAgentsForMessage(
    'Debug a distributed systems compiler and backend algorithm',
    2,
  );
  assert.ok(Array.isArray(matched));
  assert.ok(matched.length >= 1 && matched.length <= 2);
  assert.equal(matched[0].id, 'agent-cs');
});
