import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { authMatcher } from '@moilolon/auth';
import { NextRequest } from 'next/server.js';
import { config, proxy } from '../proxy.ts';
import { startBuiltSite, startPageAlone } from './built-site.ts';
import { startMessages } from './messages.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { labelOf, mayEnter, menuOf, MESSAGES_PATH, PRIVATE_MENU, privateMenuScript, ROLES } from './private-menu.ts';
import { APP, PRIVATE_TEXTS, readings, saysText, skip, TABLES } from './private-words.ts';

// /p/messages on the built site (`next start`, so it needs `npm run build` first) against a
// Supabase made here: it signs the tokens with its own key and serves the table. Nothing
// reaches the network or the real project.
let BASE: string;

// Every private panel is behind the proxy and has a gate of its own: the tests of both go through this list
const PANELS = PRIVATE_MENU.flatMap((group) => group.entries);
const ROLE_NAMES = Object.keys(ROLES) as (keyof typeof ROLES)[];

/** Whether every page says a text around its content, whoever asks: a panel may have the same name as something there. */
const isPublic = (text: string) => saysText(readFileSync(`${APP}/_not-found.html`, 'utf8'), text);
// What the answer to a visitor who may not enter must not say: the titles, the groups and the texts of
// every private panel. Its address is in it: the proxy keeps that answer from everybody
const PRIVATE_SAYINGS = skip ? [] : [...[...PRIVATE_MENU, ...PANELS].flatMap(({ title }) => Object.values(title)), ...PRIVATE_TEXTS.flatMap((texts) => Object.values(texts))]
  .filter((text) => !isPublic(text));

const b64 = (data: unknown) => Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url');
const newKey = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

async function sign(key: CryptoKeyPair, claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'ES256', typ: 'JWT', kid: 'test' })}.${b64({ sub: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 3600, ...claims })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(head));
  return `${head}.${Buffer.from(signature).toString('base64url')}`;
}

const session = (token: string, expired = false) => ({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + (expired ? -60 : 3600), user: { id: '11111111-1111-4111-8111-111111111111' } });

// The session cookie as @supabase/ssr reads it. Its name comes from the project's host (127.0.0.1)
const cookie = (token: string, expired = false) => `sb-127-auth-token=base64-${b64(session(token, expired))}`;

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

// Written by hand on purpose: whoever opens the messages to another role has to change this too
describe('the panel of the messages', () => {
  it('is for the owner alone', () => {
    assert.deepEqual(PANELS.find((panel) => panel.path === '/p/messages/')?.roles, ['owner']);
  });
});

describe('the texts of the panel', () => {
  it('are the same ones in both languages', () => {
    assert.deepEqual(Object.keys(MESSAGES_STRINGS.es).sort(), Object.keys(MESSAGES_STRINGS.en).sort());
  });

  it('are not written again in the page', () => {
    // A text may be on a line of its own between its tags
    const source = readFileSync('src/app/p/messages/page.tsx', 'utf8').replace(/>\s+/g, '>').replace(/\s+</g, '<');
    // A text between tags or quotes, or as far as its first {placeholder}
    const again = Object.values(MESSAGES_STRINGS).flatMap((texts) => Object.values(texts)).filter((text) => {
      const [start, ...rest] = text.split('{');
      const ends = rest.length ? [''] : ['<', '\'', '"', '`'];
      return start && ['>', '\'', '"', '`'].some((open) => ends.some((end) => source.includes(open + start + end)));
    });
    assert.deepEqual(again, []);
  });
});

describe('the proxy', () => {
  it('runs on what hangs from /p and nothing else', () => {
    assert.deepEqual(config.matcher, authMatcher(['/p'], { authRoutes: false }));
  });

  // The built site below runs without the variable. Here the proxy runs by itself, with a key of its own
  it('sends to the sign-in of AUTH_LOGIN_URL and to «no access» beside it, or to home without the variable', async (t) => {
    const key = await newKey();
    const jwk = { ...(await crypto.subtle.exportKey('jwk', key.publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
    t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
      assert.equal(String(url), 'http://127.0.0.1:9/auth/v1/.well-known/jwks.json');
      return Response.json({ keys: [jwk] });
    });
    const before = process.env;
    t.after(() => {
      process.env = before;
    });
    const address = 'https://dashboard.example.com/p/messages/';
    const viewer = cookie(await sign(key, { user_role: 'viewer' }));
    // A token that does not say whose it is, with a text, is no session
    const unnamed = cookie(await sign(key, { user_role: 'viewer', sub: 5 }));
    const location = async (headers: Record<string, string>) => (await proxy(new NextRequest(address, { headers }))).headers.get('location');
    for (const [variable, site] of [['https://preview.example.com/login', 'https://preview.example.com'], [' ', 'https://moilolon.com'], [undefined, 'https://moilolon.com']]) {
      process.env = { ...before, SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', AUTH_ALLOWED_HOSTS: 'dashboard.example.com', AUTH_COOKIE_DOMAIN: '', AUTH_LOGIN_URL: variable };
      assert.equal(await location({}), `${site}/login?next=${encodeURIComponent(address)}`, variable);
      assert.equal(await location({ cookie: viewer }), `${site}/no-access`, variable);
      assert.equal(await location({ cookie: unnamed }), `${site}/login?next=${encodeURIComponent(address)}`, variable);
    }
  });

  // The tests of the gate compare the answer to whoever may not enter with that list, by that search
  it('has texts to look for in what it answers, and a search that finds them', { skip }, () => {
    for (const text of ['Messages', 'Mensajes', 'Portfolio', 'Contact messages']) {
      assert.ok(PRIVATE_SAYINGS.includes(text), text);
      assert.ok(saysText(`<b>${text}</b>`, text) && saysText(`{\\"a\\":\\"${text}\\"}`, text), text);
      assert.ok(!saysText('<b>Summary</b><a href="/p/messages/">', text), text);
    }
    assert.ok(!saysText('<b>Messages of today</b>', 'Messages'), 'one word is looked for by itself');
  });

  it('as built, leaves the public pages and prices.json out', { skip }, () => {
    const manifest = JSON.parse(readFileSync('.next/server/functions-config-manifest.json', 'utf8'));
    const matchers: RegExp[] = manifest.functions['/_middleware'].matchers.map((m: { regexp: string }) => new RegExp(m.regexp));
    const covers = (path: string) => matchers.some((m) => m.test(path));
    for (const path of ['/', '/groceries/', '/index.html', '/groceries/index.html', '/groceries/prices.json', '/messages/', '/prices/']) {
      assert.equal(covers(path), false, path);
    }
    for (const path of [...PANELS.map((panel) => panel.path), '/p/menu/']) {
      assert.equal(covers(path), true, path);
    }
  });
});

describe('/p/messages, as built', { skip }, () => {
  let supabase: Server;
  let end: (() => Promise<void>) | undefined;
  let env: NodeJS.ProcessEnv;
  let key: CryptoKeyPair;
  let rows: unknown[] | null;
  // What the database says there are: the rows it sends, unless set; '*' is no count
  let total: number | '*' | undefined;
  // 'hang' never answers the read, 'drop' cuts its connection and 'null' answers with no list
  let fault: 'hang' | 'drop' | 'null' | undefined;
  let refresh: (() => Promise<Record<string, unknown>>) | undefined;
  // What Supabase refuses a renewal with, and how many it was asked for
  let refusal: { status: number; body: unknown };
  let renewals: number;
  // What Supabase says of a token it is asked about, and how many times it was asked
  let user: { status: number; body: unknown } | 'hang';
  let users: number;
  // Every request but those of the session, whatever it asks for
  let asked: { url: string; body: string; apikey: unknown; authorization: unknown; prefer: unknown }[] = [];
  // Whether one asks for a table or a function, also from inside another (`?select=id,contact_messages(*)`)
  const asksFor = (table: string) => asked.some(({ url, body }) => new RegExp(`\\b${table}\\b`).test(decodeURIComponent(url) + body));

  const page = async (session?: string, path = '/p/messages/', expired = false) => {
    const response = await fetch(BASE + path, { redirect: 'manual', headers: session ? { cookie: cookie(session, expired) } : {} });
    return { status: response.status, location: response.headers.get('location'), cache: response.headers.get('cache-control'), vary: response.headers.get('vary'), cookies: response.headers.getSetCookie(), body: await response.text() };
  };
  const owner = () => sign(key, { user_role: 'owner' });
  // What the page shows. The rest of the HTML has every text of the panel, for its script
  const main = (body: string) => body.slice(body.indexOf('<main'), body.indexOf('</main>'));

  before(async () => {
    key = await newKey();
    const jwk = { ...(await crypto.subtle.exportKey('jwk', key.publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
    supabase = createServer(async (request, response) => {
      const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
      if (request.url === '/auth/v1/.well-known/jwks.json') {
        answer(200, { keys: [jwk] });
      } else if (!request.url?.startsWith('/auth/')) {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
        }
        asked.push({ url: request.url!, body, apikey: request.headers.apikey, authorization: request.headers.authorization, prefer: request.headers.prefer });
        if (fault === 'drop') {
          request.socket.destroy();
        } else if (fault === 'null') {
          answer(200, null, { 'content-range': '*/0' });
        } else if (!request.url!.startsWith('/rest/v1/contact_messages?')) {
          answer(200, [], { 'content-range': '*/0' });
        } else if (fault !== 'hang') {
          const range = rows?.length ? `0-${rows.length - 1}` : '*';
          answer(rows ? 200 : 500, rows ?? { code: 'XX000', message: 'a raw error of the database' }, rows ? { 'content-range': `${range}/${total ?? rows.length}` } : {});
        }
      } else if (request.url === '/auth/v1/token?grant_type=refresh_token') {
        renewals++;
        if (refresh) {
          answer(200, await refresh());
        } else {
          answer(refusal.status, refusal.body);
        }
      } else {
        users += request.url === '/auth/v1/user' ? 1 : 0;
        if (user !== 'hang') {
          answer(user.status, user.body);
        }
      }
    });
    // As in built-site.ts: it never closes a connection that the site may be about to use
    supabase.keepAliveTimeout = 0;
    await new Promise<void>((done) => supabase.listen(0, '127.0.0.1', done));

    ({ base: BASE, env, end } = await startBuiltSite(`http://127.0.0.1:${(supabase.address() as AddressInfo).port}`));
  });

  after(async () => {
    await end?.();
    // The read left hanging keeps its connection open
    supabase?.closeAllConnections();
    supabase?.close();
  });

  beforeEach(() => {
    rows = [ROW];
    total = undefined;
    fault = undefined;
    refresh = undefined;
    refusal = { status: 400, body: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' } };
    renewals = 0;
    user = { status: 401, body: { code: 'bad_jwt', message: 'invalid JWT' } };
    users = 0;
    asked = [];
  });

  it('writes what the visitor wrote as text, never as HTML or a link', async () => {
    const { status, body } = await page(await owner());
    assert.equal(status, 200);
    assert.ok(body.includes('&lt;img src=x onerror=alert(1)&gt; see https://example.com/x'));
    assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(body.includes('&quot;&gt;&lt;b&gt;Ana&lt;/b&gt;'));
    for (const raw of [HTML, '<script>alert(1)', '"><b>Ana', 'href="https://example.com']) {
      assert.ok(!body.includes(raw), raw);
    }
  });

  it('links each address of the email to an answer, and nothing else', async () => {
    const link = (address: string) => `href="mailto:${address}?subject=Re%3A%20%3Cscript%3Ealert(1)%3C%2Fscript%3E"`;
    assert.ok((await page(await owner())).body.includes(link('ana@example.com')));
    rows = [{ ...ROW, email: 'ana@example.com,eve@example.com; javascript:alert(1)' }];
    const { body } = await page(await owner());
    assert.ok(body.includes(link('ana@example.com')));
    assert.ok(body.includes(link('eve@example.com')));
    assert.equal(body.match(/href="mailto:/g)!.length, 2);
    assert.ok(!body.includes('href="javascript:'));
    // Separated as they were written
    assert.match(body, /<\/a>,(<!-- -->)?<a [^>]*>eve@example\.com<\/a>;/);
    assert.ok(body.includes('javascript:alert(1)'));
  });

  it('gives the figures what the server knows: the total, and whether some are left out', async () => {
    total = 9;
    assert.match((await page(await owner())).body, /id="stats" data-total="9" data-more="true"/);
    total = '*';
    assert.match((await page(await owner())).body, /id="stats"><\/section>/);
    rows = [];
    total = 0;
    assert.match((await page(await owner())).body, /id="stats" data-total="0"><\/section>/);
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
    // This alone keeps it out of every cache. It cannot say `Vary: Cookie` too, as the redirect and
    // /p/menu/ do: Next writes the Vary of every page itself, over what the proxy or next.config set,
    // and a page has no way to set a header
    assert.match(cache!, /private/);
    assert.match(cache!, /no-store/);
    assert.match(body, /<meta name="robots" content="noindex, nofollow"/);
  });

  // A browser may keep the document for Back even so: the page empties it, and asks the server again
  it('goes empty when it is left, and is loaded again if the browser brings it back', async () => {
    const { body } = await page(await owner());
    const script = body.match(/<script>([^<]*pagehide[^<]*)<\/script>/)![1];
    assert.ok(body.indexOf(script) < body.indexOf('<main'), 'before the messages');
    const listeners: Record<string, (event: { persisted: boolean }) => void> = {};
    let [emptied, reloads] = [0, 0];
    new Function('window', 'document', 'location', script)(
      { addEventListener: (type: string, listener: () => void) => (listeners[type] = listener) },
      { body: { replaceChildren: () => emptied++ } },
      { reload: () => reloads++ },
    );
    listeners.pageshow({ persisted: false });
    assert.deepEqual([emptied, reloads], [0, 0], 'the first time it is only shown');
    listeners.pagehide({ persisted: true });
    assert.deepEqual([emptied, reloads], [1, 0]);
    listeners.pageshow({ persisted: true });
    assert.deepEqual([emptied, reloads], [1, 1]);
  });

  it('keeps its heading for screen readers only', async () => {
    const { body } = await page(await owner());
    assert.match(body, /<h1 class="sr-only" data-i18n="messages\.title">Contact messages<\/h1>/);
  });

  // Each text is written once, in messages-strings.ts. This is what arrives, before any script
  it('says each text as the list has it', async () => {
    const said = new Set<string>();
    const statuses = ['sent', 'pending', 'failed'].map((status) => ({ ...ROW, id: status, status }));
    for (const answer of [statuses, [], null]) {
      rows = answer;
      for (const [, key, text] of main((await page(await owner())).body).matchAll(/ data-i18n="([^"]+)"[^>]*>([^<]*)</g)) {
        assert.equal(text, MESSAGES_STRINGS.en[key as keyof typeof MESSAGES_STRINGS.en], key);
        said.add(key);
      }
    }
    for (const key of ['title', 'status.sent', 'status.pending', 'status.failed', 'showMore', 'all', 'perWeek', 'clear', 'empty', 'loadError']) {
      assert.ok(said.has(`messages.${key}`), key);
    }
  });

  it('has in each filter the text and the colour of what it leaves', async () => {
    const body = main((await page(await owner())).body);
    const filters = (id: string) => {
      const group = body.slice(body.indexOf(`id="${id}"`)).split('</div>')[0];
      return [...group.matchAll(/<button[^>]* data-value="([^"]*)"[\s\S]*?<\/button>/g)]
        .map(([button, value]) => [value, button.match(/ data-i18n="([^"]+)"/)![1], button.match(/class="dot (\w+)"/)?.[1]]);
    };
    assert.deepEqual(filters('status'), [['', 'messages.all', undefined], ['sent', 'messages.sent', 'ok'], ['pending', 'messages.pending', 'warn'], ['failed', 'messages.failed', 'bad']]);
    assert.deepEqual(filters('period'), [['', 'messages.allTime', undefined], ['7', 'messages.days7', undefined], ['30', 'messages.days30', undefined], ['year', 'messages.thisYear', undefined]]);
  });

  it('names its groups and its search with texts of the list', async () => {
    const body = main((await page(await owner())).body);
    const keys = [...body.matchAll(/<\w+[^>]* id="(\w+)"[^>]* data-i18n-(?:label|placeholder)="[^>]*>/g)]
      .map(([tag, id]) => [id, ...[...tag.matchAll(/ data-i18n-(label|placeholder)="([^"]+)"/g)].map(([, where, key]) => `${where}: ${key}`)]);
    assert.deepEqual(keys, [['status', 'label: messages.state'], ['period', 'label: messages.period'], ['search', 'placeholder: messages.search', 'label: messages.search']]);
  });

  it('marks each message with the colour and the text of its status, and one it does not know with its name alone', async () => {
    // Every object has a «constructor»: it is no status either
    rows = ['sent', 'pending', 'failed', 'bounced', 'constructor'].map((status) => ({ ...ROW, id: status, status }));
    const tags = [...main((await page(await owner())).body).matchAll(/<span class="tag"><span class="dot (\w*)"><\/span><span( data-i18n="[^"]+")?>([^<]*)</g)];
    assert.deepEqual(tags.map(([, dot, key, text]) => [dot, key?.match(/"(.+)"/)![1], text]), [
      ['ok', 'messages.status.sent', 'Email sent'],
      ['warn', 'messages.status.pending', 'Email pending'],
      ['bad', 'messages.status.failed', 'Email failed'],
      ['', undefined, 'bounced'],
      ['', undefined, 'constructor'],
    ]);
  });

  it('shows an answer with no list as a failed read', async () => {
    fault = 'null';
    const { status, body } = await page(await owner());
    assert.equal(status, 200);
    assert.ok(main(body).includes('The messages could not be loaded.'));
  });

  it('has its own empty state', async () => {
    rows = [];
    const { body } = await page(await owner());
    assert.ok(main(body).includes('No messages to show. If you expected some, sign in again.'));
    assert.ok(!main(body).includes('could not be loaded'));
  });

  it('shows a failed read as an error, not as an empty list or the raw error', async () => {
    rows = null;
    const { status, body } = await page(await owner());
    assert.equal(status, 200);
    assert.ok(main(body).includes('The messages could not be loaded.'));
    assert.ok(!main(body).includes('No messages to show.'));
    assert.ok(!body.includes('a raw error of the database'));
  });

  const login = () => `https://moilolon.com/login?next=${encodeURIComponent(`${BASE}/p/messages/`)}`;

  it('without a session, goes to the sign-in with this page as next', async () => {
    const { status, location } = await page();
    assert.equal(status, 307);
    assert.equal(location, login());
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
    assert.equal(location, login());
    assert.ok(!body.includes('ana@example.com'));
    assert.equal(asked.length, 0);
  });

  // The redirect of the page has a body, with the addresses of its scripts: the proxy gives none
  it('says nothing of a panel to whoever it sends away', async () => {
    for (const { path, roles } of PANELS) {
      const others = ['viewer', ...ROLE_NAMES.filter((role) => !roles.includes(role))];
      for (const visitor of [undefined, ...await Promise.all(others.map((role) => sign(key, { user_role: role }))), await sign(await newKey(), { user_role: roles[0] })]) {
        const { status, body, cache, vary, location } = await page(visitor, path);
        assert.equal(status, 307, path);
        assert.equal(body, location, '`next start` puts in the body the address it sends to');
        assert.match(cache!, /no-store/);
        assert.match(vary!, /cookie/i);
      }
    }
    assert.ok((await page(await owner())).body.includes('<title>Messages · Dashboards</title>'));
  });

  // An address with no panel only says so to a role that may enter all of them: any other gets the same
  // as at a panel that is not theirs. One under a panel is of that panel
  it('sends away from an address with no panel as from any private one, but for who may enter them all', async () => {
    const viewer = await sign(key, { user_role: 'viewer' });
    for (const path of ['/p/', '/p/nothing/', '/p/messages/more/']) {
      const nobody = await page(undefined, path);
      assert.equal(nobody.location, `https://moilolon.com/login?next=${encodeURIComponent(BASE + path)}`);
      const other = await page(viewer, path);
      assert.equal(other.location, 'https://moilolon.com/no-access');
      assert.deepEqual([nobody.body, other.body], [nobody.location, other.location]);
      for (const role of ROLE_NAMES) {
        const status = mayEnter(role, path) ? 404 : 307;
        assert.equal((await page(await sign(key, { user_role: role }), path)).status, status, `${path} as ${role}`);
      }
    }
  });

  it('answers at its address of before as at any unknown one', async () => {
    const [old, unknown] = [await page(undefined, '/messages/'), await page(undefined, '/nothing/')];
    assert.equal(old.status, 404);
    assert.deepEqual(old, unknown);
  });

  it('writes the owner\'s menu with its entry marked, for the first paint', async () => {
    const { body } = await page(await owner());
    const script = body.match(/<script id="private-menu" data-path="\/p\/messages\/">([\s\S]*?)<\/script>/)![1];
    assert.ok(body.indexOf(script) < body.indexOf('<main'));
    assert.match(body, /<link rel="expect" href="#private-menu" blocking="render"\/>/);
    const entries = { innerHTML: '', dataset: {} as Record<string, string> };
    new Function('document', script)({ getElementById: () => entries });
    assert.match(entries.innerHTML, /Portfolio<\/span><\/div><a class="item current" href="\/p\/messages\/" aria-current="page">/);
    assert.deepEqual(JSON.parse(entries.dataset.painted), menuOf(['owner']));
    assert.deepEqual([entries.dataset.role, JSON.parse(entries.dataset.label)], ['owner', labelOf('owner')]);
  });

  // menu.ts compares it with the browser's, to know whether the page is still of whoever is there
  it('says the mark of the session that came with the request, and none without one', async () => {
    const tag = async (marker: string) => {
      const response = await fetch(`${BASE}/p/messages/`, { headers: { cookie: `${cookie(await owner())}${marker}` } });
      return (await response.text()).match(/<script id="private-menu"[^>]*>/)![0];
    };
    assert.match(await tag('; moilolon-session=a1'), / data-mark="a1"/);
    assert.match(await tag('; moilolon-session=1; moilolon-lang=es'), / data-mark="1"/);
    assert.doesNotMatch(await tag(''), /data-mark/);
    assert.doesNotMatch(await (await fetch(`${BASE}/`, { headers: { cookie: 'moilolon-session=a1' } })).text(), /data-mark/, 'a public page says none');
  });

  // The rest of the site asks for the private entries here
  describe('/p/menu/', () => {
    const ask = async (session?: string, expired = false) => {
      const response = await fetch(BASE + '/p/menu/', { headers: session ? { cookie: cookie(session, expired) } : {} });
      return { status: response.status, cache: response.headers.get('cache-control'), vary: response.headers.get('vary'), cookies: response.headers.getSetCookie(), body: await response.text() };
    };

    it('gives the owner their whole menu', async () => {
      const { status, body } = await ask(await owner());
      assert.equal(status, 200);
      assert.deepEqual(JSON.parse(body), { role: 'owner', label: { en: 'Owner', es: 'Propietario' }, menu: menuOf(['owner']) });
    });

    it('says nothing of it to anybody else, but the role they have', async () => {
      // The site has a name only for its own roles: `constructor` is one of none
      for (const [visitor, status, body] of [
        [undefined, 401, '{"menu":null}'],
        [await sign(await newKey(), { user_role: 'owner' }), 401, '{"menu":null}'],
        [await sign(key, { user_role: 'viewer' }), 403, '{"role":"viewer","label":null,"menu":null}'],
        [await sign(key, { user_role: 'constructor' }), 403, '{"role":"constructor","label":null,"menu":null}'],
        [await sign(key, {}), 403, '{"role":null,"label":null,"menu":null}'],
      ] as const) {
        const answer = await ask(visitor);
        assert.equal(answer.status, status);
        assert.equal(answer.body, body);
      }
    });

    it('is kept by no cache, whoever asks', async () => {
      for (const visitor of [undefined, await owner(), await sign(key, { user_role: 'viewer' })]) {
        const { cache, vary } = await ask(visitor);
        assert.match(cache!, /private/);
        assert.match(cache!, /no-store/);
        assert.match(vary!, /cookie/i);
      }
    });

    it('renews an expired token first', async () => {
      const renewed = await sign(key, { user_role: 'owner', renewed: true });
      refresh = async () => ({ ...session(renewed), refresh_token: 'next' });
      const { status, cookies } = await ask(await expiredToken(), true);
      assert.equal(status, 200);
      assert.ok(cookies.some((c) => c.startsWith('sb-127-auth-token=base64-')));
    });
  });

  const expiredToken = () => sign(key, { user_role: 'owner', exp: Math.floor(Date.now() / 1000) - 60 });

  it('renews an expired token before reading', async () => {
    const renewed = await sign(key, { user_role: 'owner', renewed: true });
    refresh = async () => ({ ...session(renewed), refresh_token: 'next' });
    const { status, body, cookies } = await page(await expiredToken(), '/p/messages/', true);
    assert.equal(status, 200);
    assert.ok(body.includes('ana@example.com'));
    assert.equal(asked[0].authorization, `Bearer ${renewed}`);
    assert.ok(cookies.some((c) => c.startsWith('sb-127-auth-token=base64-') && /httponly/i.test(c)));
  });

  it('treats an expired token that cannot be renewed as no session', async () => {
    const { status, location, body } = await page(await expiredToken(), '/p/messages/', true);
    assert.equal(status, 307);
    assert.equal(location, login());
    assert.ok(!body.includes('ana@example.com'));
    assert.equal(asked.length, 0);
  });

  // The proxy tells the page and /p/menu/ of it in a header of the request, for them not to ask again. That
  // header has a hash of the session: the browser gets it in no answer, nor in the redirect of the proxy
  it('asks once for a renewal that is refused, and says nothing of it to the browser', async () => {
    const refusals = [
      { status: 500, body: { code: 'unexpected_failure', message: 'an error of Supabase' } },
      { status: 403, body: { code: 'hook_refused', message: 'an error of a hook' } },
    ];
    for (const { status, body } of refusals) {
      refusal = { status, body };
      for (const [path, left, expected] of [
        ...PANELS.flatMap((panel) => [[panel.path, 60, 200], [panel.path, -60, 307]] as const),
        ['/p/menu/', 60, 200],
        ['/p/menu/', -60, 401],
      ] as const) {
        const what = `${path}, ${status}, ${left} s left`;
        const exp = Math.floor(Date.now() / 1000) + left;
        const [role] = PANELS.find((panel) => panel.path === path)?.roles ?? PANELS[0].roles;
        // The package only tells of a session that has an id
        const token = await sign(key, { user_role: role, exp, session_id: '22222222-2222-4222-8222-222222222222' });
        renewals = 0;
        const response = await fetch(BASE + path, { redirect: 'manual', headers: { cookie: `sb-127-auth-token=base64-${b64({ ...session(token), expires_at: exp })}` } });
        const text = await response.text();
        assert.equal(response.status, expected, what);
        assert.equal(renewals, 1, what);
        // The session is not over: its cookie stays
        assert.deepEqual(response.headers.getSetCookie(), [], what);
        assert.doesNotMatch(`${JSON.stringify([...response.headers])}${text}`, /x-moilolon-auth|x-middleware-request/, what);
      }
    }
  });

  // The package says who is visiting by an older copy of the session when Supabase refuses the renewal of the newest
  // one for no reason of the session. No client has a session then, so the read goes with the key alone
  it('lets the owner in on an older copy of the session, with no token for the read, unless it is over', async () => {
    const now = Math.floor(Date.now() / 1000);
    const copy = (iat: number, exp: number) => sign(key, { user_role: 'owner', session_id: '22222222-2222-4222-8222-222222222222', iat: now + iat, exp: now + exp });
    const [newest, older] = [await copy(-400, -30), await copy(-3000, 60)];
    const visit = async () => {
      const response = await fetch(`${BASE}/p/messages/`, { redirect: 'manual', headers: { cookie: `sb-127-auth-token=base64-${b64({ ...session(newest), expires_at: now - 30 })}; sb-127-auth-token-kept-0123456789abcdef=${older}.before` } });
      return { status: response.status, location: response.headers.get('location'), cache: response.headers.get('cache-control') };
    };
    // The signing keys have to be in the process by then: a visit before leaves them
    await page(await owner());
    asked = [];
    refusal = { status: 500, body: { code: 'unexpected_failure', message: 'an error of Supabase' } };
    const { status, cache } = await visit();
    assert.equal(status, 200);
    assert.match(cache!, /private.*no-store/);
    assert.deepEqual(asked.map(({ authorization }) => authorization), ['Bearer sb_publishable_test']);
    asked = [];
    refusal = { status: 400, body: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' } };
    assert.equal((await visit()).location, login());
    assert.equal(asked.length, 0);
  });

  // A sign-out of this browser noted the session as ended, and the copy read first has run out: Supabase is asked
  // about the other copy, which has a token still good, before it says who is visiting
  it('asks Supabase about another copy of a signed-out session before it lets the owner in by it', async () => {
    const now = Math.floor(Date.now() / 1000);
    const id = '33333333-3333-4333-8333-333333333333';
    const copy = (iat: number, exp: number) => sign(key, { user_role: 'owner', session_id: id, iat: now + iat, exp: now + exp });
    const [newest, older] = [await copy(-400, -30), await copy(-3000, 600)];
    const headers = { cookie: `sb-127-auth-token-signed-out=${id}; sb-127-auth-token=base64-${b64({ ...session(newest), expires_at: now - 30 })}; sb-127-auth-token-kept-0123456789abcdef=${older}.before` };
    const visit = async (path: string) => {
      users = 0;
      asked = [];
      const start = Date.now();
      const response = await fetch(BASE + path, { redirect: 'manual', headers });
      await response.text();
      return { status: response.status, location: response.headers.get('location'), cookies: response.headers.getSetCookie(), users, took: Date.now() - start };
    };
    const signIn = `https://moilolon.com/login?next=${encodeURIComponent(`${BASE}/p/messages/`)}`;
    // The signing keys have to be in the process by then: a visit before leaves them
    await page(await owner());

    user = { status: 200, body: { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' } };
    const [shown, menu] = [await visit('/p/messages/'), await visit('/p/menu/')];
    assert.deepEqual([shown.status, shown.users, menu.status, menu.users], [200, 5, 200, 2]);

    for (const answer of [
      { status: 403, body: { code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' } },
      { status: 500, body: { code: 'unexpected_failure', message: 'an error of Supabase' } },
      { status: 429, body: { code: 'over_request_rate_limit', message: 'too many requests' } },
      'hang',
    ] as const) {
      user = answer;
      const what = answer === 'hang' ? answer : String(answer.status);
      const [away, none] = [await visit('/p/messages/'), await visit('/p/menu/')];
      assert.deepEqual([away.status, away.location, none.status], [307, signIn, 401], what);
      assert.deepEqual(asked, [], what);
      // Only a session that Supabase says is over loses its cookies
      const over = answer !== 'hang' && answer.status === 403;
      assert.equal(away.cookies.some((c) => c.startsWith('sb-127-auth-token=;')), over, what);
      if (!over) {
        assert.deepEqual([...away.cookies, ...none.cookies], [], what);
      }
      // The package gives Supabase 5 seconds
      if (answer === 'hang') {
        assert.ok(away.took >= 4500 && none.took >= 4500, `${away.took} ms, ${none.took} ms`);
      }
    }
  });

  // The tests above go through the proxy, which sends away whoever is not the owner before the page
  // runs. Here the built page answers by itself, as if the proxy let everybody through: its own gate
  // is what has to stop them (rule 1 of docs/plan.md)
  for (const { path, roles } of PANELS) describe(`${path} alone, without the proxy`, () => {
    let address: string;
    let endAlone: (() => Promise<void>) | undefined;

    before(async () => {
      ({ address, end: endAlone } = await startPageAlone(path, env));
    });

    after(() => endAlone?.());

    const visit = async (token?: string, expired = false) => {
      const response = await fetch(address, { redirect: 'manual', headers: token ? { cookie: cookie(token, expired) } : {} });
      return { status: response.status, location: response.headers.get('location'), body: await response.text() };
    };
    const isSentTo = async (location: string, token?: string, expired = false) => {
      const answer = await visit(token, expired);
      assert.equal(answer.status, 307);
      assert.equal(answer.location, location);
      for (const secret of ['ana@example.com', '<main', 'private-menu', ...TABLES]) {
        assert.ok(!answer.body.includes(secret), secret);
      }
      assert.deepEqual(PRIVATE_SAYINGS.filter((text) => saysText(answer.body, text)), []);
      assert.deepEqual(asked, [], 'no table is read');
    };
    // Only the proxy tells the page which address was asked for: without it there is no ?next=
    const LOGIN = 'https://moilolon.com/login';

    it('lets its roles in', async () => {
      for (const role of roles) {
        asked = [];
        const { status, body } = await visit(await sign(key, { user_role: role }));
        assert.equal(status, 200, role);
        assert.ok(body.includes('<main'));
        // What the page writes of the menu is the menu of the role that entered
        const written = [...body.matchAll(/<script id="private-menu" data-path="([^"]*)"[^>]*>([\s\S]*?)<\/script>/g)].map(([, of, script]) => [of, script]);
        assert.deepEqual(written, [[path, privateMenuScript(path, role)]]);
        const seen = menuOf([role])!.flatMap((group) => group.entries.map((entry) => entry.path));
        for (const other of PANELS.filter((panel) => !seen.includes(panel.path))) {
          assert.ok(!readings(body).includes(other.path) && ![other.icon, other.title.en, other.title.es].some((text) => !isPublic(text) && saysText(body, text)), `${path} names ${other.path}`);
        }
        if (path === MESSAGES_PATH) {
          assert.ok(body.includes('ana@example.com'));
          assert.equal(asked.length, 1);
        }
        // What the panel reads has a name that is looked for in what is public
        for (const { url } of asked) {
          assert.ok(TABLES.some((table) => new RegExp(`^/rest/v1/(rpc/)?${table}\\b`).test(url)), url);
        }
        // The messages are for the owner alone: no panel that somebody else enters asks for them
        assert.ok(!asksFor('contact_messages') || roles.join() === 'owner', `${path} reads the messages`);
      }
    });

    it('sends to the sign-in without a session', () => isSentTo(LOGIN));

    it('sends to «no access» with another role or none', async () => {
      for (const role of ['viewer', ...ROLE_NAMES.filter((other) => !roles.includes(other))]) {
        await isSentTo('https://moilolon.com/no-access', await sign(key, { user_role: role }));
      }
      await isSentTo('https://moilolon.com/no-access', await sign(key, {}));
    });

    it('sends to the sign-in with a forged signature', async () => isSentTo(LOGIN, await sign(await newKey(), { user_role: roles[0] })));

    it('sends to the sign-in with an expired token', async () => {
      await isSentTo(LOGIN, await expiredToken(), true);
      // Also when the cookie says that it has not expired
      await isSentTo(LOGIN, await expiredToken());
    });
  });

  it('asks for the newest ones only, and says when there are more', async () => {
    total = 1234;
    const { body } = await page(await owner());
    assert.match(asked[0].url, /[?&]limit=200(&|$)/);
    assert.equal(asked[0].prefer, 'count=exact');
    assert.ok(main(body).includes('Showing the latest 1 of 1234 messages.'));
    total = undefined;
    assert.ok(!main((await page(await owner())).body).includes('Showing the latest'));
  });

  it('says so without a total when a full list comes with no count', async () => {
    total = '*';
    rows = Array.from({ length: 200 }, (_, i) => ({ ...ROW, id: String(i) }));
    const { body } = await page(await owner());
    assert.ok(main(body).includes('Showing the latest 200 messages.'));
    assert.ok(!body.includes('of NaN'));
    rows = [ROW];
    assert.ok(!main((await page(await owner())).body).includes('Showing the latest'));
  });

  for (const [name, kind] of [['a Supabase that never answers', 'hang'], ['a dropped connection', 'drop']] as const) {
    // The page's deadline ends these reads: the one that hangs would never end without it, and the
    // library retries the dropped one for about 7 s before giving up by itself. How long it takes on
    // a busy machine is not asserted: the timeout of the test only catches a read that never ends
    it(`ends in the error state on ${name}`, { timeout: 60000 }, async () => {
      fault = kind;
      const { status, body } = await page(await owner());
      assert.equal(status, 200);
      assert.ok(main(body).includes('The messages could not be loaded.'));
    });
  }

  // The panel is translated in the browser: the script of the page, on the texts the server wrote
  for (const [lang, expected] of [
    ['en', { title: 'Contact messages', status: 'Email sent', more: 'Showing the latest 1 of 9 messages.', latest: 'Showing the latest 200 messages.', tab: 'Messages · Dashboards', date: /20 Dec 2026/ }],
    ['es', { title: 'Mensajes de contacto', status: 'Aviso enviado', more: 'Se muestran los 1 mensajes más recientes de 9.', latest: 'Se muestran los 200 mensajes más recientes.', tab: 'Mensajes · Dashboards', date: /20 dic 2026/ }],
  ] as const) {
    it(`puts the panel in the visitor's language (${lang})`, async () => {
      total = 9;
      const { body } = await page(await owner());
      const texts = [...body.matchAll(/data-i18n="([^"]+)">([^<]*)</g)].map(([, i18n, textContent]) => ({ dataset: { i18n }, textContent }));
      const note = { dataset: { shown: '1', total: '9' }, textContent: '' };
      const uncounted = { dataset: { shown: '200' }, textContent: '' };
      const time = { dateTime: ROW.created_at, textContent: '' };
      const stats = { dataset: { total: '0' }, innerHTML: '' };
      const found: Record<string, unknown[]> = { '[data-i18n]': texts, '.truncated': [note, uncounted], '.message time': [time] };
      const document = { documentElement: { dataset: {}, lang: '' }, cookie: `moilolon-lang=${lang}`, head: {}, title: '', querySelectorAll: (selector: string) => found[selector] ?? [], getElementById: (id: string) => (id === 'stats' ? stats : null) };
      const globals = { document, navigator: { language: 'en' }, location: { search: '' }, localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null }, MutationObserver: class { observe() {} } };
      const before = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
      try {
        for (const [name, value] of Object.entries(globals)) {
          Object.defineProperty(globalThis, name, { value, configurable: true });
        }
        startMessages(MESSAGES_STRINGS);
      } finally {
        for (const [name, descriptor] of before) {
          if (descriptor) {
            Object.defineProperty(globalThis, name, descriptor);
          } else {
            Reflect.deleteProperty(globalThis, name);
          }
        }
      }
      const text = (i18n: string) => texts.find((el) => el.dataset.i18n === i18n)?.textContent;
      assert.equal(text('messages.title'), expected.title);
      assert.equal(text('messages.status.sent'), expected.status);
      assert.equal(note.textContent, expected.more);
      assert.equal(uncounted.textContent, expected.latest);
      assert.equal(document.title, expected.tab);
      assert.match(time.textContent, expected.date);
      // With no messages, the page has a card that says so: the figures do not say it again beside it
      assert.ok(stats.innerHTML.includes(`<div class="label">${MESSAGES_STRINGS[lang]['messages.last']}</div><div class="value">—</div><div class="detail"></div>`), stats.innerHTML);
      assert.ok(!stats.innerHTML.includes(MESSAGES_STRINGS[lang]['messages.empty']));
    });
  }
});
