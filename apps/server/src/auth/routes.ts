import { Router, type Response } from 'express';
import { z } from 'zod';
import { LoginRequestSchema, RegisterRequestSchema } from '@minsakthi/contracts';
import { AuthService } from './service.js';
import { requireAuth, requireSiteRole } from './middleware.js';

const cookieOptions = { httpOnly:true,secure:process.env['NODE_ENV'] === 'production',sameSite:'lax' as const,path:'/api/v1/auth' };
const challengeCookie = 'authChallenge';
const codeSchema = z.object({ code:z.string().regex(/^\d{6}$/) }).strict();
type SessionResult = Awaited<ReturnType<AuthService['refresh']>>;
function sendSession(res: Response, result: SessionResult) {
  const { refreshToken, ...body } = result;
  res.clearCookie(challengeCookie,cookieOptions);
  res.cookie('refreshToken',refreshToken,{ ...cookieOptions,maxAge:7*24*60*60*1000 });
  res.json(body);
}

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();
  router.use(async (req,res,next) => {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'POST') { next(); return; }
    const origin = req.headers.origin;
    const allowed = (process.env['ALLOWED_ORIGINS'] ?? '').split(',').map(o => o.trim());
    if (origin && origin !== `${req.protocol}://${req.get('host')}` && !allowed.includes(origin)) {
      res.status(403).json({ error:'ORIGIN_DENIED',message:'Request could not be completed.' }); return;
    }
    try {
      await authService.rateLimit('ip',req.ip ?? req.socket.remoteAddress ?? 'unknown',120);
      if (req.path === '/login' || req.path === '/register') {
        await authService.rateLimit('password-ip',req.ip ?? 'unknown',30);
      }
      if (req.cookies?.[challengeCookie]) await authService.rateLimit('challenge',req.cookies[challengeCookie],30);
      next();
    } catch { res.setHeader('Retry-After','900'); res.status(429).json({ error:'RATE_LIMITED',message:'Too many requests. Please try again later.' }); }
  });

  function fail(res: Response, error: unknown) {
    const kind = error instanceof Error ? error.message : '';
    if (kind === 'RATE_LIMITED' || kind === 'RESEND_COOLDOWN') {
      res.setHeader('Retry-After',kind === 'RESEND_COOLDOWN' ? '45' : '900');
      res.status(429).json({ error:kind,message:kind === 'RESEND_COOLDOWN' ? 'Please wait before requesting another code.' : 'Too many requests. Please try again later.' });
    } else if (kind === 'EMAIL_UNAVAILABLE' || kind === 'AUTH_UNAVAILABLE') {
      res.status(503).json({ error:'AUTH_UNAVAILABLE',message:'Verification email is unavailable. Please try again later or contact your administrator.' });
    } else if (kind === 'EXPIRED_OTP') {
      res.status(401).json({ error:kind,message:'This code has expired. Request a new code.' });
    } else if (kind === 'INVALID_OTP') {
      res.status(401).json({ error:kind,message:'Unable to verify this code. Try again or return to Sign In.' });
    } else {
      res.status(401).json({ error:'INVALID_CREDENTIALS',message:'Unable to sign in or create this account. Check your details or contact your administrator.' });
    }
  }

  for (const path of ['/login','/register'] as const) {
    router.post(path,async (req,res) => {
      const parsed = (path === '/login' ? LoginRequestSchema : RegisterRequestSchema).safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error:'INVALID_REQUEST',message:'Check the required account information.' }); return; }
      try {
        await authService.cancelChallenge(req.cookies?.[challengeCookie]);
        const result = path === '/login'
          ? await authService.login(LoginRequestSchema.parse(parsed.data))
          : await authService.register(RegisterRequestSchema.parse(parsed.data));
        if ('requiresOtp' in result) {
          const { challengeToken,...body } = result;
          res.cookie(challengeCookie,challengeToken,{ ...cookieOptions,maxAge:15*60*1000 });
          res.status(202).json(body);
        } else if ('pendingApproval' in result) {
          res.clearCookie(challengeCookie,cookieOptions);
          res.json(result);
        } else sendSession(res,result);
      } catch (error) { fail(res,error); }
    });
  }

  router.post('/otp/verify',async (req,res) => {
    const parsed = codeSchema.safeParse(req.body);
    const token = req.cookies?.[challengeCookie];
    if (!parsed.success || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      fail(res,new Error('INVALID_OTP')); return;
    }
    try {
      const result = await authService.verifyChallenge(token,parsed.data.code);
      if ('pendingApproval' in result) {
        res.clearCookie(challengeCookie,cookieOptions);
        res.json(result);
      } else sendSession(res,result);
    } catch (error) { fail(res,error); }
  });
  router.post('/otp/resend',async (req,res) => {
    const token = req.cookies?.[challengeCookie];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) { fail(res,new Error('INVALID_OTP')); return; }
    try { res.json(await authService.resendChallenge(token)); }
    catch (error) { fail(res,error); }
  });
  router.post('/otp/cancel',async (req,res) => {
    try {
      await authService.cancelChallenge(req.cookies?.[challengeCookie]);
      res.clearCookie(challengeCookie,cookieOptions);
      res.json({ status:'ok' });
    } catch (error) { fail(res,error); }
  });
  router.post('/accounts/:userId/approve',requireAuth(authService),requireSiteRole('admin'),async (req,res) => {
    if (!z.string().uuid().safeParse(req.params['userId']).success) { res.sendStatus(400); return; }
    try {
      const ctx = req.sessionContext!;
      const approved = await authService.approveAccount(req.params['userId'] as string,ctx.siteId,ctx.userId);
      res.status(approved ? 200 : 403).json({ status:approved ? 'approved' : 'unavailable' });
    } catch (error) { fail(res,error); }
  });
  router.get('/accounts/pending',requireAuth(authService),requireSiteRole('admin'),async (req,res) => {
    try { res.json({ accounts:await authService.listPendingAccounts(req.sessionContext!.siteId) }); }
    catch { res.status(503).json({ error:'AUTH_UNAVAILABLE',message:'Account requests are temporarily unavailable.' }); }
  });
  router.post('/refresh',async (req,res) => {
    try {
      const token = req.cookies?.['refreshToken'];
      if (typeof token !== 'string') throw new Error('INVALID_REFRESH_TOKEN');
      sendSession(res,await authService.refresh(token));
    } catch {
      res.clearCookie('refreshToken',cookieOptions);
      res.status(401).json({ error:'INVALID_REFRESH_TOKEN',message:'Please sign in again.' });
    }
  });
  router.post('/logout',async (req,res) => {
    try {
      await authService.logout(req.cookies?.['refreshToken']);
      await authService.cancelChallenge(req.cookies?.[challengeCookie]);
      res.clearCookie('refreshToken',cookieOptions);
      res.clearCookie(challengeCookie,cookieOptions);
      res.json({ status:'ok' });
    } catch (error) { fail(res,error); }
  });
  return router;
}

export function createMeRouter(authService: AuthService): Router {
  const router = Router();
  router.get('/', requireAuth(authService), (req, res) => {
    res.status(200).json({
      user: req.sessionContext?.user,
    });
  });
  return router;
}
