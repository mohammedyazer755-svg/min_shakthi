import { readFileSync } from 'node:fs';
import pg from 'pg';
import { hashPassword } from './seed.js';

async function provisionAdmin() {
  const connectionString = process.env['DATABASE_URL'];
  const username = process.env['ADMIN_USERNAME']?.trim().toLowerCase();
  const requestedSite = process.env['ADMIN_SITE_ID']?.trim();
  if (!connectionString || !username || !/^[a-z0-9][a-z0-9_.@-]{2,254}$/.test(username)) {
    throw new Error('Set DATABASE_URL and a valid ADMIN_USERNAME.');
  }
  if (process.stdin.isTTY) throw new Error('Pass the password via standard input.');
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (password.length < 12 || password.length > 128) throw new Error('Use a password of 12 to 128 characters.');
  const hash = hashPassword(password);
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 10000 });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('minsakthi:admin-provision'))");
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE normalized_email=$1 FOR UPDATE', [username]);
      const user = existing.rows[0];
      if (user) {
        const membership = await client.query<{ role: string; site_id: string }>(
          'SELECT role,site_id FROM memberships WHERE user_id=$1 ORDER BY created_at,site_id LIMIT 1 FOR SHARE', [user.id]);
        if (membership.rows[0]?.role !== 'admin' || (requestedSite && membership.rows[0].site_id !== requestedSite)) {
          throw new Error('This username belongs to another account. Choose a new username.');
        }
        await client.query('UPDATE users SET password_hash=$2,disabled_at=NULL WHERE id=$1', [user.id, hash]);
        await client.query('UPDATE sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL', [user.id]);
      } else {
        const sites = requestedSite
          ? await client.query<{ id: string }>('SELECT id FROM sites WHERE id::text=$1', [requestedSite])
          : await client.query<{ id: string }>('SELECT id FROM sites ORDER BY id LIMIT 2');
        let site = sites.rows.length === 1 ? sites.rows[0]?.id : undefined;
        const initialName = process.env['ADMIN_SITE_NAME']?.trim();
        if (!site && !requestedSite && !sites.rowCount && initialName) {
          const result = await client.query<{ id: string }>('INSERT INTO sites(name) VALUES($1) RETURNING id', [initialName]);
          site = result.rows[0]?.id;
        }
        if (!site) throw new Error('Set ADMIN_SITE_ID for an existing site or ADMIN_SITE_NAME for an empty database.');
        const result = await client.query<{ id: string }>(`INSERT INTO users(normalized_email,password_hash,display_name)
          VALUES($1,$2,'Administrator') RETURNING id`, [username, hash]);
        await client.query("INSERT INTO memberships(user_id,site_id,role) VALUES($1,$2,'admin')", [result.rows[0]!.id, site]);
      }
      await client.query('COMMIT');
      console.log(user ? 'Administrator password reset.' : 'Administrator account created.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

provisionAdmin().catch((error: unknown) => {
  const diagnostic = error instanceof Error && !(error as { code?: string }).code ? error.message : '';
  // Never log raw database errors or configuration.
  const safeMessages = ['Set DATABASE_URL', 'Pass the password', 'Use a password', 'This username', 'Set ADMIN_SITE_ID'];
  console.error(safeMessages.some(prefix => diagnostic.startsWith(prefix)) ? diagnostic : 'Administrator setup failed. Check database connectivity and run migrations first.');
  process.exitCode = 1;
});
