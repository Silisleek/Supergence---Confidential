#!/usr/bin/env node

/**
 * Supergence — Sovereign Code Vault & Protection Engine
 * Encrypts and shields proprietary server modules using AES-256-GCM.
 * Enables in-memory decryption so that code downloaded on users' computers
 * is never exposed as readable source on disk.
 */

import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import esbuild from 'esbuild';
import {
  encryptModule,
  decryptModule,
  isEncryptedPayload,
} from '../server/security/code-vault.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_DIR = path.join(ROOT_DIR, 'server');
const ELECTRON_DIR = path.join(ROOT_DIR, 'electron');
const PROMPTS_DIR = path.join(SERVER_DIR, 'prompts');
const BACKUP_ROOT = path.join(ROOT_DIR, '.source-vault-backup');
const BACKUP_DIR = path.join(BACKUP_ROOT, 'server');
const ELECTRON_BACKUP_DIR = path.join(BACKUP_ROOT, 'electron');

// Files that must remain executable as bootstrap loaders (minified during --encrypt)
const EXCLUDED_BOOTSTRAP_FILES = new Set([
  path.join(SERVER_DIR, 'index.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'code-vault.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'loader-worker.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'loader-hook.js').toLowerCase(),
  path.join(SERVER_DIR, 'services', 'autostartManager.js').toLowerCase(),
  path.join(SERVER_DIR, 'services', 'installationManager.js').toLowerCase(),
]);

function getProtectableFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getProtectableFiles(fullPath));
    } else if (
      file.endsWith('.js') ||
      file.endsWith('.mjs') ||
      file.endsWith('.cjs') ||
      (file.endsWith('.md') && fullPath.toLowerCase().includes(`${path.sep}prompts${path.sep}`))
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function copyRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(srcPath, destPath);
    } else {
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          fs.copyFileSync(srcPath, destPath);
          break;
        } catch (err) {
          if (attempt === 5) throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80);
        }
      }
    }
  }
}

function writeFileSyncWithRetry(filePath, data, encoding = 'utf8', retries = 5) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      fs.writeFileSync(filePath, data, encoding);
      return;
    } catch (err) {
      if (attempt === retries - 1) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function getStatus() {
  const files = getProtectableFiles(SERVER_DIR);
  let encrypted = 0;
  let plaintext = 0;
  let bootstrap = 0;

  for (const file of files) {
    if (EXCLUDED_BOOTSTRAP_FILES.has(file.toLowerCase())) {
      bootstrap++;
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    if (isEncryptedPayload(content)) {
      encrypted++;
    } else {
      plaintext++;
    }
  }

  return { total: files.length, encrypted, plaintext, bootstrap, hasBackup: fs.existsSync(BACKUP_DIR) };
}

async function minifyFileInPlace(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const transformed = await esbuild.transform(raw, {
    loader: 'js',
    minify: true,
    legalComments: 'none',
    drop: ['debugger'],
    target: 'node22',
  });
  writeFileSyncWithRetry(filePath, transformed.code, 'utf8');
}

async function encryptCodebase() {
  console.log('\n🔒 Supergence Sovereign Code Vault — Encrypting Server Modules & Prompts\n');

  // 1. Ensure backup of clean sources (server + electron)
  const currentStatus = getStatus();
  if (currentStatus.encrypted === 0) {
    console.log('  Synchronizing clean local backup in .source-vault-backup...');
    copyRecursive(SERVER_DIR, BACKUP_DIR);
    if (fs.existsSync(ELECTRON_DIR)) {
      copyRecursive(ELECTRON_DIR, ELECTRON_BACKUP_DIR);
    }
    console.log('  ✔ Clean source backup secured.\n');
  } else if (!fs.existsSync(BACKUP_DIR)) {
    console.error('  ✖ Error: Server has encrypted files but no backup found in .source-vault-backup/server.');
    process.exit(1);
  } else {
    console.log('  ℹ Active backup found in .source-vault-backup.\n');
  }

  // 2. Sync core server logic from backup index.js to server/kernel.js for encryption
  const indexPath = path.join(SERVER_DIR, 'index.js');
  const kernelPath = path.join(SERVER_DIR, 'kernel.js');
  const backupIndexPath = path.join(BACKUP_DIR, 'index.js');

  if (fs.existsSync(backupIndexPath)) {
    const originalIndexContent = fs.readFileSync(backupIndexPath, 'utf8');
    const encryptedKernel = encryptModule(originalIndexContent);
    writeFileSyncWithRetry(kernelPath, encryptedKernel, 'utf8');
    console.log('  ✔ Encrypted core server kernel to server/kernel.js');
  } else if (!fs.existsSync(kernelPath) && fs.existsSync(indexPath)) {
    const originalIndexContent = fs.readFileSync(indexPath, 'utf8');
    if (!originalIndexContent.includes("await import('./kernel.js')")) {
      fs.writeFileSync(kernelPath, originalIndexContent, 'utf8');
      console.log('  ✔ Extracted core server logic to server/kernel.js for encryption');
    }
  }

  // Ensure minimal, hardened bootstrap stub for index.js
  const bootstrapCode = `process.env.SUPERGENCE_PROTECTED=process.env.SUPERGENCE_PROTECTED||'1';import'./security/loader-hook.js';await import('./kernel.js');`;
  writeFileSyncWithRetry(indexPath, bootstrapCode, 'utf8');

  // 3. Encrypt all JS/MJS/CJS modules + prompt .md templates except bootstrap loaders
  const force = process.argv.includes('--force');
  const sourceDir = fs.existsSync(BACKUP_DIR) ? BACKUP_DIR : SERVER_DIR;
  const allFiles = getProtectableFiles(sourceDir);
  let encryptedCount = 0;
  let alreadyEncryptedCount = 0;
  let minifiedBootstrapCount = 0;

  for (const srcFile of allFiles) {
    const rel = path.relative(sourceDir, srcFile);
    const targetFile = path.join(SERVER_DIR, rel);
    if (EXCLUDED_BOOTSTRAP_FILES.has(targetFile.toLowerCase())) {
      if (targetFile.toLowerCase() !== indexPath.toLowerCase() && fs.existsSync(srcFile)) {
        fs.mkdirSync(path.dirname(targetFile), { recursive: true });
        fs.copyFileSync(srcFile, targetFile);
        await minifyFileInPlace(targetFile);
        minifiedBootstrapCount++;
      }
      continue;
    }

    if (!force && fs.existsSync(targetFile)) {
      const srcStat = fs.statSync(srcFile);
      const targetStat = fs.statSync(targetFile);
      if (targetStat.mtimeMs >= srcStat.mtimeMs) {
        const existing = fs.readFileSync(targetFile, 'utf8');
        if (isEncryptedPayload(existing)) {
          alreadyEncryptedCount++;
          continue;
        }
      }
    }

    const content = fs.readFileSync(srcFile, 'utf8');
    const encrypted = encryptModule(content);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    writeFileSyncWithRetry(targetFile, encrypted, 'utf8');
    encryptedCount++;
  }

  // 4. Minify electron entrypoints when backup exists
  if (fs.existsSync(ELECTRON_BACKUP_DIR)) {
    for (const file of fs.readdirSync(ELECTRON_BACKUP_DIR)) {
      if (!file.endsWith('.cjs') && !file.endsWith('.js')) continue;
      const src = path.join(ELECTRON_BACKUP_DIR, file);
      const dest = path.join(ELECTRON_DIR, file);
      fs.copyFileSync(src, dest);
      await minifyFileInPlace(dest);
      minifiedBootstrapCount++;
    }
  }

  console.log(`  ✔ Successfully encrypted ${encryptedCount} server modules & prompts with AES-256-GCM.`);
  if (alreadyEncryptedCount > 0) {
    console.log(`  ℹ ${alreadyEncryptedCount} files were already encrypted.`);
  }
  console.log(`  ✔ Minified ${minifiedBootstrapCount} bootstrap & Electron entrypoint files.`);

  console.log('\n  Verification:');
  const status = getStatus();
  console.log(`    Total Protectable Files: ${status.total}`);
  console.log(`    Encrypted Modules/Prompts: ${status.encrypted}`);
  console.log(`    Minified Bootstrap Loaders: ${status.bootstrap}`);
  console.log(`    Plaintext Remaining:     ${status.plaintext}`);

  if (status.plaintext === 0) {
    console.log('\n  ✨ 100% of proprietary server modules and prompts are hidden and encrypted on disk!\n');
  } else {
    console.warn(`\n  ⚠️ Notice: ${status.plaintext} files remain plaintext.\n`);
  }
}

function restoreCodebase() {
  console.log('\n🔓 Supergence Sovereign Code Vault — Restoring Clean Sources\n');

  if (!fs.existsSync(BACKUP_DIR)) {
    console.error('  ✖ Error: No backup found in .source-vault-backup/server to restore from.');
    process.exit(1);
  }

  const kernelPath = path.join(SERVER_DIR, 'kernel.js');
  if (fs.existsSync(kernelPath)) {
    fs.unlinkSync(kernelPath);
  }

  copyRecursive(BACKUP_DIR, SERVER_DIR);
  if (fs.existsSync(ELECTRON_BACKUP_DIR)) {
    copyRecursive(ELECTRON_BACKUP_DIR, ELECTRON_DIR);
  }
  console.log('  ✔ All server & electron modules and prompts restored to original plaintext state.');

  const status = getStatus();
  console.log(`  Current State: ${status.plaintext} plaintext, ${status.encrypted} encrypted.\n`);
}

function verifyVault() {
  console.log('\n🛡️ Verifying Cryptographic Code Vault & Decryption Pipeline...\n');
  const testPhrase = 'export const VAULT_CHECK = "SUPERGENCE_SECURE_2026";';
  const enc = encryptModule(testPhrase);
  if (!isEncryptedPayload(enc)) throw new Error('Encryption test payload check failed');
  const dec = decryptModule(enc);
  if (dec !== testPhrase) throw new Error('Decryption mismatch');
  console.log('  ✔ AES-256-GCM Cryptographic Decryption: OPERATIONAL');

  const status = getStatus();
  console.log(`  ✔ Total Protectable Files: ${status.total}`);
  console.log(`  ✔ Encrypted Files:         ${status.encrypted}`);
  console.log(`  ✔ Bootstrap Loaders:       ${status.bootstrap}`);
  console.log(`  ✔ Plaintext Remaining:     ${status.plaintext}`);
  console.log(`  ✔ Backup Status:           ${status.hasBackup ? 'Secured' : 'None'}\n`);
}

async function verifyRuntime() {
  console.log('\n🚀 Verifying Encrypted Runtime Boot & Prompt Decryption...\n');
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-closed-verify-'));
  const reserve = http.createServer();
  await new Promise((resolve) => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));

  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      SIS_DATA_DIR: tempDataDir,
      SIS_WORKSPACE_DIR: path.join(tempDataDir, 'workspace'),
      SIS_SESSION_SECRET: randomBytes(32).toString('hex'),
      SUPERGENCE_PROTECTED: '1',
      ENABLE_AREM_SLEEP: 'false',
      ENABLE_BACKGROUND_LLM_LOOPS: 'false',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      logs += chunk;
    });
  }

  try {
    const deadline = Date.now() + 90_000;
    let healthy = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Protected server exited prematurely (${child.exitCode}):\n${logs.slice(-1500)}`);
      }
      const ok = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: AbortSignal.timeout(2000),
      }).then(
        (res) => res.ok,
        () => false,
      );
      if (ok) {
        healthy = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!healthy) {
      throw new Error(`Protected server did not become healthy in time:\n${logs.slice(-1500)}`);
    }
    console.log(`  ✔ Protected runtime booted & passed /api/health on port ${port}`);
  } finally {
    if (child.exitCode === null) {
      if (process.platform === 'win32') {
        spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      } else {
        child.kill('SIGTERM');
      }
    }
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true, maxRetries: 3 });
    } catch {}
  }
}

// CLI Execution Router
const arg = (process.argv[2] || '--status').toLowerCase();

switch (arg) {
  case '--encrypt':
  case '-e':
  case 'encrypt':
    await encryptCodebase();
    break;

  case '--restore':
  case '-r':
  case 'restore':
    restoreCodebase();
    break;

  case '--verify':
  case '-v':
  case 'verify':
    verifyVault();
    break;

  case '--verify-runtime':
    await verifyRuntime();
    break;

  case '--status':
  case '-s':
  case 'status':
  default: {
    const status = getStatus();
    console.log('\nSupergence Code Vault Status:');
    console.log(`  Total Modules & Prompts: ${status.total}`);
    console.log(`  Encrypted Files:         ${status.encrypted}`);
    console.log(`  Plaintext Files:         ${status.plaintext}`);
    console.log(`  Bootstrap Loaders:       ${status.bootstrap}`);
    console.log(`  Source Backup:           ${status.hasBackup ? 'Available (.source-vault-backup/server)' : 'Not Created'}\n`);
    break;
  }
}
