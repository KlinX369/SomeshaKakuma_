process.env.NODE_ENV = 'development';

const app = require('../server');

app.startServer().catch((error) => {
  console.error(`[Startup] ${error.message}`);
  process.exit(1);
});
