#!/usr/bin/env node

/**
 * Supergence — Sovereign Code Vault & Protection Engine
 * Encrypts and shields proprietary server modules using AES-256-GCM.
 * Enables in-memory decryption so that code downloaded on users' computers
 * is never exposed as readable source on disk.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  encryptModule,
  decryptModule,
  isEncryptedPayload,
} from '../server/security/code-vault.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_DIR = path.join(ROOT_DIR, 'server');
const BACKUP_DIR = path.join(ROOT_DIR, '.source-vault-backup', 'server');

// Files that must remain unencrypted as the bootstrap loader
const EXCLUDED_BOOTSTRAP_FILES = new Set([
  path.join(SERVER_DIR, 'index.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'code-vault.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'loader-worker.js').toLowerCase(),
  path.join(SERVER_DIR, 'security', 'loader-hook.js').toLowerCase(),
  path.join(SERVER_DIR, 'services', 'autostartManager.js').toLowerCase(),
]);

function getAllJsFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getAllJsFiles(fullPath));
    } else if (file.endsWith('.js') || file.endsWith('.mjs')) {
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
      fs.copyFileSync(srcPath, destPath);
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
  const files = getAllJsFiles(SERVER_DIR);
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

function encryptCodebase() {
  console.log('\n🔒 Supergence Sovereign Code Vault — Encrypting Server Modules\n');

  // 1. Ensure backup of clean sources
  if (!fs.existsSync(BACKUP_DIR)) {
    console.log('  Creating secure local backup in .source-vault-backup/server...');
    copyRecursive(SERVER_DIR, BACKUP_DIR);
    console.log('  ✔ Backup secured.\n');
  } else {
    console.log('  ℹ Active backup found in .source-vault-backup/server.\n');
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
  const bootstrapCode = `/**
 * Supergence — Sovereign Kernel Bootstrap
 * All engine subsystems are encrypted with AES-256-GCM.
 * Decryption occurs exclusively in volatile RAM.
 */
import './security/loader-hook.js';

const { default: conversations } = await import('./conversations.js');
const { installConversationVectors } = await import('./memory/conversation-vectors.js');

installConversationVectors(conversations);
await import('./kernel.js');
`;
  fs.writeFileSync(indexPath, bootstrapCode, 'utf8');

  // 3. Encrypt all JS modules except bootstrap loaders
  const force = process.argv.includes('--force');
  const sourceDir = fs.existsSync(BACKUP_DIR) ? BACKUP_DIR : SERVER_DIR;
  const allFiles = getAllJsFiles(sourceDir);
  let encryptedCount = 0;
  let alreadyEncryptedCount = 0;

  for (const srcFile of allFiles) {
    const rel = path.relative(sourceDir, srcFile);
    const targetFile = path.join(SERVER_DIR, rel);
    if (EXCLUDED_BOOTSTRAP_FILES.has(targetFile.toLowerCase())) {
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

  console.log(`  ✔ Successfully encrypted ${encryptedCount} server modules with AES-256-GCM.`);
  if (alreadyEncryptedCount > 0) {
    console.log(`  ℹ ${alreadyEncryptedCount} modules were already encrypted.`);
  }

  console.log('\n  Verification:');
  const status = getStatus();
  console.log(`    Total JS Files:     ${status.total}`);
  console.log(`    Encrypted Modules:  ${status.encrypted}`);
  console.log(`    Bootstrap Loaders:  ${status.bootstrap}`);
  console.log(`    Plaintext Files:    ${status.plaintext}`);

  if (status.plaintext === 0) {
    console.log('\n  ✨ 100% of proprietary server modules are hidden and encrypted on disk!\n');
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
  console.log('  ✔ All server modules restored to original plaintext state.');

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
  console.log(`  ✔ Total Server Files: ${status.total}`);
  console.log(`  ✔ Encrypted Modules:  ${status.encrypted}`);
  console.log(`  ✔ Bootstrap Loaders:  ${status.bootstrap}`);
  console.log(`  ✔ Backup Status:      ${status.hasBackup ? 'Secured' : 'None'}\n`);
}

// CLI Execution Router
const arg = (process.argv[2] || '--status').toLowerCase();

switch (arg) {
  case '--encrypt':
  case '-e':
  case 'encrypt':
    encryptCodebase();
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

  case '--status':
  case '-s':
  case 'status':
  default: {
    const status = getStatus();
    console.log('\nSupergence Code Vault Status:');
    console.log(`  Total Modules:     ${status.total}`);
    console.log(`  Encrypted Files:   ${status.encrypted}`);
    console.log(`  Plaintext Files:   ${status.plaintext}`);
    console.log(`  Bootstrap Loaders: ${status.bootstrap}`);
    console.log(`  Source Backup:     ${status.hasBackup ? 'Available (.source-vault-backup/server)' : 'Not Created'}\n`);
    break;
  }
}
