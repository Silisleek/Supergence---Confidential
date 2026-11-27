import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

/** Register page aliases in one place, keeping existing bookmarks working. */
export function registerPageRoutes(app) {
  // Handle silisleek.com host routing and virtual host redirects
  app.use((req, res, next) => {
    const host = (req.headers.host || '').toLowerCase();
    if (req.path === '/') {
      console.log('[DEBUG ROOT ROUTE] req.path is /, host is:', host);
    }
    if (host.includes('silisleek.com')) {
      const isProd =
        process.env.NODE_ENV === 'production' || process.env.SIS_DESKTOP_SESSION === '1';
      if (req.path === '/' || req.path === '/launch' || req.path === '/launch.html') {
        const distLaunch = path.join(projectRoot, 'dist/launch.html');
        return res.sendFile(
          isProd && fs.existsSync(distLaunch)
            ? distLaunch
            : path.join(projectRoot, 'client/launch.html'),
        );
      }
      if (req.path === '/supergence' || req.path === '/supergence/') {
        const distSleek = path.join(projectRoot, 'dist/silisleek-supergence.html');
        return res.sendFile(
          isProd && fs.existsSync(distSleek)
            ? distSleek
            : path.join(projectRoot, 'client/silisleek-supergence.html'),
        );
      }
    }
    next();
  });

  // Direct 1-line CLI download routes
  app.get(
    ['/install.ps1', '/download/install.ps1', '/supergence/install.ps1'],
    (_req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      const filePath = path.join(projectRoot, 'downloader/install.ps1');
      let content = fs.readFileSync(filePath);
      if (content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf) {
        content = content.subarray(3);
      }
      res.send(content);
    },
  );
  app.get(
    ['/install.sh', '/download/install.sh', '/supergence/install.sh'],
    (_req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.sendFile(path.join(projectRoot, 'downloader/install.sh'));
    },
  );
  app.get(
    ['/install.bat', '/download/install.bat', '/supergence/install.bat'],
    (_req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.sendFile(path.join(projectRoot, 'downloader/install.bat'));
    },
  );

  const pages = [
    [['/', '/classic', '/classic.html', '/classic-ui', '/liquid-glass'], 'client/index.html'],
    [
      [
        '/silisleek/supergence',
        '/supergence-silisleek',
        '/silisleek/supergence.html',
        '/sleek/supergence',
        '/supergence',
        '/supergence/',
      ],
      'client/silisleek-supergence.html',
    ],
    [['/silisleek', '/silisleek.html'], 'client/silisleek.html'],
    [['/launch', '/launch.html'], 'client/launch.html'],
    [['/downloader', '/downloader/index.html'], 'downloader/index.html'],
    [
      [
        '/installer',
        '/installer.html',
        '/download',
        '/download.html',
        '/downloads',
        '/install',
        '/install.html',
      ],
      'client/installer.html',
    ],
    [['/guide', '/guide.html', '/docs', '/documentation'], 'client/guide.html'],
    [
      [
        '/workbench',
        '/workbench.html',
        '/supergence-workbench',
        '/supergence-workbench.html',
        '/supergence-test',
        '/supergence-test.html',
        '/test-ui',
      ],
      'client/supergence-workbench.html',
    ],
    [
      [
        '/verification',
        '/verification.html',
        '/verify',
        '/verify.html',
        '/outputs',
        '/outputs.html',
      ],
      'client/verification.html',
    ],
    [
      ['/projects', '/projects.html', '/showcase', '/showcase.html', '/project-showcase'],
      'workspace/sis_projects_showcase.html',
    ],
    [
      [
        '/jarvis',
        '/jarvis.html',
        '/jarvis-ui',
        '/jarvis-ui.html',
        '/tactical',
        '/tactical.html',
        '/futuristic',
        '/futuristic.html',
        '/hologram',
      ],
      'demos/legacy/jarvis-ui.html',
    ],
    [['/newfrontend.html'], 'demos/legacy/newfrontend.html'],
    [['/systemfaces.html'], 'demos/legacy/systemfaces.html'],
    [
      ['/SupergenceUI.html', '/supergenceui'],
      'demos/supergence-ui/SupergenceUI.html',
    ],
    [['/SupergenceUI.css'], 'demos/supergence-ui/SupergenceUI.css'],
    [['/SupergenceUI.js'], 'demos/supergence-ui/SupergenceUI.js'],
  ];

  for (const [aliases, file] of pages) {
    app.get(aliases, (_request, response) => {
      const isProd =
        process.env.NODE_ENV === 'production' || process.env.SIS_DESKTOP_SESSION === '1';
      const baseName = path.basename(file);
      const distCandidate = path.join(projectRoot, 'dist', baseName);
      if (isProd && fs.existsSync(distCandidate)) {
        return response.sendFile(distCandidate);
      }
      return response.sendFile(path.join(projectRoot, file));
    });
  }

  app.use('/demos', express.static(path.join(projectRoot, 'demos')));
}
