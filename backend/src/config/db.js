import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

function resolveDatabaseUrl() {
  const raw = process.env.DATABASE_URL || '';
  if (!raw) return undefined;
  // Allow modest concurrency on Supabase's Transaction Pooler so Promise.all doesn't serialize 1-by-1.
  if (raw.includes('pgbouncer=true') && raw.includes('connection_limit=1')) {
    return raw.replace('connection_limit=1', 'connection_limit=5');
  }
  return raw;
}

export const prisma =
  globalForPrisma.__lokPrisma ||
  new PrismaClient({
    ...(resolveDatabaseUrl() ? { datasources: { db: { url: resolveDatabaseUrl() } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (!globalForPrisma.__lokPrisma) {
  globalForPrisma.__lokPrisma = prisma;
}

export async function checkDatabaseHealth() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
