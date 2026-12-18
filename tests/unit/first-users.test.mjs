import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSleekIdentity } from '../../server/security/sleek-identity.js';
import { firstUserGuards, providerBudget } from '../../server/security/first-user-guards.js';
import { createSessionAuth } from '../../server/security/session-auth.js';

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'supergence-first-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('rejected or unavailable remote authentication cannot provision a local user', async (t) => {
  const dir = temporary(t);
  const old = process.env.SIS_DATA_DIR;
  process.env.SIS_DATA_DIR = dir;
  t.after(() => {
    if (old) process.env.SIS_DATA_DIR = old;
    else delete process.env.SIS_DATA_DIR;
  });
  const { sleekAuth } = await import('../../server/security/sleek-auth.js?first-users');
  const remote = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 401 }));
  await assert.rejects(
    sleekAuth.authenticate('alice@example.org', 'wrong-password'),
    /Authentication failed/,
  );
  remote.mock.mockImplementation(async () => {
    throw new Error('Offline');
  });
  await assert.rejects(
    sleekAuth.authenticate('alice@example.org', 'wrong-password'),
    /unavailable/,
  );
  assert.equal(sleekAuth.users.size, 0);
  const user = await sleekAuth.authenticate('slk-example', 'correct-password');
  assert.equal(user.accountOrigin, 'local');
  await assert.rejects(
    sleekAuth.authenticate('slk-example', 'wrong-password'),
    /Authentication failed/,
  );
});

test('linking a workspace revokes offline sessions and rejects other identities across restarts', (t) => {
  const directory = temporary(t);
  const options = {
    persist: true,
    ownerFile: path.join(directory, 'owner'),
    sessionFile: path.join(directory, 'sessions'),
  };
  const identity = createSleekIdentity(options);
  const offline = { sleekId: 'local-offline', accountOrigin: 'local', localOffline: true };
  const request = (key) => ({ headers: { cookie: 'sis_sleek_identity=' + key } });
  const localRequest = request(identity.createSession(offline).key);
  const signal = identity.getSignal(localRequest);
  const alice = { id: 'alice', sleekId: 'alice', supergenceActivated: true };
  const a = request(identity.createSession(alice).key);
  assert.equal(signal.aborted, true);
  assert.equal(identity.getSession(localRequest), null);
  assert.equal(identity.getSession(a).id, 'alice');
  assert.throws(() => identity.createSession({ ...alice, id: 'bob' }), /another account/);
  assert.throws(
    () => identity.createSession({ sleekId: 'alice', accountOrigin: 'local' }),
    /another account/,
  );
  identity.logout(a);
  assert.equal(identity.getSession(a), null);
  const restored = createSleekIdentity(options);
  assert.equal(restored.getSession(a), null);
  assert.throws(() => restored.createSession(offline), /another account/);
  assert.equal(restored.createSession(alice).user.id, 'alice');
});

test('session pairing cookies cannot cross instance ports', () => {
  const auth = createSessionAuth('f'.repeat(64));
  const headers = { host: '127.0.0.1:3009', cookie: 'sis_session_3010=' + auth.secret };
  assert.equal(auth.authorized({ headers }), false);
});

test('turn guards reject malformed requests before streaming and keep retries in one thread', () => {
  const middleware = firstUserGuards();
  function run(body, route = '/api/sis/unified-turn-stream') {
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json() {
        return this.code;
      },
      setHeader() {},
    };
    return middleware({ method: 'POST', path: route, body }, res, () => body.conversationId);
  }
  for (const body of [
    {},
    { query: '  ' },
    { message: 42 },
    { message: 'a'.repeat(200001) },
    { query: 'ok', requestId: [] },
  ]) {
    assert.equal(run(body), 400);
  }
  const turn = { query: 'hello', requestId: 'sample-id' };
  assert.equal(run({ ...turn }), run({ ...turn }, '/api/sis/unified-turn'));
  for (let i = 0; i < 28; i++) run({ ...turn });
  assert.equal(run({ ...turn }), 429);
});

test('actual gateway attempts share minute and daily budgets', async (t) => {
  let now = 0;
  const dispatch = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const send = providerBudget(1, 2, () => now);
  assert.equal((await send('mock')).status, 200);
  assert.equal((await send('mock')).status, 429);
  now += 60000;
  assert.equal((await send('mock')).status, 200);
  now += 60000;
  assert.equal((await send('mock')).status, 429);
  assert.equal(dispatch.mock.callCount(), 2);
});

test('desktop release includes compiled UI and excludes local workspace state', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url)));
  const patterns = pkg.build.files.filter((value) => !value.startsWith('!'));
  for (const name of ['dist/index.html', 'server/index.js', 'client/scripts/task-scheduler.js']) {
    assert.ok(
      patterns.some((pattern) => path.matchesGlob(name, pattern)),
      name,
    );
  }
  for (const name of [
    'data/conversations/private.json',
    'workspace/report.txt',
    '.freebuff/sleek-sessions.json',
    'client/index.html',
    'scratch/draft.json',
  ]) {
    assert.ok(!patterns.some((pattern) => path.matchesGlob(name, pattern)), name);
  }
});

test('a legacy multi-account workspace stays locked without crashing startup', (t) => {
  const dir = temporary(t);
  const sessionFile = path.join(dir, 'legacy');
  const legacy = createSleekIdentity({ persist: true, sessionFile });
  const user = { sleekId: 'alice', id: 'alice', supergenceActivated: true };
  const { key } = legacy.createSession(user);
  legacy.createSession({ ...user, sleekId: 'bob', id: 'bob' });
  for (let i = 0; i < 2; i++) {
    const upgraded = createSleekIdentity({
      persist: true,
      sessionFile,
      ownerFile: path.join(dir, 'owner'),
    });
    assert.equal(upgraded.getSession({ headers: { cookie: 'sis_sleek_identity=' + key } }), null);
    assert.throws(() => upgraded.createSession(user), /Multiple accounts/);
  }
});
