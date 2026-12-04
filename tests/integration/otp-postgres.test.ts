import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '@minsakthi/db';
import { AuthService } from '../../apps/server/src/auth/service.js';
import { PostgresTelemetryRepository } from '../../apps/server/src/storage/postgres.js';
import { runProductionAuthMigrations } from '../../scripts/prepare-auth-production.mjs';

const databaseUrl = process.env['OTP_TEST_DATABASE_URL'];
// Explicit, isolated local database only; never run migrations against an implicit production URL.
describe.skipIf(!databaseUrl)('PostgreSQL OTP persistence, locks and approval transactions', () => {
  const schema = `otp_test_${crypto.randomBytes(8).toString('hex')}`;
  const secret = crypto.randomBytes(32).toString('hex');
  const siteId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const password = crypto.randomBytes(18).toString('base64');
  const email = 'member@example.test';
  const mailbox = new Map<string,string>();
  const sendEmail = async (destination: string,code: string) => { mailbox.set(destination,code); };
  let pool: pg.Pool;
  let first: PostgresTelemetryRepository;
  let second: PostgresTelemetryRepository;
  let auth: AuthService;
  let other: AuthService;
  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (!['127.0.0.1','localhost','[::1]'].includes(url.hostname)) throw new Error('OTP tests require an explicit local database');
    pool = new pg.Pool({ connectionString:url.href });
    await pool.query(`CREATE SCHEMA ${schema}`);
    url.searchParams.set('options',`-c search_path=${schema},public`);
    first = new PostgresTelemetryRepository(url.href); second = new PostgresTelemetryRepository(url.href);
    for (const file of fs.readdirSync('packages/db/migrations').filter(f => f.endsWith('.sql')).sort()) {
      await first.pool.query(fs.readFileSync(path.join('packages/db/migrations',file),'utf8'));
    }
    await first.pool.query('INSERT INTO sites(id,name) VALUES($1,$2)',[siteId,'OTP isolated QA']);
    for (const [id,address,role] of [[adminId,'admin@example.test','admin'],[crypto.randomUUID(),email,'viewer']]) {
      await first.pool.query('INSERT INTO users(id,normalized_email,password_hash,display_name) VALUES($1,$2,$3,$4)',[id,address,hashPassword(password),'QA Member']);
      await first.pool.query('INSERT INTO memberships(user_id,site_id,role) VALUES($1,$2,$3)',[id,siteId,role]);
    }
    auth = new AuthService(first,{ secret,sendEmail }); other = new AuthService(second,{ secret,sendEmail });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await first?.close(); await second?.close();
    if (pool) { await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await pool.end(); }
  });

  it('consumes a durable challenge once across independent repository instances and survives service reconstruction', async () => {
    const result = await auth.login({ email,password });
    if (!('requiresOtp' in result)) throw new Error('Expected OTP');
    const restarted = new AuthService(second,{ secret,sendEmail });
    const outcomes = await Promise.allSettled(Array.from({ length:12 },(_,i) =>
      (i % 2 ? auth : restarted).verifyChallenge(result.challengeToken,mailbox.get(email)!)));
    expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1);
    const sessions = await first.pool.query('SELECT count(*) FROM sessions'); expect(Number(sessions.rows[0].count)).toBe(1);
    const stored = await first.pool.query("SELECT value FROM auth_security_records WHERE key LIKE 'challenge:%'");
    const serialized = JSON.stringify(stored.rows);
    expect(serialized).not.toContain(mailbox.get(email)); expect(serialized).not.toContain(result.challengeToken);
    expect(stored.rows[0].value.consumed).toBe(true);
  });
  it('commits failed attempts under concurrent verification and prevents success after the fifth failure', async () => {
    const result = await auth.login({ email,password }); if (!('requiresOtp' in result)) throw new Error('Expected OTP');
    const wrong = mailbox.get(email) === '000000' ? '000001' : '000000';
    await Promise.allSettled(Array.from({ length:8 },(_,i) => (i%2 ? auth : other).verifyChallenge(result.challengeToken,wrong)));
    await expect(other.verifyChallenge(result.challengeToken,mailbox.get(email)!)).rejects.toThrow('INVALID_OTP');
    const stored = await first.pool.query('SELECT value FROM auth_security_records WHERE key=$1',[`challenge:${crypto.createHash('sha256').update(result.challengeToken).digest('hex')}`]);
    expect(stored.rows[0].value.attempts).toBe(5);
  });
  it('persists account rate limits across instances', async () => {
    for (let n=0;n<10;n++) await (n%2 ? auth : other).rateLimit('shared-test','account',10);
    await expect(other.rateLimit('shared-test','account',10)).rejects.toThrow('RATE_LIMITED');
  });
  it('resend invalidates previous digests and concurrent resend has one winner', async () => {
    const result = await auth.login({ email,password }); if (!('requiresOtp' in result)) throw new Error('Expected OTP');
    const original = mailbox.get(email)!;
    // Exercise the real PostgreSQL lock while the two service clocks move past cooldown.
    const clock = vi.spyOn(Date,'now').mockReturnValue(Date.now()+46000);
    try {
      const outcomes = await Promise.allSettled([auth.resendChallenge(result.challengeToken),other.resendChallenge(result.challengeToken)]);
      expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1);
      await expect(other.verifyChallenge(result.challengeToken,original)).rejects.toThrow('INVALID_OTP');
      expect(await other.verifyChallenge(result.challengeToken,mailbox.get(email)!)).toHaveProperty('accessToken');
    } finally { clock.mockRestore(); }
  });
  it('verifies and approves a persistent account atomically with only a viewer membership and an audit record', async () => {
    const result = await auth.register({ email:'new@example.test',password,displayName:'New QA Member',siteId });
    const pending = await second.getUserByEmail('new@example.test');
    expect(pending?.disabledAt).toBeTruthy();
    expect(await second.getPendingAccountStatus(pending!.id)).toBe('unverified');
    expect(await other.listPendingAccounts(siteId)).toEqual([expect.objectContaining({ email:'new@example.test',emailVerified:false })]);
    expect(await other.approveAccount(pending!.id,siteId,adminId)).toBe(false);
    expect(await other.verifyChallenge(result.challengeToken,mailbox.get('new@example.test')!)).toEqual({ pendingApproval:true });
    expect(await second.getPendingAccountStatus(pending!.id)).toBe('verified');
    expect(await other.login({ email:'new@example.test',password })).toEqual({ pendingApproval:true });
    const outcomes = await Promise.all([auth.approveAccount(pending!.id,siteId,adminId),other.approveAccount(pending!.id,siteId,adminId)]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
    expect((await second.getUserDefaultSite(pending!.id))?.role).toBe('viewer');
    expect((await second.getUserById(pending!.id))?.disabledAt).toBeNull();
    expect(await second.getPendingAccountStatus(pending!.id)).toBeNull();
    expect(await other.listPendingAccounts(siteId)).toEqual([]);
    expect((await second.pool.query("SELECT * FROM audit_log WHERE action='account.approved'")).rowCount).toBe(1);
  });
  it('serializes production migration runs and preserves existing users, memberships and sessions', async () => {
    const before = await first.pool.query('SELECT (SELECT count(*) FROM users) AS users,(SELECT count(*) FROM memberships) AS memberships,(SELECT count(*) FROM sessions) AS sessions');
    const url = new URL(databaseUrl!); url.searchParams.set('options',`-c search_path=${schema},public`);
    await Promise.all([runProductionAuthMigrations(url.href),runProductionAuthMigrations(url.href)]);
    const after = await first.pool.query('SELECT (SELECT count(*) FROM users) AS users,(SELECT count(*) FROM memberships) AS memberships,(SELECT count(*) FROM sessions) AS sessions');
    expect(after.rows).toEqual(before.rows);
    const ledger = await first.pool.query("SELECT name FROM schema_migrations WHERE name='0007_auth_challenges.sql'");
    expect(ledger.rows).toHaveLength(1);
  });
});
