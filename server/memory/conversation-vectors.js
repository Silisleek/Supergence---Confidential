import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const STOP = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'was',
  'were',
  'with',
]);

export function dataDirectory() {
  return process.env.SIS_DATA_DIR ? path.resolve(process.env.SIS_DATA_DIR) : path.join(root, 'data');
}

export function openConversationVectorStore(options = {}) {
  const directory = options.directory || path.join(dataDirectory(), 'conversations');
  const databasePath = options.databasePath || path.join(dataDirectory(), 'conversation-vectors.sqlite');
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      directory TEXT,
      updated_at INTEGER NOT NULL,
      content_hash TEXT NOT NULL,
      message_count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      title TEXT NOT NULL,
      role TEXT,
      message_index INTEGER,
      updated_at INTEGER,
      text TEXT NOT NULL,
      vector TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chunks_by_conversation ON chunks(conversation_id);
  `);
  try {
    db.exec(`ALTER TABLE conversations ADD COLUMN directory TEXT DEFAULT ''`);
  } catch (_) {}
  const store = {
    db,
    directory,
    chunks: new Map(),
    words: new Map(),
  };
  loadStore(store);
  return store;
}

function loadStore(store) {
  const rows = store.db.prepare('SELECT id, conversation_id, title, role, message_index, updated_at, text, vector FROM chunks').all();
  for (const row of rows) addChunk(store, rowToChunk(row));
}

function rowToChunk(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    title: row.title,
    role: row.role,
    messageIndex: row.message_index,
    updatedAt: row.updated_at,
    text: row.text,
    vector: JSON.parse(row.vector),
  };
}

function addChunk(store, chunk) {
  store.chunks.set(chunk.id, chunk);
  for (const word of Object.keys(chunk.vector)) {
    if (!word.startsWith('w:')) continue;
    let bucket = store.words.get(word);
    if (!bucket) {
      bucket = new Set();
      store.words.set(word, bucket);
    }
    bucket.add(chunk.id);
  }
}

function dropConversation(store, conversationId) {
  for (const [id, chunk] of store.chunks) {
    if (chunk.conversationId !== conversationId) continue;
    store.chunks.delete(id);
    for (const word of Object.keys(chunk.vector)) store.words.get(word)?.delete(id);
  }
}

export function messageText(message) {
  if (!message) return '';
  const parts = [];
  const content = message.content;
  if (typeof content === 'string') {
    if (content.trim()) parts.push(content);
  } else if (Array.isArray(content)) {
    for (const part of content) {
      if (typeof part === 'string') {
        if (part.trim()) parts.push(part);
      } else if (part?.text) {
        parts.push(part.text);
      } else if (part?.content) {
        parts.push(part.content);
      }
    }
  }
  if (Array.isArray(message.toolCalls)) {
    for (const tc of message.toolCalls) {
      const name = tc?.tool || tc?.function?.name || '';
      const args = typeof tc?.args === 'string' ? tc.args : JSON.stringify(tc?.args || tc?.function?.arguments || '');
      parts.push(`[tool: ${name} ${args}]`);
    }
  }
  return parts.join('\n');
}

export function vectorize(text) {
  const words = String(text || '')
    .toLowerCase()
    .match(/[a-z0-9][a-z0-9'-]{1,}/g);
  const counts = new Map();
  const kept = [];
  for (const word of words || []) {
    if (STOP.has(word)) continue;
    kept.push(word);
    counts.set(`w:${word}`, (counts.get(`w:${word}`) || 0) + 1);
  }
  for (let index = 0; index < kept.length - 1; index += 1) {
    const pair = `b:${kept[index]}_${kept[index + 1]}`;
    counts.set(pair, (counts.get(pair) || 0) + 1);
  }
  let norm = 0;
  for (const value of counts.values()) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  const vector = {};
  for (const [key, value] of counts) vector[key] = value / norm;
  return vector;
}

function chunksFor(conversation) {
  const title = String(conversation.title || 'Untitled conversation').slice(0, 180);
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  const chunks = [];
  messages.forEach((message, messageIndex) => {
    const text = messageText(message).replace(/\s+/g, ' ').trim();
    if (!text) return;
    const body = text.slice(0, 20000);
    const step = 780;
    for (let start = 0; start < body.length; start += step) {
      const slice = body.slice(start, start + 900);
      const vector = vectorize(`${title}\n${slice}`);
      if (!Object.keys(vector).length) continue;
      chunks.push({
        id: `${conversation.id}:${messageIndex}:${start}`,
        conversationId: conversation.id,
        title,
        role: message.role || '',
        messageIndex,
        updatedAt: conversation.updatedAt || conversation.createdAt || 0,
        text: slice,
        vector,
      });
      if (start + 900 >= body.length) break;
    }
  });
  if (!chunks.length && title && title !== 'Untitled conversation') {
    chunks.push({
      id: `${conversation.id}:title:0`,
      conversationId: conversation.id,
      title,
      role: 'title',
      messageIndex: -1,
      updatedAt: conversation.updatedAt || conversation.createdAt || 0,
      text: title,
      vector: vectorize(title),
    });
  }
  return chunks;
}

export function indexConversation(store, conversation, contentHash = '') {
  if (!conversation?.id) return 0;
  const chunks = chunksFor(conversation);
  const replace = store.db.prepare('DELETE FROM chunks WHERE conversation_id = ?');
  const insert = store.db.prepare(
    `INSERT INTO chunks (id, conversation_id, title, role, message_index, updated_at, text, vector)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const meta = store.db.prepare(
    `INSERT INTO conversations (id, directory, updated_at, content_hash, message_count)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       directory = excluded.directory,
       updated_at = excluded.updated_at,
       content_hash = excluded.content_hash,
       message_count = excluded.message_count`,
  );
  store.db.exec('BEGIN');
  try {
    dropConversation(store, conversation.id);
    replace.run(conversation.id);
    if (!chunks.length) {
      store.db.prepare('DELETE FROM conversations WHERE id = ?').run(conversation.id);
    } else {
      for (const chunk of chunks) {
        insert.run(
          chunk.id,
          chunk.conversationId,
          chunk.title,
          chunk.role,
          chunk.messageIndex,
          chunk.updatedAt,
          chunk.text,
          JSON.stringify(chunk.vector),
        );
        addChunk(store, chunk);
      }
      meta.run(
        conversation.id,
        conversation.directory || store.directory || '',
        conversation.updatedAt || conversation.createdAt || 0,
        contentHash,
        Array.isArray(conversation.messages) ? conversation.messages.length : 0,
      );
    }
    store.db.exec('COMMIT');
  } catch (error) {
    store.db.exec('ROLLBACK');
    throw error;
  }
  return chunks.length;
}

export function removeConversation(store, conversationId) {
  store.db.exec('BEGIN');
  try {
    dropConversation(store, conversationId);
    store.db.prepare('DELETE FROM chunks WHERE conversation_id = ?').run(conversationId);
    store.db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
    store.db.exec('COMMIT');
  } catch (error) {
    store.db.exec('ROLLBACK');
    throw error;
  }
}

function snippet(text, query) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const needle = String(query || '').trim().toLowerCase();
  const at = needle ? clean.toLowerCase().indexOf(needle.split(/\s+/)[0]) : -1;
  if (at < 0 || clean.length <= 240) return clean.slice(0, 240);
  const start = Math.max(0, at - 60);
  const end = Math.min(clean.length, at + 180);
  return `${start ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export function searchConversationVectors(store, query = '', { limit = 8, conversationId = null } = {}) {
  const max = Math.max(1, Math.min(20, Number(limit) || 8));
  const scoped = [...store.chunks.values()].filter(
    (chunk) => !conversationId || chunk.conversationId === conversationId,
  );
  if (!String(query || '').trim()) {
    const latest = new Map();
    for (const chunk of scoped) {
      const current = latest.get(chunk.conversationId);
      if (!current || chunk.updatedAt > current.updatedAt) latest.set(chunk.conversationId, chunk);
    }
    return [...latest.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, max)
      .map((chunk) => toMatch(chunk, query, 1));
  }

  const queryVector = vectorize(query);
  const candidates = new Set();
  for (const word of Object.keys(queryVector)) {
    if (!word.startsWith('w:')) continue;
    for (const id of store.words.get(word) || []) candidates.add(id);
  }
  const phrase = String(query).toLowerCase();
  const ranked = [];
  for (const id of candidates) {
    const chunk = store.chunks.get(id);
    if (!chunk || (conversationId && chunk.conversationId !== conversationId)) continue;
    let score = 0;
    for (const [key, weight] of Object.entries(queryVector)) {
      if (chunk.vector[key]) score += weight * chunk.vector[key];
    }
    if (phrase.length > 3 && chunk.text.toLowerCase().includes(phrase)) score += 0.2;
    if (score > 0.05) ranked.push({ chunk, score });
  }
  ranked.sort(
    (a, b) => b.score - a.score || (b.chunk.updatedAt || 0) - (a.chunk.updatedAt || 0),
  );
  const chosen = [];
  const seen = new Set();
  for (const item of ranked) {
    const key = `${item.chunk.conversationId}:${item.chunk.messageIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(toMatch(item.chunk, query, item.score));
    if (chosen.length >= max) break;
  }
  return chosen;
}

function toMatch(chunk, query, score) {
  return {
    conversationId: chunk.conversationId,
    title: chunk.title,
    messageIndex: chunk.messageIndex,
    updatedAt: chunk.updatedAt,
    role: chunk.role,
    content: chunk.text.slice(0, 500),
    snippet: snippet(chunk.text, query),
    matchScore: score,
  };
}

export function syncConversationDirectory(store, directory = store.directory) {
  const normalizedDir = path.resolve(directory);
  let rows;
  try {
    rows = store.db.prepare('SELECT id, directory, content_hash FROM conversations').all();
  } catch {
    rows = store.db.prepare('SELECT id, content_hash FROM conversations').all();
  }
  const known = new Map();
  const dirOwned = new Set();
  for (const row of rows) {
    const isThisDir = !row.directory || path.resolve(row.directory) === normalizedDir;
    if (isThisDir) dirOwned.add(row.id);
    known.set(row.id, row.content_hash);
  }
  const present = new Set();
  let indexed = 0;
  let files;
  try {
    files = fs.readdirSync(directory).filter((name) => name.endsWith('.json'));
  } catch {
    return { files: 0, indexed: 0, removed: 0 };
  }
  for (const name of files) {
    const id = name.slice(0, -5);
    present.add(id);
    const filename = path.join(directory, name);
    let raw;
    try {
      raw = fs.readFileSync(filename);
    } catch {
      continue;
    }
    const stamp = crypto.createHash('sha256').update(raw).digest('hex');
    if (known.get(id) === stamp) continue;
    try {
      const conversation = JSON.parse(raw.toString('utf8'));
      if (!conversation.id) conversation.id = id;
      if (!conversation.directory) conversation.directory = normalizedDir;
      indexConversation(store, conversation, stamp);
      indexed += 1;
    } catch (error) {
      console.warn('[conversation-vectors] skipped', name, error.message);
    }
  }
  let removed = 0;
  for (const id of dirOwned) {
    if (present.has(id)) continue;
    removeConversation(store, id);
    removed += 1;
  }
  return { files: files.length, indexed, removed };
}

export function installConversationVectors(conversations) {
  if (conversations?.__vectorStoreInstalled) {
    return conversations.getVectorStore?.() || openConversationVectorStore();
  }
  const store = conversations?.getVectorStore ? conversations.getVectorStore() : openConversationVectorStore();
  if (conversations) {
    conversations.__vectorStoreInstalled = true;
    if (!conversations.getVectorStore) {
      conversations.getVectorStore = () => store;
      conversations.search = (query, options) => {
        try {
          return searchConversationVectors(store, query, options);
        } catch (error) {
          console.warn('[conversation-vectors] search failed:', error.message);
          return [];
        }
      };
    }
  }
  try {
    const stats = syncConversationDirectory(store);
    console.log(
      `[conversation-vectors] ${stats.files} conversations on disk, ${stats.indexed} written to the vector index`,
    );
  } catch (error) {
    console.warn('[conversation-vectors] sync failed:', error.message);
  }
  return store;
}
