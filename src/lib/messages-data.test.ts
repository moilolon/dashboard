import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { it, mock } from 'node:test';

// The 4 s deadline of the read, on fake timers and a database that never answers. The page runs
// the read inside a request of Next.js: here its cookies are an empty jar.
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'next/headers.js'
    ? { shortCircuit: true, url: 'data:text/javascript,export const cookies = async () => ({ getAll: () => [], set() {} }); export const headers = async () => new Headers();' }
    : next(specifier, context)),
});

it('gives up the read of the messages after 4 seconds', async () => {
  process.env.SUPABASE_URL = 'http://supabase.test';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  mock.timers.enable({ apis: ['setTimeout'] });
  // AbortSignal.timeout has a clock of its own, which the fake timers do not move
  mock.method(AbortSignal, 'timeout', (ms: number) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), ms);
    return controller.signal;
  });
  mock.method(console, 'error', () => {});
  const asked = Promise.withResolvers<void>();
  mock.method(globalThis, 'fetch', (_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    asked.resolve();
  }));

  const { readMessages } = await import('./messages-data.ts');
  let result: unknown = 'still reading';
  const reading = readMessages().then((read) => {
    result = read;
  });
  // Lets whatever is ready to run do so, without any time going by
  const settle = () => new Promise((done) => setImmediate(done));
  await asked.promise;
  mock.timers.tick(3999);
  await settle();
  assert.equal(result, 'still reading');
  mock.timers.tick(1);
  await settle();
  assert.equal(result, null);
  await reading;
});
