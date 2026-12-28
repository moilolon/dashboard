import assert from 'node:assert/strict';
import { it } from 'node:test';
// Next has to be set up before anything else of it
import 'next/dist/server/node-environment-baseline.js';
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external.js';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external.js';
import { createRequestStoreForAPI } from 'next/dist/server/async-storage/request-store.js';
import { NextRequest } from 'next/server.js';
import { enterPanel, type PrivateGroup, titleToEnter } from './private-menu.ts';

// The gate and the title of a panel of several roles, through the real @moilolon/auth: menu.test.ts
// gives them a stand-in of it, and the panels of the site, which messages.test.ts asks for, may all be
// of one role. In a file of its own, as it sets Next up, and Supabase's client keeps the keys it has
// read for the whole process.

const PATH = '/p/shared/';
const CATALOGUE: PrivateGroup<string>[] = [{ title: { en: 'Of shared', es: 'De shared' }, entries: [{ path: PATH, icon: '', title: { en: 'shared', es: 'shared' }, roles: ['owner', 'family'] }] }];
const LOGIN = 'https://moilolon.com/login';
const NO_ACCESS = 'https://moilolon.com/no-access';

const b64 = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64url');

it('a panel of several roles lets in each of them, whom it names, and gives the title to nobody else', async (t) => {
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', key.publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    assert.equal(String(url), 'http://127.0.0.1:9/auth/v1/.well-known/jwks.json');
    return Response.json({ keys: [jwk] });
  });
  const before = process.env;
  t.after(() => {
    process.env = before;
  });
  process.env = { ...before, SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', AUTH_ALLOWED_HOSTS: '', AUTH_COOKIE_DOMAIN: '', AUTH_LOGIN_URL: '' };

  // The session cookie of a role, or of none with null
  const cookieOf = async (role: string | null) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const head = `${b64({ alg: 'ES256', typ: 'JWT', kid: 'test' })}.${b64({ sub: 'a', exp, ...(role === null ? {} : { user_role: role }) })}`;
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(head));
    const token = `${head}.${Buffer.from(signature).toString('base64url')}`;
    return `sb-127-auth-token=base64-${b64({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'a' } })}`;
  };
  // Whom the gate names, or where it sends them; and the title they get. Undefined is no session
  const visit = async (role?: string | null) => {
    const request = new NextRequest(`https://dashboard.moilolon.com${PATH}`, { headers: role === undefined ? {} : { cookie: await cookieOf(role) } });
    // What Next has around a page, for the package to read the cookies of the request
    const store = createRequestStoreForAPI(request, request.nextUrl, undefined as never, undefined, undefined as never, undefined);
    const inPage = <T>(run: () => Promise<T>) => workAsyncStorage.run({ route: PATH } as never, () => workUnitAsyncStorage.run(store, run));
    const gate = await inPage(() => enterPanel(PATH, CATALOGUE)).then((entered) => entered.role, (error: Error & { digest?: string }) => {
      // The redirect of Next is an error that says «NEXT_REDIRECT;<type>;<address>;…»
      if (!error.digest?.startsWith('NEXT_REDIRECT;')) {
        throw error;
      }
      return error.digest.split(';')[2];
    });
    return [gate, await inPage(() => titleToEnter(PATH, 'The title', CATALOGUE))];
  };

  for (const role of ['owner', 'family']) {
    assert.deepEqual(await visit(role), [role, 'The title'], role);
  }
  for (const role of ['viewer', 'own', 'owner,family', null]) {
    assert.deepEqual(await visit(role), [NO_ACCESS, undefined], `${role}`);
  }
  assert.deepEqual(await visit(), [LOGIN, undefined]);
});
