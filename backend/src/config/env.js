import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function toInt(val, fallback) {
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const env = {
  port: toInt(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  encryptionKey: process.env.ENCRYPTION_KEY || '',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || process.env.VERCEL === '1',
  sessionTtlDays: toInt(process.env.SESSION_TTL_DAYS, 7),
  sessionCookieName: 'jarvis_session',
  ai: {
    provider: process.env.AI_PROVIDER || 'openai-compatible',
    baseUrl: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'gpt-4o-mini',
    maxContextMessages: toInt(process.env.AI_MAX_CONTEXT_MESSAGES, 24),
    requestTimeoutMs: toInt(process.env.AI_REQUEST_TIMEOUT_MS, 60000),
  },
  automationServiceUrl: process.env.AUTOMATION_SERVICE_URL || 'http://127.0.0.1:8765',
};

if (!env.encryptionKey && env.isProd && !process.env.VERCEL) {
  throw new Error('ENCRYPTION_KEY must be set in production.');
}
