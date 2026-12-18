import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

if (process.platform === 'win32') {
  const framework = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const root = fileURLToPath(new URL('../', import.meta.url));
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  const build = spawnSync(
    path.join(framework, 'csc.exe'),
    [
      '/nologo',
      '/optimize+',
      '/target:exe',
      '/out:' + path.join(root, 'dist', 'ScreenAgent.exe'),
      '/reference:System.Web.Extensions.dll',
      '/reference:System.Drawing.dll',
      '/reference:System.Windows.Forms.dll',
      '/reference:' + path.join(framework, 'System.Runtime.dll'),
      '/reference:' + path.join(framework, 'System.Runtime.WindowsRuntime.dll'),
      ...['Foundation', 'Media', 'Storage', 'Graphics', 'Globalization'].map(
        (name) =>
          '/reference:' +
          path.join(process.env.SystemRoot, 'System32', 'WinMetadata', 'Windows.' + name + '.winmd'),
      ),
      ...['UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'].map(
        (name) => '/reference:' + path.join(framework, 'WPF', name + '.dll'),
      ),
      path.join(root, 'scripts', 'screen-agent', 'ScreenAgent.cs'),
    ],
    { cwd: root, windowsHide: true, stdio: 'inherit' },
  );
  if (build.error) throw build.error;
  if (build.status) throw new Error('ScreenAgent build failed.');
  console.log('[build-screen-agent] Built dist/ScreenAgent.exe successfully.');
}
