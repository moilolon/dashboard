import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { startBuiltSite } from './built-site.ts';
import { MESSAGES_PATH, PRIVATE_MENU } from './private-menu.ts';
import { assertNone, list, privateAssets, read, searcher, skip, STATIC } from './private-words.ts';

// The addresses of the old static site keep answering: /index.html and /groceries/index.html give
// the same page as / and /groceries/ (a rewrite, with its query string), and prices.json is served.
// And what anybody gets, without a session, of the files of a private page and of the lists of the site.
// It asks the built site (built-site.ts), so it needs `npm run build` first.
let BASE: string;
let end: (() => Promise<void>) | undefined;

const get = async (path: string) => {
  const response = await fetch(BASE + path, { redirect: 'manual' });
  return { status: response.status, location: response.headers.get('location'), body: await response.text() };
};

describe('the old addresses', { skip }, () => {
  before(async () => {
    // The private page needs a Supabase to answer, though without a session it never reaches it
    ({ base: BASE, end } = await startBuiltSite('http://127.0.0.1:9'));
  });

  after(() => end?.());

  it('are not asked of another program that has the port of the site', async () => {
    let asked = 0;
    const other = createServer((request, response) => {
      asked++;
      response.end();
    }).listen(0, 'localhost');
    await once(other, 'listening');
    const { port } = other.address() as AddressInfo;
    try {
      // One that does start is ended, or it would outlive the test
      await assert.rejects(startBuiltSite('http://127.0.0.1:9', port).then((site) => site.end()), /EADDRINUSE/);
      assert.equal(asked, 0);
    } finally {
      other.closeAllConnections();
      other.close();
    }
  });

  for (const [old, current] of [['/index.html', '/'], ['/groceries/index.html', '/groceries/']]) {
    it(`${old} answers 200 with the page of ${current}, without redirecting`, async () => {
      const [a, b] = await Promise.all([get(old), get(current)]);
      assert.equal(a.status, 200);
      assert.equal(a.location, null);
      assert.equal(a.body, b.body);
    });

    it(`${old} keeps its query string`, async () => {
      const response = await get(`${old}?embed=1&lang=es`);
      assert.equal(response.status, 200);
      assert.equal(response.location, null);
    });
  }

  // Going to a panel within the site asks for the page as data, and its gate is the same
  for (const [name, headers] of [['asked for', {}], ['brought beforehand', { 'next-router-prefetch': '1' }]] as const) {
    it(`/p/messages ${name} as data without a session gives no more than the sign-in, and no cache keeps it`, async () => {
      const ask = (address: string) => fetch(address, { redirect: 'manual', headers: { rsc: '1', ...headers } });
      // Next.js may answer first with its own address for the data, on this site
      let response = await ask(`${BASE}/p/messages/`);
      const own = new URL(response.headers.get('location')!, BASE);
      if (own.origin === new URL(BASE).origin) {
        response = await ask(own.href);
      }
      assert.equal(response.status, 307);
      const sent = new URL(response.headers.get('location')!);
      assert.equal(sent.origin + sent.pathname, 'https://moilolon.com/login');
      assert.match(response.headers.get('cache-control')!, /no-store/);
      // `next start` puts in the body the address it sends to, and nothing else
      assert.equal(await response.text(), sent.href);
    });
  }

  const PANELS = PRIVATE_MENU.flatMap((group) => group.entries);

  // CLAUDE.md says so (*Private panels hang from `/p/`*): if this changes on purpose, so does what it says
  for (const { path } of PANELS) {
    it(`the script and the styles of ${path} are served without a session, and hold nothing of it but the name of its entry`, async () => {
      const { inPage } = searcher();
      const files = privateAssets(path);
      assert.ok(files.some((file) => file.endsWith('.js')), 'the page has a script of its own');
      // The name is in the keys of the texts and in a class: without them, nothing has it
      const name = path.split('/').at(-2)!;
      const named = new RegExp(`\\b${name}(?:\\.\\w+)+|\\.${name}\\b`, 'g');
      for (const file of files) {
        const { status, body } = await get(`/_next/static/${file}`);
        assert.equal(status, 200, file);
        assert.equal(body, read(`${STATIC}/${file}`), file);
        assertNone(inPage(body.replace(named, '')), file);
      }
    });
  }

  it('the script of the messages has the name of the entry in the keys of its texts, and its styles in a class', () => {
    const files = privateAssets(MESSAGES_PATH);
    assert.ok(files.some((file) => file.endsWith('.js') && /["'`]messages\.\w+["'`]/.test(read(`${STATIC}/${file}`))));
    assert.ok(files.some((file) => file.endsWith('.css') && /\.messages\b/.test(read(`${STATIC}/${file}`))));
  });

  // Those that Next serves, whatever is in public/, and those that a site may have and this one has not.
  // The ones that Next keeps for its server name every page: they are asked for where they could be served
  // An address with no extension is sent to the same one with a slash (trailingSlash)
  it('no list that anybody can ask for names a private entry, nor a file of its page', async () => {
    const { inPage } = searcher();
    const served = [
      ...list(STATIC).filter((file) => /manifest/i.test(file)).map((file) => `/_next/static/${file}`),
      ...list('public').filter((file) => statSync(`public/${file}`).isFile()).map((file) => `/${file}${/\.[^/]*$/.test(file) ? '' : '/'}`),
    ];
    assert.ok(served.some((address) => address.endsWith('/_buildManifest.js')) && served.includes('/robots.txt'));
    const kept = ['.next', '.next/server'].flatMap((folder) => readdirSync(folder)).filter((file) => /manifest.*\.js(on)?$|\.json$/.test(file));
    assert.ok(kept.includes('routes-manifest.json') && read('.next/routes-manifest.json').includes(MESSAGES_PATH.slice(0, -1)));
    const others = ['/sitemap.xml', '/manifest.webmanifest', '/manifest.json', '/site.webmanifest', ...kept.flatMap((file) => ['/', '/_next/', '/_next/static/'].map((folder) => folder + file))];
    const files = PANELS.flatMap(({ path }) => privateAssets(path)).map((file) => file.split('/').at(-1)!);
    assert.ok(files.length > 0);
    for (const address of [...served, ...others]) {
      const { status, body } = await get(address);
      if (served.includes(address)) {
        assert.equal(status, 200, address);
      }
      assertNone(inPage(body), address);
      assert.deepEqual(files.filter((file) => body.includes(file)), [], `${address} names these files of a private page`);
    }
  });

  it('serves groceries/prices.json', async () => {
    assert.equal((await get('/groceries/prices.json')).status, 200);
  });
});
