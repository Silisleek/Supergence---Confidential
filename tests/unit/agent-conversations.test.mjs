import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AgentConversations,
  configureAgentConversationRuntime,
} from '../../server/services/agentConversations.js';

const roster = async () => [
  { id: 'alpha', name: 'Alpha', role: 'Engineer' },
  { id: 'beta', name: 'Beta', role: 'Researcher' },
];
test('independent persisted side conversations preserve sender provenance and failures', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-conversations-'));
  try {
    let release;
    const store = new AgentConversations({
      directory,
      roster,
      reply: async () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    const thread = await store.create({ agentIds: ['alpha', 'beta'] });
    const pending = store.send(thread.id, {
      content: 'Check this',
      targetAgentId: 'beta',
      senderAgentId: 'alpha',
      provenance: 'agent-tool',
    });
    // Allow the asynchronous roster lookup to finish; synchronize on actual state.
    while (store.get(thread.id).status !== 'replying')
      await new Promise((resolve) => setImmediate(resolve));
    assert.equal(store.get(thread.id).messages[0].senderId, 'alpha');
    assert.throws(() => store.remove(thread.id), /waiting/);
    await assert.rejects(
      store.send(thread.id, { content: 'Conflicting reply', targetAgentId: 'alpha' }),
      /waiting/,
    );
    const providerReply = new String('Observed reply');
    providerReply.text = 'Observed reply';
    release(providerReply);
    const result = await pending;
    assert.equal(result.messages[1].senderId, 'beta');
    assert.equal(
      new AgentConversations({ directory, roster }).get(thread.id).messages[1].content,
      'Observed reply',
    );
    store.reply = async () => {
      throw new Error('Provider unavailable');
    };
    const failed = await store.send(thread.id, {
      content: 'Retain my message',
      targetAgentId: 'alpha',
    });
    assert.equal(failed.status, 'error');
    assert.equal(failed.messages.at(-2).senderId, 'user');
    assert.equal(failed.messages.at(-1).provenance, 'reply-error');
    assert.equal(failed.messages.at(-1).replyTo, failed.messages.at(-2).id);
    assert.equal(failed.error, 'Provider unavailable');
    assert.equal(store.remove(thread.id).removed, true);
    assert.throws(() => store.get(thread.id), /not found/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('configured user chat streams actual callback text and keeps tool activity outside messages', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-conversations-'));
  try {
    let release;
    configureAgentConversationRuntime({
      reply: async ({ onToken, onToolCall, onToolResult }) => {
        onToken('Reading the selected source.');
        onToolCall({ id: 'test-call', tool: 'read_file', status: 'RUNNING' });
        await new Promise((resolve) => {
          release = resolve;
        });
        onToolResult({
          id: 'test-call',
          tool: 'read_file',
          status: 'RESOLVED',
          output: { bytes: 12 },
        });
        return 'The source was read.';
      },
    });
    const store = new AgentConversations({ directory, roster });
    const thread = await store.create({ agentIds: ['alpha'] });
    const pending = store.send(thread.id, { content: 'Read the source.' });
    while (!store.get(thread.id).streamingReply)
      await new Promise((resolve) => setImmediate(resolve));
    const live = store.get(thread.id);
    assert.equal(live.streamingReply, 'Reading the selected source.');
    assert.equal(live.messages.length, 1);
    assert.equal(live.activity[0].phase, 'call');
    release();
    const result = await pending;
    assert.equal(result.streamingReply, undefined);
    assert.equal(result.messages.length, 2);
    assert.equal(result.activity[0].phase, 'result');
    assert.equal(result.activity[0].output.bytes, 12);
    assert.equal(result.messages[1].activity[0].id, 'test-call');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('project team chat records real delegation and isolates other projects', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-team-chat-'));
  try {
    const received = [];
    configureAgentConversationRuntime({
      reply: async (context) => {
        received.push({
          projectId: context.projectId,
          provenance: context.provenance,
          agent: context.agent.id,
        });
        context.onToolCall({ id: 'work-1', tool: 'read_file', status: 'RUNNING' });
        context.onToolResult({
          id: 'work-1',
          tool: 'read_file',
          status: 'RESOLVED',
          output: { bytes: 12 },
        });
        return 'Actual agent response';
      },
    });
    const store = new AgentConversations({ directory, roster });
    const first = await store.sendTeam('project-a', {
      content: 'Inspect the file',
      targetAgentId: 'alpha',
    });
    assert.deepEqual(
      first.messages.map(({ senderId }) => senderId),
      ['user', 'alpha'],
    );
    assert.equal(first.activity[0].status, 'RESOLVED');
    const second = await store.messageAgent({
      projectId: 'project-a',
      senderAgentId: 'alpha',
      targetAgentId: 'beta',
      content: 'Please review the findings.',
    });
    assert.equal(second.id, first.id);
    assert.deepEqual(
      second.messages.slice(-2).map(({ senderId }) => senderId),
      ['alpha', 'beta'],
    );
    assert.deepEqual(
      received.map(({ projectId, provenance }) => [projectId, provenance]),
      [
        ['project-a', 'user'],
        ['project-a', 'agent-tool'],
      ],
    );
    assert.equal(store.team('project-b'), null);
    await assert.rejects(
      store.messageAgent({
        projectId: 'project-b',
        threadId: first.id,
        senderAgentId: 'supergence',
        targetAgentId: 'alpha',
        content: 'Wrong project',
      }),
      /another project/,
    );
    assert.throws(() => store.team('../outside'), /Invalid|valid/);
    const restored = new AgentConversations({ directory, roster });
    assert.equal(restored.team('project-a').messages.length, 4);
    assert.equal(restored.team('project-a').messages[2].content, 'Please review the findings.');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('task teams persist a peer review linked to the actual first reply in the same project', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-peer-review-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  configureAgentConversationRuntime({ reply: async ({ messages, peerReview }) => {
    if (!peerReview) return 'The form fails when submitted empty.';
    assert.equal(messages.at(-1).content, 'The form fails when submitted empty.');
    return 'Add an empty-input regression case.';
  } });
  const store = new AgentConversations({ directory, roster });
  const agents = await roster();
  const first = await store.collaborate('project-a', { group: 'Coding', agents, content: 'Debug the form' });
  const [user, lead, review] = first.messages;
  assert.equal(lead.replyTo, user.id);
  assert.equal(review.replyTo, lead.id);
  assert.equal(review.targetAgentId, lead.senderId);
  assert.equal(review.senderId, 'beta');
  const restarted = new AgentConversations({ directory, roster });
  assert.equal(restarted.team('project-a', 'Coding').id, first.id);
  assert.equal(restarted.team('project-a', 'Marketing'), null);
  assert.equal(restarted.team('project-b', 'Coding'), null);
});

test('team turns preserve progress, partial work and individual failures before the next agent', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-team-sequential-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new AgentConversations({ directory, roster: async () => [
    ...(await roster()), { id: 'gamma', name: 'Gamma' },
  ] });
  configureAgentConversationRuntime({ reply: async ({ agent, messages, peerReview, onWorkStep, onToken }) => {
    if (agent.id === 'alpha') return 'Observed lead result';
    assert.equal(peerReview, true);
    assert.equal(messages.at(-1).content, agent.id === 'beta' ? 'Observed lead result' : 'Partial review');
    if (agent.id === 'gamma') return 'Independent verification';
    onWorkStep({ kind: 'commentary', text: 'I found the relevant form.' });
    onWorkStep({ kind: 'commentary', text: 'I found the relevant form.' });
    onToken('Partial review');
    throw new Error('Provider disconnected');
  } });
  const { thread, results } = await store.consultTeam('project-sequential', {
    content: 'Check the form', targetAgentIds: ['alpha', 'beta', 'gamma'],
  });
  assert.deepEqual(results.map(({ success }) => success), [true, false, true]);
  assert.deepEqual(thread.messages.map(({ provenance }) => provenance),
    ['user', 'model-reply', 'agent-update', 'partial-reply', 'reply-error', 'peer-review']);
  assert.equal(thread.messages[4].content, 'Provider disconnected');
  const loaded = new AgentConversations({ directory, roster }).team('project-sequential');
  assert.deepEqual(loaded.messages, thread.messages);
});

test('Team participants can reply and react, and only the author can edit', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-message-actions-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new AgentConversations({ directory, roster });
  const thread = await store.collaborate('project-action', {
    agents: [{ id: 'alpha' }], content: 'Original user post',
  });
  const original = thread.messages[0];
  const { message: reply } = await store.updateTeamMessage({
    messageId: original.id, actorId: 'beta', projectId: 'project-action',
    operation: 'reply', content: 'I have a follow-up.',
  });
  assert.equal(reply.replyTo, original.id);
  const reaction = await store.updateTeamMessage({
    messageId: reply.id, actorId: 'user', operation: 'react', emoji: '👍',
  });
  assert.deepEqual(reaction.reactions['👍'].users, ['user']);
  await assert.rejects(store.updateTeamMessage({
    messageId: reply.id, actorId: 'user', operation: 'edit', content: 'Wrong author',
  }), /Only the author/);
  const { message: edited } = await store.updateTeamMessage({
    messageId: reply.id, actorId: 'beta', projectId: 'project-action',
    operation: 'edit', content: 'Corrected follow-up.',
  });
  assert.equal(edited.content, 'Corrected follow-up.');
  assert.ok(edited.editedAt);
  assert.deepEqual(new AgentConversations({ directory, roster }).get(thread.id).messages.at(-1), edited);
});
