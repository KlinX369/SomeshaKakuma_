function listenHttpServer(server, port) {
  return new Promise((resolve, reject) => {
    const handleError = (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(new Error(
          `Port ${port} is already in use. Reuse the service already listening there or stop its owning process before starting this backend.`
        ));
        return;
      }

      reject(error);
    };

    server.once('error', handleError);
    server.listen(port, () => {
      server.removeListener('error', handleError);
      resolve();
    });
  });
}

module.exports = listenHttpServer;
