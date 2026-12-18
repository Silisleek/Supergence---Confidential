import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

import { SleekAuthManager } from '../../server/security/sleek-auth.js';
import { isLocalRequest as isSessionLocalRequest } from '../../server/security/session-auth.js';
import { resolveWithinRoot } from '../../server/utils/path-confinement.js';
import { assertSafeExternalUrl } from '../../server/security/ssrf-guard.js';
import openclawController from '../../server/services/openclawController.js';
import workspace from '../../server/workspace/manager.js';
import { localAccessTools } from '../../server/tools/local-access-tools.js';

test('sleek-auth: prevents role escalation on login and auto-provisioning', async () => {
  const manager = new SleekAuthManager();
  const uniqueId = `slk-test-user-${Date.now()}`;
  const provisioned = await manager.authenticate(uniqueId, 'strong-pass-123', 'architect');
  assert.equal(provisioned.role, 'creator');

  const reLogin = await manager.authenticate(uniqueId, 'strong-pass-123', 'architect');
  assert.equal(reLogin.role, 'creator');

  manager.users.delete(uniqueId.toLowerCase());
  manager._saveUsers();
});

test('session-auth: isLocalRequest requires both loopback IP and loopback host', () => {
  assert.equal(
    isSessionLocalRequest({
      socket: { remoteAddress: '203.0.113.10' },
      headers: { host: 'localhost:3001' },
    }),
    false,
  );
  assert.equal(
    isSessionLocalRequest({
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: 'evil.example:3001' },
    }),
    false,
  );
  assert.equal(
    isSessionLocalRequest({
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:3001' },
    }),
    true,
  );
});

test('path-confinement: rejects null bytes and root escapes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-confine-'));
  try {
    assert.throws(() => resolveWithinRoot(tmp, 'file.txt\0.js'), /Null byte/i);
    assert.throws(() => resolveWithinRoot(tmp, '../outside.txt'), /escapes root/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('workspace: cannot read confidential server source or .env via projectRoot fallback', () => {
  assert.equal(workspace.readFile('server/index.js'), null);
  assert.equal(workspace.readFile('.env'), null);
  assert.equal(workspace.readFile(path.resolve('server/index.js')), null);
});

test('openclaw: confines file operations to workspace and blocks process filter injection', async () => {
  await assert.rejects(() => openclawController.readFile('server/index.js'), /not found|escapes/i);
  await assert.rejects(() => openclawController.readFile('../server/index.js'), /escapes root/i);
  const procRes = await openclawController.listProcesses('node; Start-Process calc');
  assert.equal(procRes.success, false);
  assert.match(procRes.error, /Invalid process filter/i);
});

test('local-access-tools: blocks confidential Supergence source and credential files', async () => {
  await assert.rejects(
    () => localAccessTools.read_local_file.execute({ path: path.resolve('server/index.js') }),
    /Access Denied/i,
  );
  await assert.rejects(
    () => localAccessTools.read_local_file.execute({ path: path.resolve('.env') }),
    /Access Denied/i,
  );
  await assert.rejects(
    () =>
      localAccessTools.write_local_file.execute({
        path: path.resolve('server/index.js'),
        content: '// tampered',
      }),
    /Access Denied/i,
  );
});

test('ssrf-guard: blocks wildcard loopback DNS services and metadata IPs', () => {
  assert.throws(() => assertSafeExternalUrl('http://127.0.0.1.nip.io/secret'), /Blocked internal/i);
  assert.throws(
    () => assertSafeExternalUrl('http://localtest.me:3001/api/state'),
    /Blocked internal/i,
  );
  assert.throws(
    () => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'),
    /Blocked private/i,
  );
});
