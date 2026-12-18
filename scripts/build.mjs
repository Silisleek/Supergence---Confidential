import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicDirectory = path.join(root, '.cache', 'vite-public');
if (path.relative(root, publicDirectory) !== path.join('.cache', 'vite-public'))
  throw new Error('Unexpected build staging directory.');
// Stage generated copies in Vite's public directory. Classic controllers keep
// their native globals and loading order; maintained sources stay in client/.
await fs.rm(publicDirectory, { recursive: true, force: true });
await fs.mkdir(path.join(publicDirectory, 'scripts'), { recursive: true });
await fs.copyFile(path.join(root, 'client', 'Styles.md'), path.join(publicDirectory, 'Styles.md'));
await fs.copyFile(path.join(root, 'client', 'manifest.json'), path.join(publicDirectory, 'manifest.json'));
await fs.copyFile(path.join(root, 'client', 'sw.js'), path.join(publicDirectory, 'sw.js'));
const clientScriptsDir = path.join(root, 'client', 'scripts');
async function stageScripts(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await stageScripts(srcPath, destPath);
    } else if (entry.name.endsWith('.js')) {
      const code = await fs.readFile(srcPath, 'utf8');
      try {
        const minified = await esbuild.transform(code, {
          minify: true,
          sourcemap: false,
          legalComments: 'none',
          drop: ['debugger'],
          target: 'es2022',
        });
        await fs.writeFile(destPath, minified.code, 'utf8');
      } catch (e) {
        console.warn(`[Build] Minification fallback for ${entry.name}:`, e.message);
        await fs.copyFile(srcPath, destPath);
      }
    }
  }
}
await stageScripts(clientScriptsDir, path.join(publicDirectory, 'scripts'));
for (const directory of ['fonts', 'images', 'styles', 'vendor', 'wallpapers']) {
  await fs.cp(path.join(root, 'client', directory), path.join(publicDirectory, directory), {
    recursive: true,
  });
}
await fs.cp(
  path.join(root, 'node_modules/dompurify/dist'),
  path.join(publicDirectory, 'vendor/dompurify'),
  { recursive: true },
);
for (const directory of ['build', 'examples/jsm']) {
  await fs.cp(
    path.join(root, 'node_modules', 'three', directory),
    path.join(publicDirectory, 'vendor', 'three', directory),
    { recursive: true },
  );
}

// Strictly purge all source maps to prevent reverse-engineering
async function removeSourceMaps(dir) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await removeSourceMaps(full);
      } else if (entry.name.endsWith('.map')) {
        await fs.unlink(full);
      }
    }
  } catch (_) {}
}
await removeSourceMaps(publicDirectory);

const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
if (process.exitCode === 0) {
  await import('./build-windows-live.mjs');
  await import('./build-screen-agent.mjs');
  const clientDir = path.join(root, 'client');
  const htmlFiles = (await fs.readdir(clientDir)).filter((f) => f.endsWith('.html'));
  for (const htmlFile of htmlFiles) {
    const srcPath = path.join(clientDir, htmlFile);
    const htmlPath = path.join(root, 'dist', htmlFile);
    let html;
    try {
      html = await fs.readFile(htmlPath, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      html = await fs.readFile(srcPath, 'utf8');
    }
    // Strip HTML comments cleanly without breaking inline script/style content
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    await fs.writeFile(htmlPath, html, 'utf8');
    for (const match of html.matchAll(/<script\b[^>]*\bsrc="(\/?scripts\/[^"?#]+)[^"]*"/g)) {
      const rel = match[1].startsWith('/') ? match[1].slice(1) : match[1];
      const asset = path.join(root, 'dist', rel);
      try {
        await fs.access(asset);
      } catch {
        throw new Error(`${htmlFile} references a missing production script: ${match[1]}`);
      }
    }
  }
}
