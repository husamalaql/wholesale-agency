import { env } from './config/env.js';
import app from './app.js';

const server = app.listen(env.port, () => {
  console.info(`Wholesale Agency API يعمل على المنفذ ${env.port}`);
});

async function shutdown(signal) {
  console.info(`استلام إشارة الإيقاف: ${signal}`);
  server.close(async () => {
    process.exitCode = 0;
    const { pool } = await import('./database/pool.js');
    await pool.end();
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
