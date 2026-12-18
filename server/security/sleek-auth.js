import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSleekId } from './input-validator.js';
import { SUPERGENCE_FREE_ENDED, supergenceFreePeriodOpen } from './free-period.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const USERS_FILE = path.join(DATA_DIR, 'security', 'sleek-users.json');

const providerOrigin = process.env.SILISLEEK_ORIGIN || 'https://silisleek.com';
const PUBLISHED_DEMO_IDS = new Set(['slk-creator-01', 'slk-operator-01', 'slk-architect-01']);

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
    } catch {
      throw new Error('Local account storage is unreadable. Restore it before signing in.');
    }
  }

  _saveUsers() {
    fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
    const temporary = USERS_FILE + '.' + crypto.randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temporary, JSON.stringify([...this.users.values()]), { mode: 0o600 });
      fs.renameSync(temporary, USERS_FILE);
    } catch {
      fs.rmSync(temporary, { force: true });
      throw new Error('Cannot save this local account. Check available storage.');
    }
  }

  async authenticate(sleekId, passcode, requestedRole = null) {
    if (!validateSleekId(sleekId)) {
      throw new Error(
        'Invalid Sleek ID format. Use 3-64 alphanumeric characters, dashes, dots, or underscores.',
      );
    }
    if (!passcode || typeof passcode !== 'string' || !passcode.trim() || passcode.length < 6 || passcode.length > 1024) {
      throw new Error('Passcode must be at least 6 characters and at most 1024.');
    }

    const cleanId = sleekId.trim();
    const safeProvisionRole = requestedRole === 'observer' ? 'observer' : 'creator';
    if (PUBLISHED_DEMO_IDS.has(cleanId.toLowerCase())) {
      throw new Error('Authentication failed: Invalid credentials for Sleek ID.');
    }

    // 1. If remote Silisleek origin is configured and online, check remote login if email or non-seed ID
    const localId = /^slk-[a-z0-9_.-]+$/i.test(cleanId);
    if (!localId && !this.users.has(cleanId.toLowerCase())) {
      try {
        const remoteRes = await fetch(`${providerOrigin}/api/auth/login`, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanId, password: passcode }),
          signal: AbortSignal.timeout(4000),
        });
        if (remoteRes.ok) {
          const remoteData = await remoteRes.json();
          if (remoteData?.user?.id && !remoteData.user.isGuest && remoteData.user.authProvider !== 'guest') {
            const paid = remoteData.user.supergenceActivated === true;
            const freePass = supergenceFreePeriodOpen();
            if (!paid && !freePass) {
              throw new Error(SUPERGENCE_FREE_ENDED);
            }
            const resolvedId = remoteData.user.sleekId || remoteData.user.sleekID || remoteData.user.username || cleanId;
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
              accountOrigin: 'silisleek',
              supergenceActivated: paid,
              freePeriod: freePass,
            };
          }
        }
      } catch (error) {
        if (error.message === SUPERGENCE_FREE_ENDED) throw error;
        throw new Error('Sleek is unavailable. Check your connection and retry.', { cause: error });
      }
      throw new Error('Authentication failed. Check your Sleek ID and password.');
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
    }

    user.lastLogin = new Date().toISOString();
    try {
      this._saveUsers();
    } catch (error) {
      this.users.delete(key);
      this._loadUsers();
      throw error;
    }

    const roleInfo = SLEEK_ROLES[user.role] || SLEEK_ROLES.creator;
    return {
      id: user.sleekId,
      sleekId: user.sleekId,
      name: user.name,
      role: user.role,
      roleName: roleInfo.name,
      badge: roleInfo.badge,
      permissions: roleInfo.permissions,
      accountOrigin: 'local',
      localOffline: false,
      supergenceActivated: false,
    };
  }
}

export const sleekAuth = new SleekAuthManager();
export default sleekAuth;
