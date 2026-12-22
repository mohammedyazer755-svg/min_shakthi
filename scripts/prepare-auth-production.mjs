import { pathToFileURL } from 'node:url';
import pg from 'pg';

export function validateProductionAuthConfiguration(env) {
  if (!env.DATABASE_URL?.trim()) throw new Error('DATABASE_URL is required for production authentication.');
}

export async function prepareAuthProduction(env = process.env) {
  if (env.VERCEL_ENV !== 'production') {
    console.log('[AUTH RELEASE] Production preparation skipped outside Vercel production.');
    return;
  }
  validateProductionAuthConfiguration(env);
  const { runMigrations } = await import('../packages/db/dist/migrate.js');
  const connectionString = env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL;
  await runProductionAuthMigrations(connectionString,runMigrations);
}

export async function runProductionAuthMigrations(connectionString, migrationRunner) {
  if (!connectionString) throw new Error('DATABASE_URL is required for production migrations.');
  const runMigrations = migrationRunner ?? (await import('../packages/db/dist/migrate.js')).runMigrations;
  const pool = new pg.Pool({ connectionString,max:1,connectionTimeoutMillis:15000 });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('minsakthi:production:migrations'))");
    const { applied } = await runMigrations(connectionString);
    await client.query('COMMIT');
    console.log(`[AUTH RELEASE] Database ready; ${applied.length} migration(s) applied.`);
  } catch {
    if (client) await client.query('ROLLBACK');
    throw new Error('Production database migration failed. Existing production remains active; inspect database connectivity and migration permissions.');
  } finally { client?.release(); await pool.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  prepareAuthProduction().catch(error => {
    // Validation contains variable names only; provider exceptions are already generic.
    console.error(`[AUTH RELEASE] ${error.message}`);
    process.exitCode = 1;
  });
}
