import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { logger } from './lib/logger.js';
import { startRealtime, stopRealtime } from './modules/realtime/realtime.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT}`);
});
// Step 10: Socket.IO shares the same port. A WebSocket starts as a normal HTTP request
// that asks to "upgrade" to a connection that stays open.
startRealtime(server);

// Shut down cleanly when the server stops (Docker sends SIGTERM).
function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  void stopRealtime(); // close open WebSocket connections, or server.close() would wait for them
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
