let cachedApp = null;
let loadError = null;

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

export default async function handler(req, res) {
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

  if (!cachedApp && !loadError) {
    try {
      const { createApp } = await import('../backend/src/app.js');
      cachedApp = createApp();
    } catch (err) {
      loadError = err;
      console.error('[VERCEL INIT ERROR]', err);
    }
  }

  if (loadError) {
    return res.status(500).json({
      error: 'Backend failed to initialize on Vercel.',
      detail: loadError.message,
      code: loadError.code || null,
    });
  }

  return cachedApp(req, res);
}
