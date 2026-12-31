import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './database/pool.js';
import { env } from './config/env.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

const app = express();
const PgSession = connectPgSimple(session);
const currentDirectory = dirname(fileURLToPath(import.meta.url));

if (env.nodeEnv === 'production') app.set('trust proxy', 1);

app.use(helmet());
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false, limit: '8kb' }));
app.use(cookieParser());
app.use(session({
  store: new PgSession({
    pool,
    tableName: 'session',
    createTableIfMissing: true,
    pruneSessionInterval: 60 * 15
  }),
  name: 'connect.sid',
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    maxAge: 12 * 60 * 60 * 1000
  }
}));

app.get('/api/health', async (request, response) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);

if (env.nodeEnv === 'production') {
  const clientDirectory = resolve(currentDirectory, '../../dist');
  app.use(express.static(clientDirectory));
  app.get(/.*/, (request, response) => response.sendFile(resolve(clientDirectory, 'index.html')));
}

app.use((error, request, response, next) => {
  console.error('خطأ في الطلب:', error.message);
  if (response.headersSent) return next(error);
  response.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
});

export default app;
