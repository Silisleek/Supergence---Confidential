/**
 * Supergence — Sovereign In-Memory Decryption Hook Registration
 * Automatically activates V8 in-memory decryption for both ESM (module.register)
 * and CommonJS (Module._extensions) runtimes.
 */

import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { isEncryptedPayload, decryptModule } from './code-vault.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Register ESM Module Customization Hook
try {
  const workerPath = path.join(__dirname, 'loader-worker.js');
  register(pathToFileURL(workerPath).href, import.meta.url);
} catch (err) {
  // If register is already active or unsupported, continue gracefully
  if (!err.message?.includes('already registered')) {
    console.debug?.('[Vault] ESM Hook registration notice:', err.message);
  }
}

// 2. Intercept CommonJS require if running in hybrid/Electron CJS contexts
try {
  import('node:module').then(({ default: Module }) => {
    if (Module?._extensions) {
      const origJs = Module._extensions['.js'];
      Module._extensions['.js'] = function (module, filename) {
        try {
          const content = fs.readFileSync(filename, 'utf8');
          if (isEncryptedPayload(content)) {
            const decrypted = decryptModule(content);
            return module._compile(decrypted, filename);
          }
        } catch (_) {}
        return origJs.call(this, module, filename);
      };

      // Also register custom .sisc extension
      Module._extensions['.sisc'] = function (module, filename) {
        const content = fs.readFileSync(filename, 'utf8');
        const decrypted = decryptModule(content);
        return module._compile(decrypted, filename);
      };
    }
  });
} catch (_) {}

export default true;
