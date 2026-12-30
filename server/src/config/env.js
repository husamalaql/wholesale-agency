import 'dotenv/config';

const required = ['DATABASE_URL', 'SESSION_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`متغير البيئة المطلوب غير موجود: ${key}`);
  }
}

if (process.env.SESSION_SECRET.length < 32) {
  throw new Error('يجب أن يتكون SESSION_SECRET من 32 محرفاً على الأقل.');
}

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET,
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'
});
