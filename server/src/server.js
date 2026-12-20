import 'dotenv/config';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { attachSockets } from './sockets/index.js';

try {
  const config = readConfig();
  await connectDatabase(config.mongoUri);
  const app = createApp(config);
  const server = createServer(app);
  const io = attachSockets(server, app, config);
  server.listen(config.port, () => console.log(`CodeSync API listening on ${config.port}`));
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
    clearTimeout(deadline);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error('Startup failed:', error.name === 'Error' ? error.message : error.name);
  await mongoose.disconnect();
  process.exitCode = 1;
}
