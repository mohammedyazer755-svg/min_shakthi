import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '@minsakthi/db';
import { AuthService } from '../../apps/server/src/auth/service.js';
import { PostgresTelemetryRepository } from '../../apps/server/src/storage/postgres.js';

const databaseUrl = process.env['AUTH_TEST_DATABASE_URL'];
// Explicit, isolated local database only; never run migrations against an implicit production URL.
describe.skipIf(!databaseUrl)('PostgreSQL device account provisioning', () => {
  const schema = `device_account_test_${crypto.randomBytes(8).toString('hex')}`;
  const siteId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const password = crypto.randomBytes(18).toString('base64');
  const email = 'member@example.test';
  const pendingEmail = 'pending@example.test';
  let pool: pg.Pool;
  let first: PostgresTelemetryRepository;
  let second: PostgresTelemetryRepository;
  let auth: AuthService;
  let other: AuthService;
  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (!['127.0.0.1','localhost','[::1]'].includes(url.hostname)) throw new Error('Account tests require an explicit local database');
    pool = new pg.Pool({ connectionString:url.href });
    await pool.query(`CREATE SCHEMA ${schema}`);
    url.searchParams.set('options',`-c search_path=${schema},public`);
    first = new PostgresTelemetryRepository(url.href); second = new PostgresTelemetryRepository(url.href);
    for (const file of fs.readdirSync('packages/db/migrations').filter(f => f.endsWith('.sql') && f < '0008').sort()) {
      await first.pool.query(fs.readFileSync(path.join('packages/db/migrations',file),'utf8'));
    }
    await first.pool.query('INSERT INTO sites(id,name) VALUES($1,$2)',[siteId,'Device account test']);
    for (const [id,address,role] of [[adminId,'admin@example.test','admin'],[crypto.randomUUID(),email,'viewer']]) {
      await first.pool.query('INSERT INTO users(id,normalized_email,password_hash,display_name) VALUES($1,$2,$3,$4)',[id,address,hashPassword(password),'QA Member']);
      await first.pool.query('INSERT INTO memberships(user_id,site_id,role) VALUES($1,$2,$3)',[id,siteId,role]);
    }
    const pending = await first.pool.query<{ id: string }>(
      'INSERT INTO users(normalized_email,password_hash,display_name,disabled_at) VALUES($1,$2,$3,NOW()) RETURNING id',
      [pendingEmail, hashPassword(password), 'Pending']);
    await first.pool.query('INSERT INTO account_requests(user_id,site_id) VALUES($1,$2)', [pending.rows[0]!.id, siteId]);
    const migration = fs.readFileSync('packages/db/migrations/0008_device_accounts.sql', 'utf8');
    await first.pool.query(migration);
    await first.pool.query(migration);
    auth = new AuthService(first); other = new AuthService(second);
  });
  afterAll(async () => {
    await first?.close(); await second?.close();
    if (pool) { await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await pool.end(); }
  });

  it('preserves pre-migration memberships and leaves pending accounts disabled', async () => {
    const member = await other.login({ email, password });
    expect(member.user).toMatchObject({ siteId, role: 'viewer' });
    expect(member.user.deviceId).toBeUndefined();
    await expect(other.login({ email: pendingEmail, password })).rejects.toThrow('INVALID_CREDENTIALS');
  });

  it('signs in to a new device account from another server instance', async () => {
    const admin = await auth.login({ username: 'admin@example.test', password });
    const actor = (await auth.verifyAccessToken(admin.accessToken))!;
    const account = { username: 'customer', password, deviceId: 'meter1', channels: ['channel1', 'channel2'] };
    await auth.createDeviceAccount(account, actor);
    const viewer = await other.login({ username: account.username, password });
    expect(viewer.user).toMatchObject({ siteId, role: 'viewer', deviceId: 'meter1' });
    expect(await second.getDeviceChannels(siteId, 'meter1')).toHaveLength(2);
    await expect(auth.createDeviceAccount(account, actor)).rejects.toThrow('USERNAME_EXISTS');
  });

  it('rolls back the account if a new device has no channels', async () => {
    const admin = await auth.login({ username: 'admin@example.test', password });
    const actor = (await auth.verifyAccessToken(admin.accessToken))!;
    await expect(auth.createDeviceAccount({ username: 'rollback', deviceId: 'missing', password }, actor))
      .rejects.toThrow('CHANNELS_REQUIRED');
    expect(await second.getUserByEmail('rollback')).toBeNull();
  });
});
