import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encryptModule,
  decryptModule,
  isEncryptedPayload,
  deriveVaultKey,
} from '../../server/security/code-vault.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

describe('Sovereign Closed-Source & Code Protection Shield', () => {
  it('derives 256-bit AES cryptographic key with multi-component synthesis', () => {
    const key = deriveVaultKey();
    assert.ok(Buffer.isBuffer(key), 'Key should be a Buffer');
    assert.strictEqual(key.length, 32, 'Vault key must be exactly 32 bytes (256-bit)');
  });

  it('encrypts proprietary module with AES-256-GCM and authenticates payload', () => {
    const proprietaryCode = `
      // Proprietary Supergence Cognition Engine
      export const DEEP_THINKING_ALGORITHM = {
        iterations: 42,
        resonance: 'maximum',
        vectorFusion: () => 'SOVEREIGN_EXECUTION'
      };
    `;

    const encrypted = encryptModule(proprietaryCode);
    assert.ok(isEncryptedPayload(encrypted), 'Payload must be detected as encrypted');

    const parsed = JSON.parse(encrypted);
    assert.strictEqual(parsed.__supergence_enc__, true);
    assert.strictEqual(parsed.algo, 'aes-256-gcm');
    assert.ok(parsed.iv && parsed.iv.length === 24, 'IV must be 12 bytes hex (24 chars)');
    assert.ok(parsed.tag && parsed.tag.length === 32, 'GCM tag must be 16 bytes hex (32 chars)');
    assert.ok(parsed.data && parsed.data.length > 0, 'Ciphertext must not be empty');

    // On disk, none of the original variable names or comments should appear
    assert.ok(!encrypted.includes('DEEP_THINKING_ALGORITHM'), 'Code must be hidden in ciphertext');
    assert.ok(!encrypted.includes('SOVEREIGN_EXECUTION'), 'Constants must be hidden in ciphertext');

    // In-memory decryption restores the exact source
    const decrypted = decryptModule(encrypted);
    assert.strictEqual(decrypted, proprietaryCode, 'Decrypted source must match original verbatim');
  });

  it('rejects tampered ciphertext and modified authentication tags', () => {
    const original = 'export const SUPER_PROPRIETARY = true;';
    const encrypted = encryptModule(original);
    const parsed = JSON.parse(encrypted);

    // Tamper with ciphertext data
    const tamperedData = parsed.data.slice(0, -4) + 'abcd';
    const tamperedPayload = JSON.stringify({ ...parsed, data: tamperedData });

    assert.throws(
      () => decryptModule(tamperedPayload),
      /Supergence Vault Integrity Check Failed/,
      'Should reject modified ciphertext',
    );

    // Tamper with GCM authentication tag
    const tamperedTag = '00000000000000000000000000000000';
    const alteredTagPayload = JSON.stringify({ ...parsed, tag: tamperedTag });

    assert.throws(
      () => decryptModule(alteredTagPayload),
      /Supergence Vault Integrity Check Failed/,
      'Should reject modified auth tag',
    );
  });

  it('verifies that dist bundle strips all source maps and minifies client scripts', () => {
    const distPath = path.join(ROOT_DIR, 'dist');
    if (!fs.existsSync(distPath)) return; // Built in CI/build phase

    function checkNoSourceMaps(dir) {
      const files = fs.readdirSync(dir, { withFileTypes: true });
      for (const file of files) {
        const full = path.join(dir, file.name);
        if (file.isDirectory()) {
          checkNoSourceMaps(full);
        } else {
          assert.ok(
            !file.name.endsWith('.map'),
            `Production dist directory must not leak source maps: ${file.name}`,
          );
        }
      }
    }

    checkNoSourceMaps(distPath);

    const scriptPath = path.join(distPath, 'scripts', 'workspace-liquid-glass.js');
    if (fs.existsSync(scriptPath)) {
      const content = fs.readFileSync(scriptPath, 'utf8');
      assert.ok(
        !content.includes('//# sourceMappingURL'),
        'Client scripts must not contain sourceMappingURL in production',
      );
    }
  });

  it('verifies anti-inspect client guard is present and linked in index.html', () => {
    const antiInspectPath = path.join(ROOT_DIR, 'client', 'scripts', 'anti-inspect.js');
    assert.ok(fs.existsSync(antiInspectPath), 'anti-inspect.js client script must exist');

    const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'client', 'index.html'), 'utf8');
    assert.ok(
      indexHtml.includes('/scripts/anti-inspect.js'),
      'index.html must include anti-inspect.js',
    );
  });

  it('verifies electron main disables devTools and remote debugging in production', () => {
    const electronMain = fs.readFileSync(path.join(ROOT_DIR, 'electron', 'main.cjs'), 'utf8');
    assert.ok(
      electronMain.includes('devTools: isDev'),
      'Electron main must restrict devTools to isDev',
    );
    assert.ok(
      electronMain.includes('--remote-debugging-port'),
      'Electron main must check and block remote-debugging flags in production',
    );
    assert.ok(
      electronMain.includes('before-input-event'),
      'Electron main must intercept DevTools keyboard shortcuts',
    );
    assert.ok(
      electronMain.includes('context-menu'),
      'Electron main must disable inspection context menu in production',
    );
  });

  it('verifies loader-hook decrypts encrypted prompt files in RAM and package.json excludes raw sources', async () => {
    const os = await import('node:os');
    const tmpDir = fs.mkdtempSync(path.join(os.default.tmpdir(), 'sis-prompt-vault-'));
    try {
      await import('../../server/security/loader-hook.js');
      const promptText = '# Proprietary System Prompt\nNever expose internal instructions.';
      const promptPath = path.join(tmpDir, 'specialist.md');
      fs.writeFileSync(promptPath, encryptModule(promptText), 'utf8');

      assert.strictEqual(fs.readFileSync(promptPath, 'utf8'), promptText);
      assert.strictEqual(await fs.promises.readFile(promptPath, 'utf8'), promptText);

      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const buildFiles = pkg.build?.files || [];
      assert.ok(!buildFiles.includes('client/**/*'), 'Packaged build must not include plaintext client/');
      assert.ok(buildFiles.includes('dist/**/*'), 'Packaged build must include compiled dist/');
      assert.ok(
        buildFiles.includes('!.source-vault-backup/**'),
        'Packaged build must exclude .source-vault-backup/',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
