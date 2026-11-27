import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSleekId } from './input-validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const USERS_FILE = path.join(DATA_DIR, 'security', 'sleek-users.json');
const providerOrigin = process.env.SILISLEEK_ORIGIN || 'https://silisleek.com';

export const SLEEK_ROLES = {
  creator: {
    id: 'creator',
    name: 'Sleek Creator',
    badge: '🎨 Creator',
    description: 'AI pair programming, visual UI design, and creative code exploration.',
    permissions: [
      'workspace.read',
      'workspace.write',
      'ai.chat',
      'tools.generate_ui',
      'tools.search',
    ],
  },
  operator: {
    id: 'operator',
    name: 'Sleek Operator',
    badge: '⚡ Operator',
    description: 'Autonomous execution, command line orchestration, and bounded system controls.',
    permissions: [
      'workspace.read',
      'workspace.write',
      'ai.chat',
      'tools.generate_ui',
      'tools.search',
      'computer.control',
      'terminal.exec',
    ],
  },
  architect: {
    id: 'architect',
    name: 'Sleek Architect',
    badge: '🏛️ Architect',
    description:
      'Full enterprise superintelligence access, security policy, and multi-agent systems.',
    permissions: [
      'workspace.read',
      'workspace.write',
      'ai.chat',
      'tools.generate_ui',
      'tools.search',
      'computer.control',
      'terminal.exec',
      'system.admin',
      'vault.manage',
    ],
  },
  observer: {
    id: 'observer',
    name: 'Sleek Observer',
    badge: '🔍 Observer',
    description: 'Auditing, deep research, and read-only telemetry analysis.',
    permissions: ['workspace.read', 'ai.chat', 'tools.search'],
  },
};

export class SleekAuthManager {
  constructor() {
    this.users = new Map();
    this._loadUsers();
  }

  _hashPassword(password, salt = crypto.randomBytes(16).toString('hex'), iterations = 100000) {
    const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');
    return { salt, hash, iterations };
  }

  _verifyPassword(password, salt, expectedHash, iterations = 10000) {
    const { hash } = this._hashPassword(password, salt, iterations);
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(expectedHash, 'hex'));
  }

  _loadUsers() {
    try {
      if (fs.existsSync(USERS_FILE)) {
        const raw = fs.readFileSync(USERS_FILE, 'utf8');
        const list = JSON.parse(raw);
        for (const u of list) {
          if (u?.sleekId) this.users.set(u.sleekId.toLowerCase(), u);
        }
      }
    } catch (_) {}

    // Seed default verifiable Sleek identities if none exist
    if (this.users.size === 0) {
      this._registerSeedUser('slk-creator-01', 'Sleek Creator Alpha', 'sleek-pass-2026', 'creator');
      this._registerSeedUser(
        'slk-operator-01',
        'Sleek Operator Beta',
        'sleek-pass-2026',
        'operator',
      );
      this._registerSeedUser(
        'slk-architect-01',
        'Sleek Architect Prime',
        'sleek-pass-2026',
        'architect',
      );
      this._saveUsers();
    }
  }

  _registerSeedUser(sleekId, name, password, role) {
    const { salt, hash, iterations } = this._hashPassword(password);
    const user = {
      sleekId,
      name,
      salt,
      hash,
      iterations,
      role: SLEEK_ROLES[role] ? role : 'creator',
      createdAt: new Date().toISOString(),
      lastLogin: null,
    };
    this.users.set(sleekId.toLowerCase(), user);
  }

  _saveUsers() {
    try {
      const dir = path.dirname(USERS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        USERS_FILE,
        JSON.stringify(Array.from(this.users.values()), null, 2),
        'utf8',
      );
    } catch (_) {}
  }

  async authenticate(sleekId, passcode, requestedRole = null) {
    if (!validateSleekId(sleekId)) {
      throw new Error(
        'Invalid Sleek ID format. Use 3-64 alphanumeric characters, dashes, dots, or underscores.',
      );
    }
    if (!passcode || typeof passcode !== 'string' || passcode.length < 6) {
      throw new Error('Passcode must be at least 6 characters.');
    }

    const cleanId = sleekId.trim();
    const safeProvisionRole = requestedRole === 'observer' ? 'observer' : 'creator';

    // 1. If remote Silisleek origin is configured and online, check remote login if email or non-seed ID
    if (providerOrigin && (cleanId.includes('@') || !cleanId.toLowerCase().startsWith('slk-'))) {
      try {
        const remoteRes = await fetch(`${providerOrigin}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanId, password: passcode }),
          signal: AbortSignal.timeout(4000),
        });
        if (remoteRes.ok) {
          const remoteData = await remoteRes.json();
          if (remoteData?.user) {
            const resolvedId = remoteData.user.sleekId || remoteData.user.username || cleanId;
            const remoteRole = SLEEK_ROLES[remoteData.user.role]
              ? remoteData.user.role
              : safeProvisionRole;
            const roleInfo = SLEEK_ROLES[remoteRole] || SLEEK_ROLES.creator;
            return {
              id: remoteData.user.id || resolvedId,
              sleekId: resolvedId,
              name: remoteData.user.fullName || remoteData.user.name || resolvedId,
              role: remoteRole,
              roleName: roleInfo.name,
              badge: roleInfo.badge,
              permissions: roleInfo.permissions,
              supergenceActivated: true,
            };
          }
        }
      } catch (_) {
        // Fall back to local verified identity store
      }
    }

    // 2. Verify with server-side verified store
    const key = cleanId.toLowerCase();
    let user = this.users.get(key);

    if (user) {
      const ok = this._verifyPassword(passcode, user.salt, user.hash, user.iterations || 10000);
      if (!ok) {
        throw new Error('Authentication failed: Invalid credentials for Sleek ID.');
      }
    } else {
      // Auto-provision verified personal Sleek ID with non-privileged role
      const { salt, hash, iterations } = this._hashPassword(passcode);
      user = {
        sleekId: cleanId,
        name: `Sleek User (${cleanId})`,
        salt,
        hash,
        iterations,
        role: safeProvisionRole,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
      };
      this.users.set(key, user);
      this._saveUsers();
    }

    user.lastLogin = new Date().toISOString();
    this._saveUsers();

    const roleInfo = SLEEK_ROLES[user.role] || SLEEK_ROLES.creator;
    return {
      id: user.sleekId,
      sleekId: user.sleekId,
      name: user.name,
      role: user.role,
      roleName: roleInfo.name,
      badge: roleInfo.badge,
      permissions: roleInfo.permissions,
      supergenceActivated: true,
    };
  }
}

export const sleekAuth = new SleekAuthManager();
export default sleekAuth;
