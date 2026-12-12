const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const listenHttpServer = require('../utils/listenHttpServer');

test('uses the next available port when fallback is enabled', async () => {
  const occupiedServer = http.createServer();
  await new Promise((resolve) => occupiedServer.listen(0, resolve));

  const port = occupiedServer.address().port;
  const server = http.createServer();

  try {
    const selectedPort = await listenHttpServer(server, port, { allowFallback: true });
    assert.ok(selectedPort > port);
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

test('reports an actionable error when fallback is disabled', async () => {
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
    await new Promise((resolve, reject) => {
      occupiedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});
