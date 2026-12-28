// For the tests that ask what `npm run build` made: starts the built site (`next start`), or a page of it
// alone (page-alone.ts), waits until it answers, and ends it.

import { spawn } from 'node:child_process';
import { setDefaultAutoSelectFamily } from 'node:net';
import { freePort } from './free-port.ts';

// Only one that hangs takes this long: one that exits, or that answers with an error, says so at once. A
// good one takes 3 s, and over 20 with two runs of the tests on a busy machine. Windows may also hold up
// the processes that start while others write many files (an install, a build): a good one was seen to
// need over 60
const LIMIT_SECONDS = 180;
// The server closes a connection that nothing uses for 5 s, and a test held up by a busy machine may ask
// through it just then, which fails. This is longer than any test: the server is killed before
const KEEP_ALIVE_MS = 600_000;
// Of what a server writes, how much is kept of the start and of the end, to say why it failed. The cause
// may be at either: the same error can come again and again after it
const KEPT = 4000;
const CUT = '\n[…]\n';

/**
 * Runs `node` with `args` and waits until what it serves answers. `addressIn` finds in its output the
 * address to ask, which it writes once it listens: until then nothing is asked, as another program may
 * have taken its port. `end` ends the process, and is done when it is gone.
 */
export async function startServer(name: string, args: string[], env: NodeJS.ProcessEnv, addressIn: (output: string) => string | undefined) {
  const server = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let failure: string | undefined;
  // Reading it also keeps the pipes from filling
  let output = '';
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8').on('data', (chunk) => {
      output += chunk;
      if (output.length > 2 * KEPT + CUT.length) {
        output = output.slice(0, KEPT) + CUT + output.slice(-KEPT);
      }
    });
  }
  const gone = new AbortController();
  const closed = new Promise<void>((done) => {
    const close = (why: string) => {
      failure ??= why;
      gone.abort();
      done();
    };
    server.on('error', (error) => close(`${name} could not be spawned: ${error.message}`));
    // 'close' and not 'exit': by then all its output has been read
    server.on('close', (code, signal) => close(`${name} exited before it answered (code ${code}${signal ? `, signal ${signal}` : ''})`));
  });
  // Next handles SIGTERM itself, so one that is stuck would stay. Nothing can handle this one, and on
  // Windows every signal ends the process at once
  const kill = () => server.kill('SIGKILL');
  // For a run that ends before its tests do
  process.once('exit', kill);
  const end = async () => {
    kill();
    await closed;
    process.off('exit', kill);
  };

  // The first page takes seconds on a busy machine: a request that is not answered in time is asked again
  // with twice as long, as with the same limit for all none may ever be in time
  const deadline = Date.now() + LIMIT_SECONDS * 1000;
  let patience = 1000;
  let last = 'it did not write its address';
  while (!failure && Date.now() < deadline) {
    const address = addressIn(output);
    if (address) {
      const limit = Math.min(patience, Math.max(deadline - Date.now(), 1));
      try {
        const response = await fetch(address, { redirect: 'manual', signal: AbortSignal.any([gone.signal, AbortSignal.timeout(limit)]) });
        const body = await response.text();
        if (response.status < 400) {
          return { end };
        }
        // Asking again does not mend what the build lacks
        failure ??= `${name} answered ${response.status} (${body.slice(0, 1000)})`;
      } catch (error) {
        const { name: kind, cause = error } = error as Error;
        last = (cause as NodeJS.ErrnoException).code?.toString() ?? String(cause);
        if (kind === 'TimeoutError') {
          last = `no answer in ${(limit / 1000).toFixed(1)} s`;
          patience *= 2;
        }
      }
    }
    // Also after an error, which it may write once it has answered
    await Promise.race([closed, new Promise((done) => setTimeout(done, 200))]);
  }
  failure ??= `${name} did not answer within ${LIMIT_SECONDS} seconds (the last try: ${last})`;
  await end();
  throw new Error(`${failure}:\n${output}`);
}

/**
 * The built site with a Supabase at `supabase`, in `port` or in a free one: its address, the variables it
 * has, and what ends it.
 */
export async function startBuiltSite(supabase: string, port?: number) {
  // localhost may be two addresses, and next start listens only in the first. Node would give it 500 ms and
  // go on to the other, where nothing listens, so a test held up while it connects would fail. This is for
  // every connection of the process that runs the tests
  setDefaultAutoSelectFamily(false);
  port ??= await freePort();
  const base = `http://localhost:${port}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SUPABASE_URL: supabase,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    AUTH_ALLOWED_HOSTS: `localhost:${port}`,
    AUTH_COOKIE_DOMAIN: '',
    AUTH_LOGIN_URL: '',
  };
  // With no --hostname it listens on every address, and Windows lets another program have the same port in
  // one of them, ::1 for example, which then gets what is asked of localhost
  const args = ['node_modules/next/dist/bin/next', 'start', '--hostname', 'localhost', '--port', String(port), '--keepAliveTimeout', String(KEEP_ALIVE_MS)];
  const { end } = await startServer('next start', args, env, (output) => (output.includes(base) ? `${base}/` : undefined));
  return { base, env, end };
}

/** The page of the build at `path` by itself, with the variables in `env`: its address, and what ends it. */
export async function startPageAlone(path: string, env: NodeJS.ProcessEnv) {
  let address = '';
  const { end } = await startServer(`${path} alone`, ['src/lib/page-alone.ts', path], { ...env, NODE_ENV: 'production' }, (output) => {
    const port = output.match(/^port (\d+)\n/m)?.[1];
    address = `http://127.0.0.1:${port}${path}`;
    return port && address;
  });
  return { address, end };
}
