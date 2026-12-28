import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { startBuiltSite } from './built-site.ts';

// The addresses of the old static site keep answering: /index.html and /groceries/index.html give
// the same page as / and /groceries/ (a rewrite, with its query string), and prices.json is served.
// It asks the built site (built-site.ts), so it needs `npm run build` first.
let BASE: string;
let end: (() => Promise<void>) | undefined;

const get = async (path: string) => {
  const response = await fetch(BASE + path, { redirect: 'manual' });
  return { status: response.status, location: response.headers.get('location'), body: await response.text() };
};

describe('the old addresses', { skip: existsSync('.next/BUILD_ID') ? false : 'no build in .next: run `npm run build` first' }, () => {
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

  it('serves groceries/prices.json', async () => {
    assert.equal((await get('/groceries/prices.json')).status, 200);
  });
});
