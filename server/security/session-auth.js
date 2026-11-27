import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function cookieName(req) {
  try {
    const port = new URL(`http://${req.headers.host}`).port;
    return /^\d{1,5}$/.test(port) ? `sis_session_${port}` : 'sis_session';
  } catch {
    return 'sis_session';
  }
}

const PUBLIC_PATTERNS = [
  /^\/(launch|launch\.html)(\?.*)?$/,
  /^\/(guide|guide\.html|docs|documentation)(\?.*)?$/,
  /^\/(silisleek|silisleek\.html|silisleek\/.*|supergence-silisleek)(\?.*)?$/,
  /^\/supergence(\/.*)?$/,
  /^\/(manifest\.json|sw\.js)(\?.*)?$/,
  /^\/(installer|installer\.html|download|download\/.*|download\.html|downloads|install|install\.html|install\.(ps1|sh|bat)|downloader|downloader\/.*)(\?.*)?$/,
  /^\/(verification|verification\.html|verify|verify\.html|workbench|workbench\.html)(\?.*)?$/,
  /^\/release(\/.*)?$/,
  /^\/api\/health$/,
  /^\/api\/verification(\/.*)?$/,
  /^\/api\/silisleek\/(auth|roles|session|logout)(\?.*)?$/,
  /^\/styles\/.*$/,
  /^\/scripts\/.*$/,
  /^\/images\/.*$/,
  /^\/fonts\/.*$/,
  /^\/vendor\/katex\/(?:katex\.min\.(?:css|js)|fonts\/KaTeX_[\w-]+\.(?:ttf|woff2?))$/,
  /^\/favicon\.ico$/,
  /^\/(sleek-login|setup|onboarding)(\?.*)?$/,
  /^\/__sleek\/callback$/,
];

export function isLocalRequest(req) {
  const ip = req?.socket?.remoteAddress || req?.connection?.remoteAddress || '';
  const host = String(req?.headers?.host || '')
    .split(':')[0]
    .toLowerCase();
  const loopbackIp = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  const loopbackHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  return loopbackIp && loopbackHost;
}

export function isPublicRoute(req) {
  const pathname = String(req.path || '');
  if (
    ['POST', 'GET', 'HEAD'].includes(req.method) &&
    /^\/api\/silisleek\/(auth|roles|session|logout)(\?.*)?$/.test(pathname)
  ) {
    return true;
  }
  if (!['GET', 'HEAD'].includes(req.method)) return false;
  return PUBLIC_PATTERNS.some((pattern) => pattern.test(pathname));
}

function getStableSessionSecret() {
  if (process.env.SIS_SESSION_SECRET && /^[a-f0-9]{64}$/i.test(process.env.SIS_SESSION_SECRET)) {
    return process.env.SIS_SESSION_SECRET;
  }
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const match = content.match(/^SIS_SESSION_SECRET=([a-f0-9]{64})/m);
      if (match) {
        process.env.SIS_SESSION_SECRET = match[1];
        return match[1];
      }
    }
  } catch (_) {}
  try {
    const keyDir = process.env.SIS_DATA_DIR
      ? path.resolve(process.env.SIS_DATA_DIR, 'security')
      : path.resolve(process.cwd(), 'data/security');
    const keyFile = path.join(keyDir, 'session-secret.key');
    if (fs.existsSync(keyFile)) {
      const saved = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(saved)) {
        process.env.SIS_SESSION_SECRET = saved;
        return saved;
      }
    }
    const fresh = randomBytes(32).toString('hex');
    fs.mkdirSync(keyDir, { recursive: true });
    fs.writeFileSync(keyFile, fresh, 'utf8');
    process.env.SIS_SESSION_SECRET = fresh;
    return fresh;
  } catch (_) {
    return randomBytes(32).toString('hex');
  }
}

export function createSessionAuth(
  secret = getStableSessionSecret(),
  { autoPairLocal = true } = {},
) {
  if (!/^[a-f0-9]{64}$/i.test(secret))
    throw new Error('SIS_SESSION_SECRET must be 64 hexadecimal characters.');
  const expected = Buffer.from(secret, 'hex');
  function matches(value) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) return false;
    return timingSafeEqual(expected, Buffer.from(value, 'hex'));
  }
  function authorized(req) {
    const header = req?.headers?.authorization || '';
    const bearer = /^Bearer ([a-f0-9]{32,64}|[A-Za-z0-9_-]{20,})$/i.exec(header)?.[1];
    const cookies = String(req?.headers?.cookie || '').split(';');
    const name = cookieName(req);
    const cookie = cookies.map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
    const tokenVal = cookie?.slice(name.length + 1);
    if (matches(tokenVal)) return true;
    for (const item of cookies) {
      const trimmed = item.trim();
      if (trimmed.startsWith('sis_session') && trimmed.includes('=')) {
        const val = trimmed.slice(trimmed.indexOf('=') + 1);
        if (matches(val)) return true;
      }
    }
    return matches(bearer);
  }
  function middleware(req, res, next) {
    if (req.path === '/__session' && req.method === 'GET') {
      if (!matches(req.query.token)) return res.status(401).send('Invalid session link.');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Set-Cookie',
        `${cookieName(req)}=${secret}; Path=/; HttpOnly; SameSite=Strict`,
      );
      const target =
        typeof req.query.next === 'string' &&
        req.query.next.startsWith('/') &&
        !req.query.next.startsWith('//') &&
        !req.query.next.includes('\\')
          ? req.query.next
          : '/';
      return res.redirect(303, target);
    }
    if (isPublicRoute(req)) return next();
    if (authorized(req)) return next();
    if (
      autoPairLocal &&
      isLocalRequest(req) &&
      ['GET', 'HEAD'].includes(req.method) &&
      (req.headers.accept?.includes('text/html') || !req.path.startsWith('/api/')) &&
      (req.path === '/' ||
        req.path === '/index.html' ||
        req.path === '/classic' ||
        req.path === '/classic.html' ||
        req.path === '/classic-ui' ||
        req.path === '/liquid-glass' ||
        req.path === '/sleek-login')
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Set-Cookie', `${cookieName(req)}=${secret}; Path=/; HttpOnly; SameSite=Lax`);
      const existing = req.headers.cookie ? `${req.headers.cookie}; ` : '';
      req.headers.cookie = `${existing}${cookieName(req)}=${secret}`;
      return next();
    }
    return res
      .status(401)
      .json({ error: 'Open the session link printed by Supergence to connect.' });
  }
  return { secret, authorized, middleware };
}

export const sessionAuth = createSessionAuth();
