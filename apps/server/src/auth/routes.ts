import { Router, type Request, type Response } from 'express';
import { LoginRequestSchema } from '@minsakthi/contracts';
import { AuthService } from './service.js';
import { requireAuth } from './middleware.js';

const cookieOptions = {
  httpOnly: true,
  secure: process.env['NODE_ENV'] === 'production',
  sameSite: 'lax' as const,
  path: '/api/v1/auth',
};
type SessionResult = Awaited<ReturnType<AuthService['refresh']>>;
function sendSession(res: Response, result: SessionResult) {
  const { refreshToken, ...body } = result;
  res.cookie('refreshToken', refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.json(body);
}

export function allowsRequestOrigin(req: Request): boolean {
  const origin = req.get('origin');
  if (!origin) return true;
  const forwardedHost = req.app.enabled('trust proxy') ? req.get('x-forwarded-host')?.split(',')[0]?.trim() : undefined;
  const origins = [
    `${req.protocol}://${req.get('host')}`,
    forwardedHost && `${req.protocol}://${forwardedHost}`,
    ...(process.env['ALLOWED_ORIGINS'] ?? '').split(',').map(value => value.trim()),
    process.env['VERCEL_URL'] && `https://${process.env['VERCEL_URL']}`,
  ];
  return origins.includes(origin);
}

function fail(res: Response, error: unknown) {
  const code = error instanceof Error ? error.message : '';
  if (code === 'RATE_LIMITED') {
    res.setHeader('Retry-After', '900');
    res.status(429).json({ error: code, message: 'Too many requests. Please try again later.' });
  } else if (code === 'INVALID_CREDENTIALS') {
    res.status(401).json({ error: code, message: 'Check your username and password or contact your administrator.' });
  } else {
    res.status(503).json({ error: 'AUTH_UNAVAILABLE', message: 'Sign-in is temporarily unavailable.' });
  }
}

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST' && !allowsRequestOrigin(req)) {
      res.status(403).json({ error: 'ORIGIN_DENIED', message: 'Open the app using its configured website address.' });
      return;
    }
    next();
  });

  router.post('/login', async (req, res) => {
    const parsed = LoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Enter your username and password.' });
      return;
    }
    try {
      await authService.rateLimit('password-ip', req.ip ?? req.socket.remoteAddress ?? 'unknown', 30);
      sendSession(res, await authService.login(parsed.data));
    } catch (error) { fail(res, error); }
  });
  router.post('/refresh', async (req, res) => {
    try {
      const token = req.cookies?.['refreshToken'];
      if (typeof token !== 'string') throw new Error('INVALID_REFRESH_TOKEN');
      sendSession(res, await authService.refresh(token));
    } catch (error) {
      if (!(error instanceof Error) || !['INVALID_REFRESH_TOKEN', 'EXPIRED_REFRESH_TOKEN',
        'REVOKED_REFRESH_TOKEN', 'NO_ASSIGNED_SITE'].includes(error.message)) {
        fail(res, error);
        return;
      }
      res.clearCookie('refreshToken', cookieOptions);
      res.status(401).json({ error: 'INVALID_REFRESH_TOKEN', message: 'Please sign in again.' });
    }
  });
  router.post('/logout', async (req, res) => {
    try {
      await authService.logout(req.cookies?.['refreshToken']);
      res.clearCookie('refreshToken', cookieOptions);
      res.json({ status: 'ok' });
    } catch (error) { fail(res, error); }
  });
  router.use((_req, res) => { res.status(404).json({ error: 'NOT_FOUND' }); });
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
