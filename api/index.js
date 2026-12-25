import { createApp } from '../backend/src/app.js';

let cachedApp = null;

function getMissingConfig() {
  const missing = [];
  if (!process.env.DATABASE_URL) {
    missing.push('DATABASE_URL (Supabase PostgreSQL connection string)');
  }
  if (!process.env.ENCRYPTION_KEY) {
    missing.push('ENCRYPTION_KEY (any random 32+ char string)');
  }
  return missing;
}

export default function handler(req, res) {
  const missing = getMissingConfig();
  if (missing.length > 0) {
    return res.status(503).json({
      error: `Missing required environment variables: ${missing.join(', ')}. Add them in Vercel -> Settings -> Environments.`,
    });
  }

  const dbUrl = process.env.DATABASE_URL.trim();
  if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
    return res.status(503).json({
      error:
        'DATABASE_URL must be a Supabase PostgreSQL URI (starting with postgresql://), not a SQLite file path.',
    });
  }

  if (!cachedApp) {
    cachedApp = createApp();
  }

  return cachedApp(req, res);
}
