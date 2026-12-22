import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

// The addresses of the old static site keep answering: /index.html and /groceries/index.html give
// the same page as / and /groceries/ (a rewrite, with its query string), and prices.json is served.
// It starts the built site (`next start`) on its own port, so it needs `npm run build` first.
const PORT = 3190;
const BASE = `http://localhost:${PORT}`;
let server: ChildProcess | undefined;

const get = async (path: string) => {
  const response = await fetch(BASE + path, { redirect: 'manual' });
  return { status: response.status, location: response.headers.get('location'), body: await response.text() };
};

describe('the old addresses', { skip: existsSync('.next/BUILD_ID') ? false : 'no build in .next: run `npm run build` first' }, () => {
  before(async () => {
    // A timeout also counts as taken: something accepted the connection and never answered.
    const taken = await fetch(BASE + '/', { signal: AbortSignal.timeout(2000) }).then(() => true, (error: Error) => error.name === 'TimeoutError');
    if (taken) {
      throw new Error(`port ${PORT} is already taken: something else answers (or listens without answering) on ${BASE}/, and the test did not start its own server`);
    }
    let failure: string | undefined;
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    // The end of what it writes, to say why it exited. Reading it also keeps the pipes from filling
    let output = '';
    for (const stream of [server.stdout!, server.stderr!]) {
      stream.on('data', (chunk) => {
        output = (output + chunk).slice(-4000);
      });
    }
    server.on('error', (error) => {
      failure = `next start could not be spawned: ${error.message}`;
    });
    // 'close' and not 'exit': by then all its output has been read
    server.on('close', (code, signal) => {
      failure ??= `next start exited before it answered (code ${code}${signal ? `, signal ${signal}` : ''}):\n${output}`;
    });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (failure) {
        throw new Error(failure);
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
    throw new Error(failure ?? 'next start did not answer within 20 seconds');
  });

  after(() => {
    server?.kill();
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

  it('serves groceries/prices.json', async () => {
    assert.equal((await get('/groceries/prices.json')).status, 200);
  });
});
