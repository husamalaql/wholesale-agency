import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'wholesale-agency'
});

pool.on('error', (error) => {
  console.error('خطأ غير متوقع في اتصال PostgreSQL:', error.message);
});
