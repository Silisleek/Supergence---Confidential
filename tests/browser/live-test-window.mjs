import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

export async function testWindow() {
  const title = 'Supergence test ' + randomUUID();
  const clue = 'BLUE ' + String(1000 + Math.floor(Math.random() * 9000));
  const tmp = await mkdtemp(path.join(tmpdir(), 'sg-form-'));
  const exe = path.join(tmp, 'LiveTestWindow.exe');
  execFileSync(
    path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    [
      '/nologo',
      '/target:winexe',
      '/out:' + exe,
      '/reference:System.Windows.Forms.dll',
      '/reference:System.Drawing.dll',
      path.resolve('tests/browser/LiveTestWindow.cs'),
    ],
    { windowsHide: true },
  );
  const child = spawn(exe, [title, clue], {
    windowsHide: false,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout });
  const events = [];
  lines.on('line', (line) => events.push(line));
  async function expect(line) {
    const signal = AbortSignal.timeout(45000);
    while (!events.includes(line)) {
      if (child.exitCode !== null) throw Error('Test window exited before ' + line);
      try {
        await once(lines, 'line', { signal });
      } catch {
        throw Error('Test window timed out waiting for ' + line);
      }
    }
  }
  try {
    await expect('ready');
  } catch (error) {
    child.kill();
    throw error;
  }
  return {
    title,
    clue,
    events,
    expect,
    rename: () => child.stdin.write('rename\n'),
    async close() {
      if (child.exitCode === null) {
        const exited = once(child, 'exit');
        child.stdin.end('close\n');
        const timer = setTimeout(() => child.kill(), 5000);
        try {
          await exited;
        } finally {
          clearTimeout(timer);
        }
      }
      await rm(exe, { force: true });
    },
  };
}
