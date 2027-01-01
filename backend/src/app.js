import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { getFirebaseServices, getFirebaseState, getFirestoreDb } from './config/firebase.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createAdminRouter, createPublicRouter } from './routes/content.js';
import { createStudentRouter } from './routes/student.js';
import { logEvent } from './security/log.js';

export function createApp(options = {}) {
  const app = express();
  const config = options.env || env;
  const resolveDb = options.getDb || (() => (options.getFirebaseServices?.()?.db ?? getFirestoreDb()));
  const state = options.getDatabaseState || (() => (getFirebaseState() === 'configured' || Boolean(resolveDb()) ? 'connected' : 'not_configured'));
  const ready = () => {
    const s = state();
    return s === 'connected' || s === 'configured';
  };

  if (Number.isInteger(config.trustProxyHops) && config.trustProxyHops > 0) {
    app.set('trust proxy', config.trustProxyHops);
  }
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: config.clientOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Authorization'],
    }),
  );
  app.use((req, res, next) => {
    const incomingId = req.get('x-request-id');
    req.id = typeof incomingId === 'string' && /^[\w.:-]{1,80}$/.test(incomingId) ? incomingId : crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });
  app.use(express.json({ limit: '100kb', strict: true }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));

  app.use('/api/v1', createHealthRouter(state));
  app.use(
    '/api/v1/auth',
    rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }),
    createAuthRouter({
      getDb: resolveDb,
      authRepo: options.authRepo,
      secure: config.nodeEnv === 'production',
      origin: config.clientOrigin,
      dbReady: ready,
    }),
  );
  app.use(
    '/api/v1/public',
    createPublicRouter({
      getDb: resolveDb,
      contentRepo: options.contentRepo,
      examRepo: options.examRepo,
      getFirebaseServices: options.getFirebaseServices || getFirebaseServices,
      verifyStudentIdToken: options.verifyStudentIdToken,
      storageDir: options.storageDir || config.documentStorageDir,
      dbReady: ready,
    }),
  );
  app.use(
    '/api/v1/student',
    createStudentRouter({
      getServices: options.getFirebaseServices || getFirebaseServices,
      verifyIdToken: options.verifyStudentIdToken,
      studentRepo: options.studentRepo,
      examRepo: options.examRepo,
    }),
  );
  app.use(
    '/api/v1/admin',
    createAdminRouter({
      getDb: resolveDb,
      contentRepo: options.contentRepo,
      authRepo: options.authRepo,
      studentRepo: options.studentRepo,
      storageDir: options.storageDir || config.documentStorageDir,
      secure: config.nodeEnv === 'production',
      dbReady: ready,
    }),
  );

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } }));
  app.use((error, req, res, _next) => {
    const status =
      error?.code === 'LIMIT_FILE_SIZE' || error?.type === 'entity.too.large'
        ? 413
        : error?.status === 415
          ? 415
          : error?.type === 'entity.parse.failed'
            ? 400
            : error?.code === 'INVALID_INPUT'
              ? 400
              : 500;
    logEvent(status >= 500 ? 'error' : 'warn', 'http.request.failed', {
      requestId: req.id,
      method: req.method,
      path: req.path,
      status,
      errorName: error?.name || 'Error',
      errorCode: typeof error?.code === 'string' ? error.code : undefined,
    });
    if (error?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'PDF files must be 25 MB or smaller.' } });
    }
    if (error?.status === 415) {
      return res.status(415).json({ error: { code: 'INVALID_FILE_TYPE', message: error.message || 'Only PDF files are accepted.' } });
    }
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
    }
    if (error?.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: error.message || 'The submitted data is invalid.' } });
    }
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.', requestId: req.id } });
  });

  return app;
}

const app = createApp();
export default app;
