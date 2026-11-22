import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import conversations from '../../server/conversations.js';
import toolRegistry from '../../server/tools/registry.js';
import { selectWorkspaceTools } from '../../server/services/workspaceToolSelection.js';
import {
  indexConversation,
  openConversationVectorStore,
  removeConversation,
  searchConversationVectors,
  syncConversationDirectory,
} from '../../server/memory/conversation-vectors.js';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-conv-vectors-'));
  const directory = path.join(root, 'conversations');
  fs.mkdirSync(directory);
  const store = openConversationVectorStore({
    directory,
    databasePath: path.join(root, 'conversation-vectors.sqlite'),
  });
  t.after(() => {
    store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    store.db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { directory, store };
}

test('every saved conversation is searchable after the file changes or disappears', (t) => {
  const { directory, store } = fixture(t);
  fs.writeFileSync(
    path.join(directory, 'old.json'),
    JSON.stringify({
      id: 'old',
      title: 'Bridge notes',
      updatedAt: 10,
      messages: [
        { role: 'user', content: 'The quartzmarker lantern sits under the old bridge.' },
        { role: 'assistant', content: 'I noted the lantern.' },
      ],
    }),
  );
  fs.writeFileSync(
    path.join(directory, 'new.json'),
    JSON.stringify({
      id: 'new',
      title: 'Kitchen',
      updatedAt: 20,
      messages: [{ role: 'user', content: 'Buy bread.' }],
    }),
  );

  const first = syncConversationDirectory(store, directory);
  assert.equal(first.indexed, 2);
  const found = searchConversationVectors(store, 'where is the quartzmarker lantern', { limit: 4 });
  assert.equal(found[0].conversationId, 'old');
  assert.equal(found[0].title, 'Bridge notes');
  assert.match(found[0].snippet, /quartzmarker lantern/);

  const again = syncConversationDirectory(store, directory);
  assert.equal(again.indexed, 0);

  fs.writeFileSync(
    path.join(directory, 'old.json'),
    JSON.stringify({
      id: 'old',
      title: 'Bridge notes',
      updatedAt: 30,
      messages: [{ role: 'user', content: 'The lantern was moved to the harbor.' }],
    }),
  );
  syncConversationDirectory(store, directory);
  assert.equal(searchConversationVectors(store, 'quartzmarker', { limit: 4 }).length, 0);
  assert.match(
    searchConversationVectors(store, 'lantern harbor', { limit: 2 })[0].snippet,
    /harbor/,
  );

  fs.unlinkSync(path.join(directory, 'old.json'));
  const removed = syncConversationDirectory(store, directory);
  assert.equal(removed.removed, 1);
  assert.equal(searchConversationVectors(store, 'lantern harbor', { limit: 2 }).length, 0);

  assert.equal(store.db.prepare('SELECT count(*) AS n FROM chunks').get().n > 0, true);
});

test('a direct write replaces that conversation and leaves the others', (t) => {
  const { store } = fixture(t);
  indexConversation(store, {
    id: 'alpha',
    title: 'Alpha',
    updatedAt: 1,
    messages: [{ role: 'user', content: 'violet archive token' }],
  });
  indexConversation(store, {
    id: 'beta',
    title: 'Beta',
    updatedAt: 2,
    messages: [{ role: 'user', content: 'unrelated bakery order' }],
  });
  removeConversation(store, 'alpha');
  assert.equal(searchConversationVectors(store, 'violet archive token').length, 0);
  assert.equal(searchConversationVectors(store, 'bakery order')[0].conversationId, 'beta');
});

test('saved-chat search is available on an ordinary turn', () => {
  const definitions = [
    'write_file',
    'search_chat_history',
    'search_conversation_vectors',
    'get_chat_history',
  ].map((name) => ({
    type: 'function',
    function: { name },
  }));
  const names = selectWorkspaceTools(definitions, 'Build an invoice editor').map(
    (item) => item.function.name,
  );
  assert.ok(names.includes('search_chat_history'));
  assert.ok(names.includes('search_conversation_vectors'));
  assert.ok(names.includes('get_chat_history'));
});

test('toolCalls in assistant messages are indexed into vector chunks and searchable', (t) => {
  const { store } = fixture(t);
  indexConversation(store, {
    id: 'tool-conv-1',
    title: 'Chip design and file creation',
    updatedAt: Date.now(),
    messages: [
      { role: 'user', content: 'Generate quantum ALU architecture module' },
      {
        role: 'assistant',
        content: 'I created the quantum ALU component.',
        toolCalls: [
          {
            tool: 'write_file',
            args: { filepath: 'hardware/quantum_alu.v', description: 'Quantum ALU verilog unit' },
          },
        ],
      },
    ],
  });

  const matchesByFile = searchConversationVectors(store, 'quantum_alu.v');
  assert.ok(matchesByFile.length > 0);
  assert.equal(matchesByFile[0].conversationId, 'tool-conv-1');
  assert.match(matchesByFile[0].snippet, /quantum_alu/i);

  const matchesByAction = searchConversationVectors(store, 'write_file verilog');
  assert.ok(matchesByAction.length > 0);
  assert.equal(matchesByAction[0].conversationId, 'tool-conv-1');
});

test('conversations save, append, delete automatically synchronize with the vector database', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-conv-sync-'));
  const convDir = path.join(root, 'conversations');
  fs.mkdirSync(convDir);
  const previousDir = conversations.getStorageDir();

  conversations.setStorageDir(convDir);
  t.after(() => {
    conversations.setStorageDir(previousDir);
    fs.rmSync(root, { recursive: true, force: true });
  });

  conversations.save('conv-vector-test', [
    { role: 'user', content: 'We need to deploy hypersonic microservice telemetry.' },
    { role: 'assistant', content: 'Hypersonic telemetry microservice configured.' },
  ]);

  const found = conversations.search('hypersonic microservice telemetry');
  assert.ok(found.length > 0);
  assert.equal(found[0].conversationId, 'conv-vector-test');
  assert.match(found[0].title, /hypersonic/i);
  assert.match(found[0].snippet, /hypersonic/i);

  conversations.append('conv-vector-test', {
    role: 'user',
    content: 'Also activate Prometheus scrape endpoint at port 9090.',
  });

  const foundAppended = conversations.search('Prometheus scrape 9090');
  assert.ok(foundAppended.length > 0);
  assert.equal(foundAppended[0].conversationId, 'conv-vector-test');
  assert.match(foundAppended[0].snippet, /9090/);

  const deleted = conversations.delete('conv-vector-test');
  assert.equal(deleted, true);

  const afterDelete = conversations.search('hypersonic microservice telemetry');
  assert.equal(afterDelete.filter((m) => m.conversationId === 'conv-vector-test').length, 0);
});

test('agent tools search_conversation_vectors and search_chat_history execute vector search', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-tool-search-'));
  const convDir = path.join(root, 'conversations');
  fs.mkdirSync(convDir);
  const previousDir = conversations.getStorageDir();

  conversations.setStorageDir(convDir);
  t.after(() => {
    conversations.setStorageDir(previousDir);
    fs.rmSync(root, { recursive: true, force: true });
  });

  conversations.save('research-archive-1', [
    { role: 'user', content: 'Please summarize our neural manifold topological invariants experiment.' },
    { role: 'assistant', content: 'Topological invariants across neural manifolds show constant Betti numbers.' },
  ]);

  const vectorTool = toolRegistry.get('search_conversation_vectors');
  assert.ok(vectorTool);
  const vectorResult = await vectorTool.execute({
    query: 'neural manifold topological invariants',
    limit: 5,
  });
  assert.equal(vectorResult.vectorSearch, true);
  assert.ok(vectorResult.totalMatches > 0);
  assert.equal(vectorResult.matches[0].conversationId, 'research-archive-1');
  assert.match(vectorResult.matches[0].title, /neural manifold/i);
  assert.ok(typeof vectorResult.matches[0].similarityScore === 'number');

  const historyTool = toolRegistry.get('search_chat_history');
  assert.ok(historyTool);
  const historyResult = await historyTool.execute({
    query: 'Betti numbers neural manifolds',
    limit: 5,
  });
  assert.ok(historyResult.totalMatches > 0);
  assert.equal(historyResult.results[0].conversationId, 'research-archive-1');
  assert.match(historyResult.results[0].title, /neural manifold/i);
  assert.ok(typeof historyResult.results[0].matchScore === 'number');
});
