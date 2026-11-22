import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const isVaultEncrypted = fs.existsSync('server/kernel.js');
const serverTarget = isVaultEncrypted
  ? (fs.existsSync('.source-vault-backup/server') ? '.source-vault-backup/server' : null)
  : 'server';

const targets = [
  'client',
  serverTarget,
  'electron',
  'scripts/maintenance',
  'scripts/build.mjs',
  'scripts/dev.mjs',
  'tests/unit',
  'tests/browser',
  'vite.config.js',
  'eslint.config.js',
].filter(Boolean);

const res = spawnSync('npx', ['eslint', ...targets, '--max-warnings', '0'], {
  stdio: 'inherit',
  shell: true,
});
process.exit(res.status ?? 0);
