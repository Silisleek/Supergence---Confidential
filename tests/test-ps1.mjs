import { execSync } from 'node:child_process';

const out = execSync(
  'powershell.exe -NoProfile -Command "$code = (Invoke-RestMethod http://127.0.0.1:3009/install.ps1); $null = [scriptblock]::Create($code); Write-Host \'[PS1 Verification] Compiled without errors. Total bytes:\' $code.Length"',
  { encoding: 'utf8' }
);
console.log(out);
