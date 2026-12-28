import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { startServer } from './built-site.ts';

// How the tests of the built site start it and end it, with small servers in its place: no build is needed.
// A good one writes its address once it listens, as `next start` does
const serve = (answer: string, listening = '') => `
  const server = require('node:http').createServer((request, response) => { ${answer} });
  server.listen(0, '127.0.0.1', () => { console.log('http://127.0.0.1:' + server.address().port + '/'); ${listening} });
`;
const start = (script: string) => startServer('the server', ['-e', script], process.env, (output) => output.match(/^http\S+(?=\n)/m)?.[0]);

describe('a server started for the tests', () => {
  it('fails at its first answer with an error, with its status and what it wrote', async () => {
    await assert.rejects(start(serve('response.writeHead(500).end(\'broken\'); console.error(\'the cause\');')), ({ message }: Error) => {
      assert.match(message, /^the server answered 500 \(broken\):/);
      assert.match(message, /the cause/);
      return true;
    });
  });

  it('fails when it exits, with the start and the end of what it wrote', async () => {
    await assert.rejects(start('console.log(\'first\' + \'x\'.repeat(50_000) + \'last\'); process.exitCode = 3;'), ({ message }: Error) => {
      assert.match(message, /^the server exited before it answered \(code 3\):\nfirstx+\n\[…\]\nx+last\n$/);
      assert.ok(message.length < 9000);
      return true;
    });
  });

  it('is not taken for another program that answers in its port', async () => {
    let asked = 0;
    const other = createServer((socket) => {
      asked++;
      socket.end('HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n');
    }).listen(0, '127.0.0.1');
    await once(other, 'listening');
    const { port } = other.address() as AddressInfo;
    try {
      const script = serve('response.end()').replace('listen(0', `listen(${port}`);
      await assert.rejects(start(script), /^Error: the server exited before it answered \(code 1\):[\s\S]*EADDRINUSE/);
      assert.equal(asked, 0);
    } finally {
      other.close();
    }
  });

  // As one with its loop blocked, which cannot handle a signal that asks it to end
  it('is gone once it is ended, even if it is stuck', { timeout: 60_000 }, async () => {
    const { end } = await start(serve('response.end(); setTimeout(() => { for (;;); }, 50);', 'process.on(\'SIGTERM\', () => {});'));
    await new Promise((done) => setTimeout(done, 300));
    await end();
  });
});
