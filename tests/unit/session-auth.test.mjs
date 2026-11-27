import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { createSessionAuth } from '../../server/security/session-auth.js';
import { localBoundary, isLocalRequest } from '../../server/security/local-boundary.js';

test('HTTP and WebSocket require the same private session', async (t) => {
  const secret = 'a'.repeat(64);
  const session = createSessionAuth(secret, { autoPairLocal: false });
  const app = express();
  app.use(localBoundary, session.middleware);
  app.get('/api/private', (_req, res) => res.json({ ok: true }));
  app.get('/workspace/private.txt', (_req, res) => res.send('private'));
  const server = http.createServer(app);
  const ws = new WebSocketServer({
    server,
    verifyClient: ({ req }) => isLocalRequest(req) && session.authorized(req),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const client of ws.clients) client.terminate();
    await new Promise((resolve) => ws.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const unpairedPage = await fetch(url, { headers: { accept: 'text/html' }, redirect: 'manual' });
  assert.equal(unpairedPage.status, 401);
  assert.equal(unpairedPage.headers.get('set-cookie'), null);
  assert.equal(
    (
      await fetch(`${url}/workspace/private.txt`, {
        headers: { referer: `${url}/workspace/preview.html` },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${url}/api/private`, {
        headers: { origin: 'null', referer: `${url}/workspace/preview.html` },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(`${url}/api/private`)).status, 401);
  for (const forged of ['b'.repeat(64), 'x'.repeat(32), 'x'.repeat(128)]) {
    assert.equal(
      (
        await fetch(`${url}/api/private`, {
          headers: { authorization: `Bearer ${forged}` },
        })
      ).status,
      401,
    );
  }
  assert.equal(
    (await fetch(`${url}/__session?token=${'b'.repeat(64)}`, { redirect: 'manual' })).status,
    401,
  );
  const pairing = await fetch(`${url}/__session?token=${secret}`, { redirect: 'manual' });
  assert.equal(pairing.status, 303);
  assert.equal(pairing.headers.get('location'), '/');
  const cookie = pairing.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.equal((await fetch(`${url}/api/private`, { headers: { cookie } })).status, 200);
  assert.equal(
    (await fetch(`${url}/api/private`, { headers: { authorization: `Bearer ${secret}` } })).status,
    200,
  );
  assert.equal(
    (await fetch(`${url}/api/private`, { headers: { cookie, origin: 'https://attacker.example' } }))
      .status,
    403,
  );
  const rejected = new WebSocket(url.replace('http:', 'ws:'));
  await new Promise((resolve, reject) => {
    rejected.on('open', () => reject(new Error('Unauthenticated WebSocket was accepted.')));
    rejected.on('unexpected-response', (_request, response) =>
      response.statusCode === 401
        ? resolve()
        : reject(new Error(`Unexpected status ${response.statusCode}`)),
    );
    rejected.on('error', reject);
  });
  const accepted = new WebSocket(url.replace('http:', 'ws:'), { headers: { cookie } });
  await new Promise((resolve, reject) => {
    accepted.once('open', resolve);
    accepted.once('error', reject);
  });
  accepted.close();
  assert.throws(() => createSessionAuth('weak'), /64 hexadecimal/);
});

test('loopback addresses and arbitrary bearer tokens never establish a private session', () => {
  const session = createSessionAuth('a'.repeat(64));
  for (const remoteAddress of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    for (const authorization of ['', `Bearer ${'b'.repeat(64)}`, `Bearer ${'x'.repeat(32)}`]) {
      assert.equal(
        session.authorized({ socket: { remoteAddress }, headers: { authorization } }),
        false,
      );
    }
  }
});

test('local clients requesting root page automatically establish session without redirecting to /launch', async (t) => {
  const secret = 'b'.repeat(64);
  const session = createSessionAuth(secret);
  const app = express();
  app.use(localBoundary, session.middleware);
  app.get('/', (_req, res) => res.send('workspace-loaded'));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(url, { headers: { accept: 'text/html' }, redirect: 'manual' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'workspace-loaded');
  const cookie = response.headers.get('set-cookie');
  assert.ok(cookie && cookie.includes(secret));
});
