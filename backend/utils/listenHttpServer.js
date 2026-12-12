function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const handleError = (error) => {
      server.removeListener('listening', handleListening);
      reject(error);
    };
    const handleListening = () => {
      server.removeListener('error', handleError);
      resolve(server.address().port);
    };

    server.once('error', handleError);
    server.once('listening', handleListening);
    server.listen(port);
  });
}

async function listenHttpServer(server, preferredPort, { allowFallback = false } = {}) {
  const maxAttempts = allowFallback && preferredPort !== 0 ? 100 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const port = preferredPort === 0 ? 0 : preferredPort + attempt;
    if (port > 65535) break;

    try {
      return await listenOnPort(server, port);
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || !allowFallback || preferredPort === 0) {
        if (error.code === 'EADDRINUSE') {
          throw new Error(
            `Port ${port} is already in use. Reuse the service already listening there or stop its owning process before starting this backend.`
          );
        }
        throw error;
      }
    }
  }

  throw new Error(
    `No available port found between ${preferredPort} and ${Math.min(preferredPort + maxAttempts - 1, 65535)}.`
  );
}

module.exports = listenHttpServer;
