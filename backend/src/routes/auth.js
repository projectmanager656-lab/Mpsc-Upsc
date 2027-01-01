import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getFirestoreDb } from '../config/firebase.js';
import { createAdminAuthRepository } from '../repositories/firestore/index.js';
import { randomToken, digest, verifyPassword } from '../security/passwords.js';
import { logEvent } from '../security/log.js';

const SESSION_COOKIE = 'aasha_admin';
const CSRF_COOKIE = 'aasha_csrf';
const cookieOptions = (secure, httpOnly = true) => ({
  httpOnly,
  secure,
  sameSite: 'strict',
  path: '/api/v1',
  maxAge: 8 * 60 * 60 * 1000,
});
const validEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
const readCookie = (req, name) =>
  Object.fromEntries(
    String(req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim().split('=').map(decodeURIComponent)),
  )[name];

export function createAuthRouter({
  getDb = getFirestoreDb,
  authRepo,
  secure = false,
  origin,
  dbReady = () => Boolean(getDb()),
} = {}) {
  const router = Router();
  const repo = authRepo || createAdminAuthRepository({ getDb });

  router.get('/csrf', (req, res) => {
    const token = readCookie(req, CSRF_COOKIE) || randomToken();
    if (!readCookie(req, CSRF_COOKIE)) res.cookie(CSRF_COOKIE, token, cookieOptions(secure, false));
    res.json({ csrfToken: token });
  });

  router.use((req, res, next) => {
    if (req.method !== 'GET' && !dbReady()) {
      return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Authentication is temporarily unavailable.' } });
    }
    next();
  });

  router.get('/session', async (req, res, next) => {
    try {
      if (!dbReady()) {
        return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Authentication is temporarily unavailable.' } });
      }
      const token = readCookie(req, SESSION_COOKIE);
      if (!token) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      const session = await repo.findActiveSession({ tokenHash: digest(token) });
      if (!session) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      const admin = await repo.findAdminById(session.adminId || session.admin);
      if (!admin?.active) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      res.json({ admin: { id: String(admin._id), name: admin.name, email: admin.email } });
    } catch (error) {
      next(error);
    }
  });

  router.use((req, res, next) => {
    if (origin && req.get('origin') !== origin) {
      return res.status(403).json({ error: { code: 'ORIGIN_REJECTED', message: 'Request origin is not allowed.' } });
    }
    if (req.method !== 'GET') {
      const cookie = readCookie(req, CSRF_COOKIE);
      const header = req.get('x-csrf-token');
      if (!cookie || !header || cookie !== header) {
        return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: 'CSRF token is missing or invalid.' } });
      }
    }
    next();
  });

  router.post(
    '/login',
    rateLimit({ windowMs: 15 * 60_000, limit: 6, standardHeaders: 'draft-7', legacyHeaders: false }),
    async (req, res, next) => {
      try {
        const { email, password } = req.body || {};
        if (!validEmail(email) || typeof password !== 'string' || password.length < 1 || password.length > 256) {
          return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Enter a valid email and password.' } });
        }
        const admin = await repo.findAdminByEmail(email.toLowerCase());
        const valid = await verifyPassword(password, admin?.passwordHash || '');
        if (!admin || !valid) {
          await repo.recordAudit({ actor: admin?._id || null, action: 'auth.login', outcome: 'failure', requestId: req.id });
          logEvent('warn', 'admin.login.failed', { requestId: req.id });
          return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
        }
        const token = randomToken();
        const csrf = req.get('x-csrf-token');
        await repo.createSession({
          adminId: admin._id,
          tokenHash: digest(token),
          csrfHash: digest(csrf),
          expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
        });
        await repo.touchAdminLastLogin(admin._id);
        await repo.recordAudit({ actor: admin._id, action: 'auth.login', outcome: 'success', requestId: req.id });
        logEvent('info', 'admin.login.succeeded', { requestId: req.id });
        res.cookie(SESSION_COOKIE, token, cookieOptions(secure, true));
        res.json({ admin: { id: String(admin._id), name: admin.name, email: admin.email } });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post('/logout', async (req, res, next) => {
    try {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) {
        const session = await repo.revokeSessionByTokenHash(digest(token));
        if (session) {
          await repo.recordAudit({
            actor: session.adminId || session.admin,
            action: 'auth.logout',
            outcome: 'success',
            requestId: req.id,
          });
        }
      }
      res.clearCookie(SESSION_COOKIE, { ...cookieOptions(secure, true), maxAge: undefined });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.post('/forgot', (_req, res) =>
    res.status(503).json({
      error: { code: 'RESET_EMAIL_UNAVAILABLE', message: 'Password reset email is not configured. Contact the system operator.' },
    }),
  );

  router.post('/reset', (_req, res) =>
    res.status(503).json({
      error: { code: 'RESET_EMAIL_UNAVAILABLE', message: 'Password reset email is not configured. Contact the system operator.' },
    }),
  );

  return router;
}

export { SESSION_COOKIE };
