import crypto from 'node:crypto';
import type { AuthUser, LoginRequest, RegisterRequest, OtpChallengeResponse, UserRole } from '@minsakthi/contracts';
import { hashPassword, verifyPassword } from '@minsakthi/db';
import { getTelemetryRepository, type ITelemetryRepository } from '../storage/db.js';
import { PostgresTelemetryRepository } from '../storage/postgres.js';
import { MemorySecurityStore, PostgresSecurityStore, type SecurityStore } from './store.js';
import { sendVerificationEmail, type SendVerificationEmail } from './email.js';

const ACCESS_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface SessionContext {
  sessionId: string;
  userId: string;
  siteId: string;
  role: UserRole;
  user: AuthUser;
}

interface Challenge {
  userId: string; email: string; purpose: 'login' | 'register';
  digest: string; attempts: number; expiresAt: number; resendAt: number;
  deadline: number; consumed: boolean;
}
const EMPTY_CHALLENGE: Challenge = { userId:'',email:'',purpose:'login',digest:'',attempts:5,expiresAt:0,resendAt:0,deadline:0,consumed:true };
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(32).toString('hex'));
export class AuthService {
  private readonly store: SecurityStore;
  private readonly secret: string;
  private readonly sendEmail: SendVerificationEmail;
  constructor(private readonly repo: ITelemetryRepository = getTelemetryRepository(), options: {
    store?: SecurityStore; secret?: string; sendEmail?: SendVerificationEmail;
  } = {}) {
    this.store = options.store ?? (repo instanceof PostgresTelemetryRepository ? new PostgresSecurityStore(repo.pool) : new MemorySecurityStore());
    this.secret = options.secret ?? process.env['AUTH_OTP_SECRET'] ?? '';
    this.sendEmail = options.sendEmail ?? sendVerificationEmail;
    if (process.env['NODE_ENV'] === 'production' && (!(this.store instanceof PostgresSecurityStore) || this.secret.length < 32)) {
      throw new Error('Persistent authentication storage and AUTH_OTP_SECRET (32+ characters) are required.');
    }
  }

  private digest(value: string): string {
    if (this.secret.length < 32) throw new Error('AUTH_UNAVAILABLE');
    return crypto.createHmac('sha256', this.secret).update(value).digest('hex');
  }

  async rateLimit(scope: string, value: string, maximum: number, windowMs = 15 * 60 * 1000): Promise<void> {
    // Rate keys contain hashes rather than email addresses, IPs or bearer tokens.
    const bucket = Math.floor(Date.now() / windowMs);
    const key = `rate:${scope}:${hashToken(value)}:${bucket}`;
    const count = await this.store.update(key, { count:0 }, (bucket + 2) * windowMs, state => ++state.count);
    if (count > maximum) throw new Error('RATE_LIMITED');
  }

  private describe(challenge: Challenge): OtpChallengeResponse {
    const [name = '', domain = ''] = challenge.email.split('@');
    return { requiresOtp:true,maskedEmail:`${name.slice(0,1)}•••@${domain}`,expiresAt:challenge.expiresAt,resendAt:challenge.resendAt,purpose:challenge.purpose };
  }

  private async beginChallenge(userId: string, email: string, purpose: Challenge['purpose']) {
    await this.rateLimit('delivery-account', email, 5);
    const challengeToken = crypto.randomBytes(32).toString('hex');
    const key = hashToken(challengeToken);
    const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    const now = Date.now();
    const challenge: Challenge = { userId,email,purpose,digest:this.digest(`${key}:${code}`),attempts:0,
      expiresAt:now+300000,resendAt:now+45000,deadline:now+15*60000,consumed:false };
    // Delivery must succeed before a usable challenge is persisted or returned.
    await this.sendEmail(email, code);
    await this.store.update(`challenge:${key}`, challenge, challenge.deadline, () => undefined);
    return { ...this.describe(challenge), challengeToken };
  }

  async register(req: RegisterRequest) {
    await this.rateLimit('register-account', req.email, 5);
    const userId = crypto.randomUUID();
    const created = await this.repo.createPendingAccount({ id:userId,email:req.email,displayName:req.displayName,
      passwordHash:hashPassword(req.password),disabledAt:new Date() }, req.siteId);
    if (!created) throw new Error('INVALID_CREDENTIALS');
    return this.beginChallenge(userId, req.email, 'register');
  }

  async cancelChallenge(token?: string): Promise<void> {
    if (!token) return;
    await this.store.update(`challenge:${hashToken(token)}`, EMPTY_CHALLENGE, Date.now()+900000, c => { c.consumed = true; });
  }

  async resendChallenge(token: string): Promise<OtpChallengeResponse> {
    const key = hashToken(token);
    const result = await this.store.update(`challenge:${key}`, EMPTY_CHALLENGE, Date.now()+900000, async c => {
      if (c.consumed || c.deadline <= Date.now() || c.attempts >= 5) return new Error('INVALID_OTP');
      if (c.resendAt > Date.now()) return new Error('RESEND_COOLDOWN');
      await this.rateLimit('delivery-account', c.email, 5);
      let code: string;
      do { code = crypto.randomInt(0,1000000).toString().padStart(6,'0'); }
      while (this.digest(`${key}:${code}`) === c.digest);
      // On provider failure the transaction rolls back: no falsely reported delivery.
      await this.sendEmail(c.email,code);
      c.digest = this.digest(`${key}:${code}`);
      c.expiresAt = Math.min(Date.now()+300000,c.deadline);
      c.resendAt = Date.now()+45000;
      // Attempts intentionally do not reset on resend.
      return this.describe(c);
    });
    if (result instanceof Error) throw result;
    return result;
  }

  async verifyChallenge(token: string, code: string) {
    const key = hashToken(token);
    const result = await this.store.update(`challenge:${key}`, EMPTY_CHALLENGE, Date.now()+900000, c => {
      if (c.consumed || c.attempts >= 5 || c.deadline <= Date.now()) return new Error('INVALID_OTP');
      if (c.expiresAt <= Date.now()) return new Error('EXPIRED_OTP');
      c.attempts++;
      const digest = this.digest(`${key}:${code}`);
      if (!crypto.timingSafeEqual(Buffer.from(c.digest,'hex'),Buffer.from(digest,'hex'))) return new Error('INVALID_OTP');
      c.consumed = true;
      return { ...c };
    });
    if (result instanceof Error) throw result;
    if (result.purpose === 'register') {
      await this.repo.verifyPendingEmail(result.userId);
      return { pendingApproval:true as const };
    }
    // Re-read the user and trusted membership after OTP; disabled/pending accounts cannot sign in.
    return this.createAuthenticatedSession(result.userId);
  }

  async approveAccount(userId: string, siteId: string, actorId: string) {
    return this.repo.approvePendingAccount(userId,siteId,actorId);
  }
  async listPendingAccounts(siteId: string) { return this.repo.listPendingAccounts(siteId); }

  public async login(req: LoginRequest) {
    await this.rateLimit('password-account', req.email.toLowerCase().trim(), 10);
    const user = await this.repo.getUserByEmail(req.email);
    const valid = verifyPassword(req.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !valid) throw new Error('INVALID_CREDENTIALS');
    if (user.disabledAt) {
      // A registration with failed initial delivery can restart email verification with its password.
      const approval = await this.repo.getPendingAccountStatus(user.id);
      if (approval === 'verified') return { pendingApproval:true as const };
      if (approval === 'unverified') return this.beginChallenge(user.id,user.email,'register');
      throw new Error('INVALID_CREDENTIALS');
    }
    const membership = await this.repo.getUserDefaultSite(user.id);
    if (!membership) throw new Error('INVALID_CREDENTIALS');
    if (membership.role !== 'admin' || process.env['AUTH_REQUIRE_ADMIN_OTP'] === 'true') {
      return this.beginChallenge(user.id,user.email,'login');
    }
    return this.createAuthenticatedSession(user.id);
  }

  private async createAuthenticatedSession(userId: string) {
    const user = await this.repo.getUserById(userId);
    const defaultMembership = await this.repo.getUserDefaultSite(userId);
    if (!user || user.disabledAt || !defaultMembership) throw new Error('INVALID_CREDENTIALS');
    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: defaultMembership.role,
      siteId: defaultMembership.siteId,
    };

    const accessToken = crypto.randomBytes(32).toString('hex');
    const refreshToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    const refreshFamilyId = crypto.randomUUID();

    const now = Date.now();
    const expiresAt = new Date(now + ACCESS_TOKEN_TTL_MS);
    const refreshExpiresAt = new Date(now + REFRESH_TOKEN_TTL_MS);

    await this.repo.createSession({
      userId: user.id,
      accessTokenHash: hashToken(accessToken),
      refreshFamilyId,
      refreshHash: hashToken(refreshToken),
      expiresAt,
      refreshExpiresAt,
    });

    return {
      accessToken,
      refreshToken,
      user: authUser,
      expiresInSeconds: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      csrfToken,
    };
  }

  public async refresh(rawRefreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
    expiresInSeconds: number;
    csrfToken: string;
  }> {
    const tokenHash = hashToken(rawRefreshToken);
    const session = await this.repo.getSessionByRefreshHash(tokenHash);

    if (!session) {
      throw new Error('INVALID_REFRESH_TOKEN');
    }

    // Reuse detection: if token is already revoked, revoke the entire family!
    if (session.revokedAt) {
      await this.repo.revokeSessionFamily(session.refreshFamilyId);
      throw new Error('REVOKED_REFRESH_TOKEN');
    }

    if (new Date() > new Date(session.refreshExpiresAt)) {
      throw new Error('EXPIRED_REFRESH_TOKEN');
    }

    const defaultMembership = await this.repo.getUserDefaultSite(session.userId);
    if (!defaultMembership) {
      throw new Error('NO_ASSIGNED_SITE');
    }

    const activeUser = await this.repo.getUserById(session.userId);
    if (!activeUser || activeUser.disabledAt) throw new Error('INVALID_REFRESH_TOKEN');

    // Rotate tokens
    const newAccessToken = crypto.randomBytes(32).toString('hex');
    const newRefreshToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');

    const now = Date.now();
    const expiresAt = new Date(now + ACCESS_TOKEN_TTL_MS);
    const refreshExpiresAt = new Date(now + REFRESH_TOKEN_TTL_MS);

    await this.repo.rotateSession({
      oldSessionId: session.id,
      newAccessTokenHash: hashToken(newAccessToken),
      refreshFamilyId: session.refreshFamilyId,
      newRefreshHash: hashToken(newRefreshToken),
      expiresAt,
      refreshExpiresAt,
    });

    const user = await this.repo.getUserById(session.userId);

    const authUser: AuthUser = {
      id: session.userId,
      email: user?.email ?? 'user@minsakthi.local',
      displayName: user?.displayName ?? 'User',
      role: defaultMembership.role,
      siteId: defaultMembership.siteId,
    };

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: authUser,
      expiresInSeconds: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      csrfToken,
    };
  }

  public async logout(rawRefreshToken?: string): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    const session = await this.repo.getSessionByRefreshHash(tokenHash);
    if (session) {
      await this.repo.revokeSessionFamily(session.refreshFamilyId);
    }
  }

  public async verifyAccessToken(accessToken: string): Promise<SessionContext | null> {
    const tokenHash = hashToken(accessToken);
    const session = await this.repo.getSessionByAccessTokenHash(tokenHash);
    if (!session || session.revokedAt) {
      return null;
    }

    if (new Date() > new Date(session.expiresAt)) {
      return null;
    }

    const defaultMembership = await this.repo.getUserDefaultSite(session.userId);
    if (!defaultMembership) {
      return null;
    }

    const user = await this.repo.getUserById(session.userId);
    if (!user || user.disabledAt) return null;

    return {
      sessionId: session.id,
      userId: session.userId,
      siteId: defaultMembership.siteId,
      role: defaultMembership.role,
      user: {
        id: session.userId,
        email: user?.email ?? 'user@minsakthi.local',
        displayName: user?.displayName ?? 'User',
        role: defaultMembership.role,
        siteId: defaultMembership.siteId,
      },
    };
  }
}
