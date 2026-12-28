// For the tests that ask the built site: starts it (`next start`, so it needs `npm run build` first) on a
// free port, and waits until it answers.

import { spawn } from 'node:child_process';
import { freePort } from './free-port.ts';

// Only one that hangs takes this long: one that exits says so at once. A good one takes 3 s, and over 20
// with two runs of the tests on a busy machine. Windows may also hold up the processes that start while
// others write many files (an install, a build): a good one was seen to need over 60
const LIMIT_SECONDS = 180;
// The server closes a connection that nothing uses for 5 s, and a test held up by a busy machine may ask
// through it just then, which fails. This is longer than any test: the server is killed before
const KEEP_ALIVE_MS = 600_000;

/** The built site with a Supabase at `supabase`: its address, the variables it has and its process, for the test to kill. */
export async function startBuiltSite(supabase: string) {
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SUPABASE_URL: supabase,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    AUTH_ALLOWED_HOSTS: `localhost:${port}`,
    AUTH_COOKIE_DOMAIN: '',
    AUTH_LOGIN_URL: '',
  };
  let failure: string | undefined;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(port), '--keepAliveTimeout', String(KEEP_ALIVE_MS)], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  // The end of what it writes, to say why it failed. Reading it also keeps the pipes from filling
  let output = '';
  for (const stream of [server.stdout, server.stderr]) {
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
  // The first page takes seconds on a busy machine: a request that is not answered in time is asked again
  // with twice as long, as with the same limit for all none may ever be in time
  const deadline = Date.now() + LIMIT_SECONDS * 1000;
  let patience = 1000;
  let last: unknown;
  while (!failure && Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/`, { signal: AbortSignal.timeout(Math.min(patience, Math.max(deadline - Date.now(), 1))) });
      if (response.ok) {
        return { base, env, server };
      }
      last = response.status;
    } catch (error) {
      // Not listening yet, or not in time
      last = (error as Error).cause ?? error;
      if ((error as Error).name === 'TimeoutError') {
        patience *= 2;
      }
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  server.kill();
  throw new Error(failure ?? `next start did not answer within ${LIMIT_SECONDS} seconds (the last try: ${last}):\n${output}`);
}
