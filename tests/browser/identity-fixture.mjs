import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

export async function startIdentityFixture() {
  const codes = new Map();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/supergence/authorize') {
      const callback = new URL(url.searchParams.get('redirect_uri'));
      if (callback.hostname !== '127.0.0.1' || callback.pathname !== '/__sleek/callback') {
        res.writeHead(400).end();
        return;
      }
      const code = randomBytes(32).toString('base64url');
      codes.set(code, {
        challenge: url.searchParams.get('code_challenge'),
        callback: callback.href,
      });
      callback.searchParams.set('state', url.searchParams.get('state'));
      callback.searchParams.set('code', code);
      res.writeHead(303, { Location: callback.href }).end();
      return;
    }
    if (url.pathname === '/api/supergence/token' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      try {
        const body = JSON.parse(raw);
        const entry = codes.get(body.code);
        codes.delete(body.code);
        if (
          !entry ||
          entry.callback !== body.redirectUri ||
          createHash('sha256').update(body.verifier).digest('base64url') !== entry.challenge
        )
          throw new Error('Invalid proof');
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            user: {
              id: 'desktop-fixture',
              sleekId: 'desktop-fixture',
              name: 'Desktop test fixture',
              supergenceActivated: true,
            },
          }),
        );
      } catch {
        res.writeHead(401).end('{}');
      }
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export async function authenticateFixture(context, origin, secret) {
  const pairing = await context.request.get(`${origin}/__session?token=${secret}`, {
    maxRedirects: 0,
  });
  if (pairing.status() !== 303) throw new Error('Could not pair test session.');
  const start = await context.request.post(`${origin}/api/silisleek/auth`, { data: { origin } });
  if (!start.ok()) throw new Error('Could not start fixture sign-in.');
  const auth = await start.json();
  const redirect = await fetch(auth.url, { redirect: 'manual' });
  if (redirect.status !== 303) throw new Error('Fixture authorization failed.');
  const callback = await fetch(redirect.headers.get('location'));
  if (!callback.ok) throw new Error('Fixture callback failed.');
  const claim = await context.request.post(`${origin}/api/silisleek/auth`, {
    data: { state: auth.state },
  });
  if (!claim.ok() || (await claim.json()).status !== 'complete')
    throw new Error('Fixture claim failed.');
}
