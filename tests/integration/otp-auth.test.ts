import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_PASSWORD, TEST_SITES, TEST_USERS } from '@minsakthi/db';
import { AuthService } from '../../apps/server/src/auth/service.js';
import { createAuthRouter, createMeRouter } from '../../apps/server/src/auth/routes.js';
import { MemoryTelemetryRepository } from '../../apps/server/src/storage/db.js';
import { verificationEmail } from '../../apps/server/src/auth/email.js';

describe('OTP authentication security and lifecycle', () => {
  let server: http.Server;
  let base: string;
  let repo: MemoryTelemetryRepository;
  let auth: AuthService;
  let mailbox: Map<string,string>;
  let sendEmail: ReturnType<typeof vi.fn>;
  let cookie = '';
  const viewer = TEST_USERS.viewer.email;
  const wrongCode = () => mailbox.get(viewer) === '000000' ? '000001' : '000000';

  async function post(path: string, body: unknown = {}, requestCookie = cookie, headers = {}) {
    const res = await fetch(`${base}/api/v1/auth/${path}`, {
      method:'POST', headers:{ 'Content-Type':'application/json',Cookie:requestCookie,...headers },body:JSON.stringify(body),
    });
    return res;
  }
  async function login(email = viewer, password = TEST_PASSWORD, extra = {}) {
    const res = await post('login',{ email,password,...extra });
    cookie = res.headers.get('set-cookie')?.match(/authChallenge=([^;]+)/)?.[0] ?? '';
    return res;
  }
  beforeEach(async () => {
    repo = new MemoryTelemetryRepository(); mailbox = new Map();
    sendEmail = vi.fn(async (email: string, code: string) => { mailbox.set(email,code); });
    auth = new AuthService(repo,{ secret:crypto.randomBytes(32).toString('hex'),sendEmail });
    const app = express(); app.use(express.json()); app.use(cookieParser());
    app.use('/api/v1/auth',createAuthRouter(auth)); app.use('/api/v1/me',createMeRouter(auth));
    server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
    base = `http://127.0.0.1:${(server.address() as { port:number }).port}`;
    cookie = '';
  });
  afterEach(async () => {
    vi.restoreAllMocks(); vi.unstubAllEnvs();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('administrator uses trusted database role and creates the existing rotating session without email', async () => {
    const res = await login(TEST_USERS.admin.email);
    const data = await res.json();
    expect(res.status).toBe(200); expect(data.user.role).toBe('admin');
    expect(data.accessToken).toBeTruthy(); expect(data.expiresInSeconds).toBe(300);
    expect(sendEmail).not.toHaveBeenCalled(); expect(res.headers.get('set-cookie')).toContain('HttpOnly');
  });
  it('preserves the stronger opt-in administrator OTP policy', async () => {
    vi.stubEnv('AUTH_REQUIRE_ADMIN_OTP','true');
    const res = await login(TEST_USERS.admin.email);
    expect(res.status).toBe(202); expect(sendEmail).toHaveBeenCalledOnce();
    expect((await res.json()).accessToken).toBeUndefined();
  });
  it('automatically delivers a six-digit OTP but creates no session or refresh cookie before verification', async () => {
    const create = vi.spyOn(repo,'createSession');
    const res = await login(); const data = await res.json();
    expect(res.status).toBe(202); expect(data.requiresOtp).toBe(true);
    expect(data.maskedEmail).not.toBe(viewer); expect(data.expiresAt - Date.now()).toBeGreaterThan(295000);
    expect(data.resendAt - Date.now()).toBeGreaterThan(40000);
    expect(mailbox.get(viewer)).toMatch(/^\d{6}$/); expect(create).not.toHaveBeenCalled();
    expect(res.headers.get('set-cookie')).not.toContain('refreshToken=');
    expect(res.headers.get('set-cookie')).toContain('HttpOnly');
    expect(data.accessToken).toBeUndefined(); expect(data.challengeToken).toBeUndefined(); expect(data.code).toBeUndefined();
    const token = cookie.split('=')[1];
    expect(await auth.verifyAccessToken(token)).toBeNull();
    expect((await fetch(`${base}/api/v1/me`,{ headers:{ Cookie:cookie,Authorization:`Bearer ${token}` } })).status).toBe(401);
    expect((await post('refresh')).status).toBe(401);
  });
  it('verifies successfully, uses a single-use challenge and creates a session only once', async () => {
    await login(); const code = mailbox.get(viewer);
    const create = vi.spyOn(repo,'createSession');
    const res = await post('otp/verify',{ code }); const data = await res.json();
    expect(res.status).toBe(200); expect(data.user.role).toBe('viewer');
    expect(res.headers.get('set-cookie')).toContain('refreshToken=');
    expect((await fetch(`${base}/api/v1/me`,{ headers:{ Authorization:`Bearer ${data.accessToken}` } })).status).toBe(200);
    expect((await post('otp/verify',{ code })).status).toBe(401); expect(create).toHaveBeenCalledOnce();
  });
  it('rejects concurrent replay; exactly one verification creates a session', async () => {
    await login(); const code = mailbox.get(viewer); const create = vi.spyOn(repo,'createSession');
    const results = await Promise.all(Array.from({ length:8 },() => post('otp/verify',{ code })));
    expect(results.filter(r => r.status === 200)).toHaveLength(1); expect(create).toHaveBeenCalledOnce();
  });
  it('rejects invalid passwords and unknown accounts with the same error and no email', async () => {
    const known = await login(viewer,'wrong-password'); const unknown = await login('unknown@example.test');
    expect(known.status).toBe(401); expect(unknown.status).toBe(401);
    expect(await known.json()).toEqual(await unknown.json()); expect(sendEmail).not.toHaveBeenCalled();
  });
  it('rejects invalid OTPs and permanently locks the challenge after five failed attempts', async () => {
    await login(); const correct = mailbox.get(viewer);
    for (let n = 0; n < 5; n++) expect((await post('otp/verify',{ code:wrongCode() })).status).toBe(401);
    expect((await post('otp/verify',{ code:correct })).status).toBe(401);
    expect((await post('otp/resend')).status).toBe(401);
  });
  it('rejects an expired code and allows a new code after the resend cooldown', async () => {
    await login(); const code = mailbox.get(viewer); const now = Date.now();
    vi.spyOn(Date,'now').mockReturnValue(now+300001);
    const expired = await post('otp/verify',{ code });
    expect(expired.status).toBe(401); expect((await expired.json()).error).toBe('EXPIRED_OTP');
    expect((await post('otp/resend')).status).toBe(200);
    expect((await post('otp/verify',{ code:mailbox.get(viewer) })).status).toBe(200);
  });
  it('enforces cooldown, invalidates the previous code on resend and retains the failed-attempt count', async () => {
    await login(); const firstCode = mailbox.get(viewer);
    expect((await post('otp/resend')).status).toBe(429);
    for (let n = 0; n < 4; n++) await post('otp/verify',{ code:wrongCode() });
    vi.spyOn(Date,'now').mockReturnValue(Date.now()+46000);
    // Ensure the random resend differs for this specific invalidation assertion.
    const random = vi.spyOn(crypto,'randomInt').mockReturnValue(firstCode === '123456' ? 654321 : 123456);
    expect((await post('otp/resend')).status).toBe(200); random.mockRestore();
    expect((await post('otp/verify',{ code:firstCode })).status).toBe(401);
    expect((await post('otp/verify',{ code:mailbox.get(viewer) })).status).toBe(401);
  });
  it('change email cancels the original challenge and requires another password login', async () => {
    await login(); const code = mailbox.get(viewer);
    expect((await post('otp/cancel')).status).toBe(200);
    expect((await post('otp/verify',{ code,email:TEST_USERS.admin.email })).status).toBe(401);
    expect((await post('otp/verify',{ code })).status).toBe(401);
    expect((await login(TEST_USERS.operator.email)).status).toBe(202);
  });
  it('never accepts a client-supplied role as an OTP exemption', async () => {
    const res = await login(viewer,TEST_PASSWORD,{ role:'admin',requiresOtp:false });
    expect(res.status).toBe(202); expect((await res.json()).accessToken).toBeUndefined();
  });
  it('rate limits accounts across IPs and new challenges', async () => {
    for (let n = 0; n < 10; n++) expect((await login(viewer,'invalid-password')).status).toBe(401);
    const limited = await login(); expect(limited.status).toBe(429); expect(limited.headers.get('retry-after')).toBe('900');
  });
  it('rate limits IPs across different accounts and rejects spoofed forwarding headers', async () => {
    for (let n = 0; n < 30; n++) {
      const res = await post('login',{ email:`unknown${n}@example.test`,password:TEST_PASSWORD },'',{ 'X-Forwarded-For':`198.51.100.${n}` });
      expect(res.status).toBe(401);
    }
    expect((await login()).status).toBe(429);
  });
  it('rate limits requests within the temporary challenge session', async () => {
    await login();
    for (let n = 0; n < 30; n++) await post('otp/verify',{ code:'bad' });
    expect((await post('otp/verify',{ code:mailbox.get(viewer) })).status).toBe(429);
  });
  it('fails closed on delivery failure, never returning a simulated successful challenge', async () => {
    sendEmail.mockRejectedValueOnce(new Error('EMAIL_UNAVAILABLE'));
    const create = vi.spyOn(repo,'createSession'); const res = await login();
    expect(res.status).toBe(503); expect(res.headers.get('set-cookie')).toBeNull(); expect(create).not.toHaveBeenCalled();
    expect(JSON.stringify(await res.json())).not.toContain('password');
  });
  it('resend delivery failure preserves the current code and reports failure', async () => {
    await login(); const code = mailbox.get(viewer);
    vi.spyOn(Date,'now').mockReturnValue(Date.now()+46000); sendEmail.mockRejectedValueOnce(new Error('EMAIL_UNAVAILABLE'));
    expect((await post('otp/resend')).status).toBe(503);
    expect((await post('otp/verify',{ code })).status).toBe(200);
  });
  it('new accounts verify email, remain restricted, and require a same-organization administrator approval', async () => {
    const registration = { email:'new@example.test',password:'New account password 7!',displayName:'New Member',siteId:TEST_SITES.default.id };
    const res = await post('register',registration); expect(res.status).toBe(202);
    cookie = res.headers.get('set-cookie')?.match(/authChallenge=([^;]+)/)?.[0] ?? '';
    const newUser = await repo.getUserByEmail(registration.email); expect(newUser?.disabledAt).toBeTruthy();
    expect(await auth.approveAccount(newUser!.id,TEST_SITES.default.id,TEST_USERS.admin.id)).toBe(false);
    const verified = await post('otp/verify',{ code:mailbox.get(registration.email) });
    expect(await verified.json()).toEqual({ pendingApproval:true }); expect(verified.headers.get('set-cookie')).not.toContain('refreshToken=');
    expect(await repo.getUserDefaultSite(newUser!.id)).toBeNull();
    expect(await auth.approveAccount(newUser!.id,TEST_SITES.isolated.id,TEST_USERS.admin.id)).toBe(false);
    expect(await auth.approveAccount(newUser!.id,TEST_SITES.default.id,TEST_USERS.viewer.id)).toBe(false);
    expect(await auth.approveAccount(newUser!.id,TEST_SITES.default.id,TEST_USERS.admin.id)).toBe(true);
    expect((await repo.getUserDefaultSite(newUser!.id))?.role).toBe('viewer');
    expect((await login(registration.email,registration.password)).status).toBe(202);
  });
  it('registration rejects self-assigned administrator roles and unknown organizations', async () => {
    const data = { email:'new@example.test',password:'New account password 7!',displayName:'New Member',siteId:TEST_SITES.default.id };
    expect((await post('register',{ ...data,role:'admin' })).status).toBe(400);
    expect(await repo.getUserByEmail(data.email)).toBeNull();
    expect((await post('register',{ ...data,siteId:crypto.randomUUID() })).status).toBe(401);
  });
  it('exposes pending account review only to an authenticated organization administrator', async () => {
    await post('register',{ email:'review@example.test',password:'New account password 7!',displayName:'Review Member',siteId:TEST_SITES.default.id });
    expect((await fetch(`${base}/api/v1/auth/accounts/pending`)).status).toBe(401);
    const loggedIn = await login(TEST_USERS.admin.email); const session = await loggedIn.json();
    const response = await fetch(`${base}/api/v1/auth/accounts/pending`,{ headers:{ Authorization:`Bearer ${session.accessToken}` } });
    expect(response.status).toBe(200);
    const list = await response.json();
    expect(list.accounts).toEqual([expect.objectContaining({ email:'review@example.test',emailVerified:false })]);
    expect(await repo.listPendingAccounts(TEST_SITES.isolated.id)).toEqual([]);
  });
  it('pending accounts cannot mint or refresh sessions, even after verified email', async () => {
    const data = { email:'pending@example.test',password:'New account password 7!',displayName:'Pending Member',siteId:TEST_SITES.default.id };
    const create = vi.spyOn(repo,'createSession');
    const res = await post('register',data); cookie = res.headers.get('set-cookie')?.match(/authChallenge=([^;]+)/)?.[0] ?? '';
    await post('otp/verify',{ code:mailbox.get(data.email) });
    sendEmail.mockClear();
    const second = await login(data.email,data.password);
    expect(await second.json()).toEqual({ pendingApproval:true }); expect(create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(second.headers.get('set-cookie')).not.toContain('refreshToken=');
    expect((await fetch(`${base}/api/v1/me`,{ headers:{ Cookie:cookie } })).status).toBe(401);
  });
  it('an administrator approves a verified account through the API, then password and OTP create a viewer session', async () => {
    const data = { email:'approved@example.test',password:'New account password 7!',displayName:'Approved Member',siteId:TEST_SITES.default.id };
    const registration = await post('register',data);
    cookie = registration.headers.get('set-cookie')?.match(/authChallenge=([^;]+)/)?.[0] ?? '';
    await post('otp/verify',{ code:mailbox.get(data.email) });
    const pending = await repo.getUserByEmail(data.email);
    const adminLogin = await login(TEST_USERS.admin.email); const admin = await adminLogin.json();
    const approved = await post(`accounts/${pending!.id}/approve`,{},'',{ Authorization:`Bearer ${admin.accessToken}` });
    expect(approved.status).toBe(200);
    const challenge = await login(data.email,data.password); expect(challenge.status).toBe(202);
    expect((await challenge.json()).purpose).toBe('login');
    const verified = await post('otp/verify',{ code:mailbox.get(data.email) });
    const session = await verified.json();
    expect(verified.status).toBe(200); expect(session.user.role).toBe('viewer');
    expect((await fetch(`${base}/api/v1/me`,{ headers:{ Authorization:`Bearer ${session.accessToken}` } })).status).toBe(200);
  });
  it('a registration delivery failure can recover by authenticating with the original password', async () => {
    const data = { email:'retry@example.test',password:'New account password 7!',displayName:'Retry Member',siteId:TEST_SITES.default.id };
    sendEmail.mockRejectedValueOnce(new Error('EMAIL_UNAVAILABLE'));
    expect((await post('register',data)).status).toBe(503);
    expect((await login(data.email,'invalid-password')).status).toBe(401);
    expect((await login(data.email,data.password)).status).toBe(202);
    expect((await post('otp/verify',{ code:mailbox.get(data.email) })).status).toBe(200);
  });
  it('logout revokes the completed session and refresh token', async () => {
    await login(); const res = await post('otp/verify',{ code:mailbox.get(viewer) }); const data = await res.json();
    const refresh = res.headers.get('set-cookie')?.match(/refreshToken=([^;]+)/)?.[0] ?? '';
    expect((await post('logout',{},refresh)).status).toBe(200);
    expect(await auth.verifyAccessToken(data.accessToken)).toBeNull(); expect((await post('refresh',{},refresh)).status).toBe(401);
  });
  it('disabled accounts lose access through both existing bearer tokens and refresh cookies', async () => {
    const res = await login(TEST_USERS.admin.email); const data = await res.json();
    const user = await repo.getUserByEmail(TEST_USERS.admin.email); user!.disabledAt = new Date();
    expect(await auth.verifyAccessToken(data.accessToken)).toBeNull();
    const refresh = res.headers.get('set-cookie')?.match(/refreshToken=([^;]+)/)?.[0] ?? '';
    expect((await post('refresh',{},refresh)).status).toBe(401);
  });
  it('rejects cross-origin cookie actions and never reflects internal errors', async () => {
    expect((await post('login',{ email:viewer,password:TEST_PASSWORD },'',{ Origin:'https://other.example' })).status).toBe(403);
    sendEmail.mockRejectedValueOnce(new Error('sensitive-provider-detail'));
    const res = await login(); expect(JSON.stringify(await res.json())).not.toContain('sensitive-provider-detail');
  });
  it('emails carry the brand, expiration and a security reminder', () => {
    const message = verificationEmail('829471');
    expect(message.html).toContain('#FFF4E9'); expect(message.html).toContain('#801D38');
    expect(message.text).toContain('five minutes'); expect(message.text).toContain('Never share');
    expect(() => verificationEmail('<script>')).toThrow();
  });
});
