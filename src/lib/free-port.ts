import { createServer, type AddressInfo } from 'node:net';

// A port nothing listens on, for the tests that start the built site: with a fixed one, two runs
// at once talk to each other's server.
export async function freePort() {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}
