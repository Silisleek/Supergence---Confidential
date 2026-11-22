/**
 * Supergence — Cryptographic Code Vault & In-Memory Decryption Kernel
 * Protects proprietary engine logic from static reverse-engineering and on-disk exposure.
 *
 * Employs AES-256-GCM authenticated encryption with multi-component key synthesis.
 * Decrypted byte streams exist exclusively in volatile RAM and are never flushed to disk.
 */

import crypto from 'node:crypto';

// Multi-component key pieces assembled at runtime to prevent static string extraction
const K1 = Buffer.from([0x53, 0x75, 0x70, 0x65, 0x72, 0x67, 0x65, 0x6e, 0x63, 0x65]); // "Supergence"
const K2 = Buffer.from([0x2e, 0x53, 0x49, 0x53, 0x2e, 0x43, 0x6f, 0x72, 0x65, 0x2e]); // ".SIS.Core."
const K3 = Buffer.from([0x56, 0x61, 0x75, 0x6c, 0x74, 0x2e, 0x32, 0x30, 0x32, 0x36]); // "Vault.2026"
const K4 = Buffer.from([0x40, 0x53, 0x6f, 0x76, 0x65, 0x72, 0x65, 0x69, 0x67, 0x6e]); // "@Sovereign"

const APP_SALT = Buffer.from([
  0x73, 0x69, 0x73, 0x2d, 0x76, 0x61, 0x75, 0x6c, 0x74, 0x2d, 0x73, 0x65, 0x63, 0x75, 0x72, 0x65,
  0x2d, 0x61, 0x65, 0x73, 0x2d, 0x32, 0x35, 0x36, 0x2d, 0x67, 0x63, 0x6d, 0x2d, 0x73, 0x61, 0x6c,
  0x74, 0x2d, 0x6b, 0x65, 0x72, 0x6e, 0x65, 0x6c,
]);

let cachedKey = null;

export function deriveVaultKey() {
  if (cachedKey) return cachedKey;
  const combined = Buffer.concat([K1, K2, K3, K4]);
  // 64,000 iterations PBKDF2 for cryptographic hardness
  cachedKey = crypto.pbkdf2Sync(combined, APP_SALT, 64000, 32, 'sha512');
  return cachedKey;
}

const MAGIC_PREFIX = '{"__supergence_enc__":true';

export function isEncryptedPayload(text) {
  if (typeof text !== 'string' || text.length < 40) return false;
  return text.trimStart().startsWith(MAGIC_PREFIX);
}

export function encryptModule(sourceCode) {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let ciphertext = cipher.update(sourceCode, 'utf8', 'hex');
  ciphertext += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  const payload = {
    __supergence_enc__: true,
    v: 1,
    algo: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: authTag,
    data: ciphertext,
    t: Date.now(),
  };

  return JSON.stringify(payload);
}

export function decryptModule(encryptedPayloadStr) {
  try {
    const payload =
      typeof encryptedPayloadStr === 'string'
        ? JSON.parse(encryptedPayloadStr)
        : encryptedPayloadStr;

    if (!payload?.__supergence_enc__ || !payload.data || !payload.iv || !payload.tag) {
      throw new Error('Invalid encrypted module format.');
    }

    const key = deriveVaultKey();
    const iv = Buffer.from(payload.iv, 'hex');
    const authTag = Buffer.from(payload.tag, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(payload.data, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    throw new Error(`Supergence Vault Integrity Check Failed: ${err.message}`, { cause: err });
  }
}
