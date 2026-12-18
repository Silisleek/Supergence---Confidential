import { createHash, randomUUID } from 'node:crypto';

export function windowLimit(max, interval, clock = Date.now) {
  let until = 0;
  let count = 0;
  return () => {
    const now = clock();
    if (now >= until) {
      until = now + interval;
      count = 0;
    }
    return ++count <= max ? 0 : Math.ceil((until - now) / 1000);
  };
}

function configuredLimit(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

// The local process serves one workspace. Count outbound HTTP attempts,
// including tool continuations, fallback models and background calls.
export function providerBudget(minute, day, clock = Date.now) {
  const burst = windowLimit(minute, 60000, clock);
  const daily = windowLimit(day, 86400000, clock);
  return (url, init) => {
    const wait = burst() || daily();
    if (wait) {
      return Promise.resolve(
        Response.json(
          {
            error: {
              message: 'Workspace model request limit reached. Try again later.',
              code: 'insufficient_quota',
            },
          },
          { status: 429, headers: { 'Retry-After': String(wait) } },
        ),
      );
    }
    return fetch(url, init);
  };
}

export const modelFetch = providerBudget(
  configuredLimit('SIS_MODEL_CALLS_PER_MINUTE', 120),
  configuredLimit('SIS_MODEL_CALLS_PER_DAY', 2000),
);

const turns = new Set(['/api/sis/unified-turn', '/api/sis/unified-turn-stream']);
const auth = '/api/silisleek/auth';
const chat = '/api/chat';
const monitored = new Set([...turns, auth, chat, '/api/silisleek/logout', '/api/conversations']);
export function requestLog(req, res, next) {
  const route = req.path.toLowerCase().replace(/\/$/, '');
  if (req.method === 'POST' && monitored.has(route)) {
    const start = Date.now();
    res.setHeader('Cache-Control', 'no-store');
    res.once('close', () => {
      console.info(
        '[workspace-request]',
        JSON.stringify({
          route,
          status: res.writableFinished ? res.statusCode : 499,
          failed: Boolean(res.locals.turnFailed),
          durationMs: Date.now() - start,
        }),
      );
    });
  }
  next();
}

export function firstUserGuards() {
  const signIn = windowLimit(12, 60000);
  const turnsPerMinute = windowLimit(30, 60000);
  const starts = windowLimit(20, 60000);
  return (req, res, next) => {
    if (req.method !== 'POST') return next();
    const route = req.path.toLowerCase().replace(/\/$/, '');
    const body = req.body;
    if (route !== auth && !turns.has(route) && route !== chat) return next();
    const bad = (error) => res.status(400).json({ error });
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad('Expected a JSON object.');
    const limited = (seconds) => {
      res.setHeader('Retry-After', String(seconds));
      return res
        .status(429)
        .json({ error: 'Too many requests. Try again in ' + seconds + ' seconds.' });
    };
    if (route === auth) {
      if (body.sleekId !== undefined || body.email !== undefined) {
        const wait = signIn();
        if (wait) return limited(wait);
        const id = body.sleekId || body.email;
        const password = body.passcode || body.password;
        if (
          typeof id !== 'string' ||
          !id.trim() ||
          typeof password !== 'string' ||
          !password.trim()
        )
          return bad('Enter your ID and password.');
      } else if (body.state !== undefined) {
        if (typeof body.state !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(body.state))
          return bad('Invalid sign-in request.');
      } else {
        const wait = starts();
        if (wait) return limited(wait);
      }
      return next();
    }
    const query =
      route === chat
        ? body.message
        : body.query || body.prompt || body.message || body.userPrompt || body.input;
    if (typeof query !== 'string' || !query.trim()) return bad('Write a message before sending.');
    if (query.length > 200000)
      return bad('Keep the message under 200,000 characters or attach a file.');
    for (const name of ['conversationId', 'id', 'requestId']) {
      const id = body[name];
      if (id != null && (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,180}$/.test(id)))
        return bad('Invalid conversation or request ID.');
    }
    if (body.history !== undefined && !Array.isArray(body.history))
      return bad('History must be a list.');
    const wait = turnsPerMinute();
    if (wait) return limited(wait);
    if (turns.has(route) && !body.id && !body.conversationId) {
      // A retry of the initial send needs the same conversation, even before
      // the browser has received its first server-generated ID.
      const suffix = body.requestId
        ? createHash('sha256').update(body.requestId).digest('hex').slice(0, 32)
        : randomUUID();
      body.conversationId = 'conv-' + suffix;
    }
    return next();
  };
}
