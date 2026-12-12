const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const listenHttpServer = require('../utils/listenHttpServer');

test('reports an actionable error when the requested port is already in use', async () => {
  const occupiedServer = http.createServer();
  await new Promise((resolve) => occupiedServer.listen(0, resolve));

  const port = occupiedServer.address().port;
  const server = http.createServer();

  try {
    await assert.rejects(
      listenHttpServer(server, port),
      new RegExp(`Port ${port} is already in use`)
    );
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    await new Promise((resolve, reject) => {
      occupiedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});
