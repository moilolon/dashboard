import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { authMatcher } from '@moilolon/auth';
import { config } from '../proxy.ts';

// /messages on the built site (`next start`, so it needs `npm run build` first) against a
// Supabase made here: it signs the tokens with its own key and serves the table. Nothing
// reaches the network or the real project.
const PORT = 3191;
const BASE = `http://localhost:${PORT}`;
const built = existsSync('.next/BUILD_ID');
const skip = built ? false : 'no build in .next: run `npm run build` first';

const b64 = (data: unknown) => Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url');
const newKey = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

async function sign(key: CryptoKeyPair, claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'ES256', typ: 'JWT', kid: 'test' })}.${b64({ sub: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 3600, ...claims })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(head));
  return `${head}.${Buffer.from(signature).toString('base64url')}`;
}

// The session cookie as @supabase/ssr reads it. Its name comes from the project's host (127.0.0.1)
const cookie = (token: string) => `sb-127-auth-token=base64-${b64({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: '11111111-1111-4111-8111-111111111111' } })}`;

const HTML = '<img src=x onerror=alert(1)>';
const ROW = {
  id: 'a',
  name: '"><b>Ana</b>',
  email: 'ana@example.com',
  subject: '<script>alert(1)</script>',
  message: `${HTML} see https://example.com/x`,
  created_at: '2026-12-20T10:00:00+00:00',
  status: 'sent',
};

describe('the proxy', () => {
  it('runs on /messages and nothing else', () => {
    assert.deepEqual(config.matcher, authMatcher(['/messages'], { authRoutes: false }));
  });

  it('as built, leaves the public pages and prices.json out', { skip }, () => {
    const manifest = JSON.parse(readFileSync('.next/server/functions-config-manifest.json', 'utf8'));
    const matchers: RegExp[] = manifest.functions['/_middleware'].matchers.map((m: { regexp: string }) => new RegExp(m.regexp));
    const covers = (path: string) => matchers.some((m) => m.test(path));
    for (const path of ['/', '/groceries/', '/index.html', '/groceries/index.html', '/groceries/prices.json']) {
      assert.equal(covers(path), false, path);
    }
    assert.equal(covers('/messages/'), true);
  });
});

describe('/messages, as built', { skip }, () => {
  let supabase: Server;
  let server: ChildProcess | undefined;
  let key: CryptoKeyPair;
  let rows: unknown[] | null;
  let asked: { url: string; apikey: unknown; authorization: unknown }[];

  const page = async (session?: string, path = '/messages/') => {
    const response = await fetch(BASE + path, { redirect: 'manual', headers: session ? { cookie: cookie(session) } : {} });
    return { status: response.status, location: response.headers.get('location'), cache: response.headers.get('cache-control'), body: await response.text() };
  };
  const owner = () => sign(key, { user_role: 'owner' });

  before(async () => {
    key = await newKey();
    const jwk = { ...(await crypto.subtle.exportKey('jwk', key.publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
    supabase = createServer((request, response) => {
      const answer = (status: number, body: unknown) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      if (request.url === '/auth/v1/.well-known/jwks.json') {
        answer(200, { keys: [jwk] });
      } else if (request.url?.startsWith('/rest/v1/contact_messages?')) {
        asked.push({ url: request.url, apikey: request.headers.apikey, authorization: request.headers.authorization });
        answer(rows ? 200 : 500, rows ?? { code: 'XX000', message: 'a raw error of the database' });
      } else {
        answer(401, { code: 'bad_jwt', message: 'invalid JWT' });
      }
    });
    await new Promise<void>((done) => supabase.listen(0, '127.0.0.1', done));

    const taken = await fetch(BASE + '/', { signal: AbortSignal.timeout(2000) }).then(() => true, (error: Error) => error.name === 'TimeoutError');
    if (taken) {
      throw new Error(`port ${PORT} is already taken`);
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      SUPABASE_URL: `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`,
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      AUTH_ALLOWED_HOSTS: `localhost:${PORT}`,
      AUTH_COOKIE_DOMAIN: '',
      AUTH_LOGIN_URL: '',
    };
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(PORT)], { env, stdio: 'ignore', windowsHide: true });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (server.exitCode !== null) {
        throw new Error(`next start exited with code ${server.exitCode}`);
      }
      try {
        if ((await fetch(BASE + '/', { signal: AbortSignal.timeout(1000) })).ok) {
          return;
        }
      } catch {
        // Not listening yet
      }
      await new Promise((done) => setTimeout(done, 200));
    }
    throw new Error('next start did not answer within 20 seconds');
  });

  after(() => {
    server?.kill();
    supabase?.close();
  });

  beforeEach(() => {
    rows = [ROW];
    asked = [];
  });

  it('writes what the visitor wrote as text, never as HTML or a link', async () => {
    const { status, body } = await page(await owner());
    assert.equal(status, 200);
    assert.ok(body.includes('&lt;img src=x onerror=alert(1)&gt; see https://example.com/x'));
    assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(body.includes('&quot;&gt;&lt;b&gt;Ana&lt;/b&gt;'));
    for (const raw of [HTML, '<script>alert(1)', '"><b>Ana', 'href="https://example.com', 'mailto:']) {
      assert.ok(!body.includes(raw), raw);
    }
  });

  it('reads newest first with the publishable key and the visitor\'s own token', async () => {
    const token = await owner();
    await page(token);
    assert.equal(asked.length, 1);
    assert.match(asked[0].url, /[?&]order=created_at\.desc/);
    assert.equal(asked[0].apikey, 'sb_publishable_test');
    assert.equal(asked[0].authorization, `Bearer ${token}`);
  });

  it('is not kept by a cache nor indexed', async () => {
    const { cache, body } = await page(await owner());
    assert.match(cache!, /no-store/);
    assert.match(body, /<meta name="robots" content="noindex, nofollow"/);
  });

  it('has its own empty state', async () => {
    rows = [];
    const { body } = await page(await owner());
    assert.ok(body.includes('No messages yet.'));
    assert.ok(!body.includes('could not be loaded'));
  });

  it('shows a failed read as an error, not as an empty list or the raw error', async () => {
    rows = null;
    const { status, body } = await page(await owner());
    assert.equal(status, 200);
    assert.ok(body.includes('The messages could not be loaded.'));
    assert.ok(!body.includes('No messages yet.'));
    assert.ok(!body.includes('a raw error of the database'));
  });

  const login = `https://moilolon.com/login?next=${encodeURIComponent(`${BASE}/messages/`)}`;

  it('without a session, goes to the sign-in with this page as next', async () => {
    const { status, location } = await page();
    assert.equal(status, 307);
    assert.equal(location, login);
    assert.equal(asked.length, 0);
  });

  it('with another role or none, goes to «no access»', async () => {
    for (const claims of [{ user_role: 'viewer' }, {}]) {
      const { status, location } = await page(await sign(key, claims));
      assert.equal(status, 307);
      assert.equal(location, 'https://moilolon.com/no-access');
    }
    assert.equal(asked.length, 0);
  });

  it('treats a forged signature as no session', async () => {
    // Says owner and names the right key, but another one signed it
    const { status, location, body } = await page(await sign(await newKey(), { user_role: 'owner' }));
    assert.equal(status, 307);
    assert.equal(location, login);
    assert.ok(!body.includes('ana@example.com'));
    assert.equal(asked.length, 0);
  });
});
