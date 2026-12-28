// For messages.test.ts: serves one page of the build by itself, with nothing before it (no proxy, no
// router), and writes its port. A process of its own, as Next has to be set up before anything else.
//
//   node src/lib/page-alone.ts /p/messages/

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';

const require = createRequire(import.meta.url);
require('next/dist/server/node-environment.js');
const { handler } = require(`../../.next/server/app${process.argv[2]}page.js`);

const server = createServer((request, response) => {
  handler(request, response, { waitUntil: () => {} }).catch((error: Error) => response.writeHead(500).end(error.stack));
});
// As in built-site.ts: it never closes a connection that a test may be about to use
server.keepAliveTimeout = 0;
server.listen(0, '127.0.0.1', () => console.log(`port ${(server.address() as AddressInfo).port}`));
