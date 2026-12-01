const CATASTROPHIC_COMMANDS = [
  /^format\s+[a-z]:/i,
  /(?:rmdir|rd|del|erase|rm\s+-(?:r|f|rf|fr))\s+.*(?:windows|system32|program\s*files|\/etc|\/usr|\/bin|\/boot|\/sbin|\/var|\/dev)/i,
  /(?:rmdir|rd|rm\s+-(?:r|f|rf|fr))\s+.*(?:[a-z]:[\\/]*$|(?:\s|^)[\\/]$)/i,
  /\brm\s+-[a-z]*r[a-z]*\s+\/(?:\s|$)/i,
  /del\s+.*[a-z]:[\\/]+\*\.\*/i,
  /:\(\)\s*\{\s*:\|:&?\s*\};:/,
  /dd\s+if=.*of=\/dev\/(?:sd[a-z]|nvme|hd[a-z])/i,
  /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s-(?:e|enc|encodedcommand)\b/i,
  /\b(?:invoke-expression|\biex\b)\b/i,
  /\b(?:curl|wget|iwr|invoke-webrequest)\b[^\n]*\|\s*(?:sh|bash|pwsh|powershell|cmd)(?:\.exe)?\b/i,
  /\bcertutil(?:\.exe)?\b[^\n]*(?:-decode|-urlcache)\b/i,
  /\breg(?:\.exe)?\s+add\b[^\n]*\\(?:run|runonce)(?:\\|\s|$)/i,
  /\bschtasks(?:\.exe)?\b[^\n]*\/create\b/i,
  /\b(?:diskpart|bcdedit)\b/i,
  /\bcipher(?:\.exe)?\b[^\n]*\/w\b/i,
  /\bnet(?:\.exe)?\s+user\b/i,
  /\b(?:shutdown(?:\.exe)?|restart-computer|stop-computer)\b/i,
  /\b(?:type|cat|get-content|gc|more|less|copy|cp|scp|move|mv)\b[^\n]*(?:\.env\b|id_rsa\b|id_ed25519\b|id_ecdsa\b|credentials\.key\b|vault\.enc\b)/i,
];

export function isCatastrophicCommand(command) {
  if (!command || typeof command !== 'string') return false;
  const clean = command.trim();
  if (!clean) return false;
  return CATASTROPHIC_COMMANDS.some((pattern) => pattern.test(clean));
}
