import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { getDb } from './database/client.js';
import { runMigrations } from './database/migrate.js';
import { seedDatabase } from './database/seed.js';
import { initSocketHub } from './sockets/socketHub.js';

async function bootstrap() {
  const db = await getDb();
  await runMigrations(db);
  await seedDatabase(db);

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketHub(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`[SecureBank AI] Backend + Socket.IO listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[SecureBank AI] Failed to start server:', err);
  process.exit(1);
});
