// Verification of all hosted launch pages, download endpoints, installers, and silisleek.com routing
async function verifyAll() {
  const tests = [
    { url: 'http://127.0.0.1:3009/api/health', desc: 'Health Telemetry API' },
    { url: 'http://127.0.0.1:3009/install.ps1', desc: 'Direct Root PowerShell CLI Installer' },
    { url: 'http://127.0.0.1:3009/install.sh', desc: 'Direct Root Unix/macOS CLI Installer' },
    { url: 'http://127.0.0.1:3009/launch', desc: 'Sovereign Launch Portal' },
    { url: 'http://127.0.0.1:3009/installer', desc: 'Platform Installer Guide' },
    { url: 'http://127.0.0.1:3009/downloader', desc: 'Downloader Hub Portal' },
    { url: 'http://127.0.0.1:3009/guide', desc: 'Documentation Manual' },
    { url: 'http://127.0.0.1:3009/silisleek', desc: 'Silisleek Architecture' },
    { url: 'http://127.0.0.1:3009/downloader/install.ps1', desc: 'Downloader install.ps1' },
    { url: 'http://127.0.0.1:3009/downloader/install.sh', desc: 'Downloader install.sh' },
    { url: 'http://127.0.0.1:3009/downloader/Supergence-Portable.exe', desc: 'Direct Portable Download', headOnly: true },
    { url: 'http://127.0.0.1:3009/release/Supergence%20Setup%201.0.0.exe', desc: 'Direct Setup Executable', headOnly: true },
    { url: 'http://127.0.0.1:3009/', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/ Virtual Host Root' },
    { url: 'http://127.0.0.1:3009/launch', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/launch' },
    { url: 'http://127.0.0.1:3009/installer', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/installer' },
    { url: 'http://127.0.0.1:3009/downloader', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/downloader' },
    { url: 'http://127.0.0.1:3009/manifest.json', desc: 'PWA Web App Manifest' },
    { url: 'http://127.0.0.1:3009/sw.js', desc: 'PWA Service Worker' },
    { url: 'http://127.0.0.1:3009/supergence/install.ps1', desc: 'Supergence PowerShell CLI Installer' },
    { url: 'http://127.0.0.1:3009/supergence/install.sh', desc: 'Supergence Unix/macOS CLI Installer' },
    { url: 'http://127.0.0.1:3009/supergence', desc: 'Supergence Portal Page' },
    { url: 'http://127.0.0.1:3009/install.ps1', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/install.ps1' },
    { url: 'http://127.0.0.1:3009/install.sh', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/install.sh' },
    { url: 'http://127.0.0.1:3009/supergence/install.ps1', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/supergence/install.ps1' },
    { url: 'http://127.0.0.1:3009/supergence/install.sh', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/supergence/install.sh' },
    { url: 'http://127.0.0.1:3009/supergence', headers: { Host: 'silisleek.com' }, desc: 'silisleek.com/supergence' }
  ];

  console.log('--- Supergence Sovereign & Silisleek.com Hosting Verification ---');
  let pass = 0;

  for (const t of tests) {
    try {
      const res = await fetch(t.url, {
        method: t.headOnly ? 'HEAD' : 'GET',
        headers: t.headers || {}
      });
      const ct = res.headers.get('content-type') || '';
      const cl = res.headers.get('content-length') || '';
      if (res.status === 200) {
        console.log(`[PASS] ${res.status} | ${t.desc.padEnd(38)} | ${t.url} | ${ct.slice(0, 24)} ${cl ? '(' + Math.round(cl/1024) + ' KB)' : ''}`);
        pass++;
      } else {
        console.log(`[FAIL] ${res.status} | ${t.desc.padEnd(38)} | ${t.url}`);
      }
    } catch (e) {
      console.log(`[ERR]  ${t.desc.padEnd(38)} | ${t.url} | ${e.message}`);
    }
  }
  console.log(`\nVerified ${pass}/${tests.length} endpoints active and responding with HTTP 200!`);
  if (pass !== tests.length) process.exitCode = 1;
}

verifyAll();
