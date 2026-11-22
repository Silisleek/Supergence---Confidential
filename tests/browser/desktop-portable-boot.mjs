import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const executable = process.env.SIS_TEST_PORTABLE;
if (!executable || !path.isAbsolute(executable))
  throw new Error('Set SIS_TEST_PORTABLE to an absolute executable path.');
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sis-portable-boot-'));
const roaming = path.join(root, 'roaming');
const launcher = path.join(
  roaming,
  'Microsoft',
  'Windows',
  'Start Menu',
  'Programs',
  'Startup',
  'Supergence-Autostart.vbs',
);
const app = spawn(executable, [], {
  cwd: root,
  windowsHide: true,
  stdio: 'ignore',
  env: {
    ...process.env,
    APPDATA: roaming,
    SIS_USER_DATA_DIR: path.join(root, 'profile'),
    SIS_DATA_DIR: path.join(root, 'data'),
    SIS_WORKSPACE_DIR: path.join(root, 'workspace'),
    ENABLE_BACKGROUND_LLM_LOOPS: 'false',
    ENABLE_AREM_SLEEP: 'false',
  },
});
try {
  const started = Date.now();
  const deadline = started + 600000;
  let content = '';
  while (!content) {
    if (app.exitCode !== null) throw new Error(`Portable exited before startup (${app.exitCode}).`);
    if (Date.now() > deadline) throw new Error('Portable startup registration timed out.');
    content = await fs.readFile(launcher, 'utf8').catch(() => '');
    if (!content) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(content.includes(executable), 'Startup launcher must target the portable executable.');
  assert.ok(
    !content.includes('supergence.mjs'),
    'Startup launcher must not target a source script.',
  );
  assert.match(content, /--boot/);
  console.log(
    `Portable startup registered the original executable after ${((Date.now() - started) / 1000).toFixed(1)} seconds.`,
  );
} finally {
  if (app.exitCode === null) {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill.exe', ['/pid', String(app.pid), '/t', '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      await once(killer, 'exit');
    } else {
      app.kill('SIGTERM');
      await once(app, 'exit').catch(() => {});
    }
  }
}
