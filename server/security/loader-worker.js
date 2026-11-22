/**
 * Supergence — ESM Module Loader Worker
 * Runs inside Node's loader thread. Intercepts file reads to decrypt AES-256-GCM protected
 * server modules directly in RAM before passing them to the V8 compiler.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isEncryptedPayload, decryptModule } from './code-vault.js';

export async function load(url, context, nextLoad) {
  if (url.startsWith('file://')) {
    const filePath = fileURLToPath(url);

    // Fast-path: Never intercept third-party node_modules
    if (filePath.includes('node_modules')) {
      return nextLoad(url, context);
    }

    // Only process JavaScript and JSON application files
    if (
      filePath.endsWith('.js') ||
      filePath.endsWith('.mjs') ||
      filePath.endsWith('.cjs') ||
      filePath.endsWith('.sisc')
    ) {
      try {
        if (fs.existsSync(filePath)) {
          const rawContent = fs.readFileSync(filePath, 'utf8');
          if (isEncryptedPayload(rawContent)) {
            const decryptedSource = decryptModule(rawContent);
            return {
              format: 'module',
              shortCircuit: true,
              source: decryptedSource,
            };
          }
        }
      } catch (err) {
        // If decryption fails due to tampering, throw security exception
        if (err.message && err.message.includes('Integrity Check Failed')) {
          throw err;
        }
      }
    }
  }

  return nextLoad(url, context);
}
