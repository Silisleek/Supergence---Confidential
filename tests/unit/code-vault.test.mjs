import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveVaultKey,
  encryptModule,
  decryptModule,
  isEncryptedPayload,
} from '../../server/security/code-vault.js';

test('code-vault: derives 256-bit AES key from multi-component seed', () => {
  const key = deriveVaultKey();
  assert.equal(Buffer.isBuffer(key), true);
  assert.equal(key.length, 32);
});

test('code-vault: encrypts source code into valid AES-256-GCM authenticated payload', () => {
  const sampleCode = 'export const API_KEY = "SUPER_SECRET_12345";\nexport function run() { return 42; }';
  const encrypted = encryptModule(sampleCode);

  assert.equal(typeof encrypted, 'string');
  assert.equal(isEncryptedPayload(encrypted), true);

  const parsed = JSON.parse(encrypted);
  assert.equal(parsed.__supergence_enc__, true);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.algo, 'aes-256-gcm');
  assert.equal(typeof parsed.iv, 'string');
  assert.equal(typeof parsed.tag, 'string');
  assert.equal(typeof parsed.data, 'string');
});

test('code-vault: accurately decrypts authenticated payload in memory', () => {
  const original = 'const secretLogic = () => { return "sovereign"; };\nexport default secretLogic;';
  const encrypted = encryptModule(original);
  const decrypted = decryptModule(encrypted);

  assert.equal(decrypted, original);
});

test('code-vault: anti-tamper verification rejects corrupted payload', () => {
  const original = 'console.log("untampered");';
  const encrypted = encryptModule(original);
  const parsed = JSON.parse(encrypted);

  // Corrupt one hex character in ciphertext
  const corruptedData = parsed.data.substring(0, parsed.data.length - 2) + (parsed.data.endsWith('0') ? '1' : '0');
  parsed.data = corruptedData;

  assert.throws(
    () => decryptModule(JSON.stringify(parsed)),
    /Integrity Check Failed/
  );
});

test('code-vault: anti-tamper verification rejects altered auth tag', () => {
  const original = 'console.log("check tag");';
  const encrypted = encryptModule(original);
  const parsed = JSON.parse(encrypted);

  parsed.tag = '00000000000000000000000000000000';

  assert.throws(
    () => decryptModule(JSON.stringify(parsed)),
    /Integrity Check Failed/
  );
});
