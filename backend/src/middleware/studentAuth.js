import { getFirebaseServices } from '../config/firebase.js';
import { logEvent } from '../security/log.js';

function extractBearerToken(req) {
  const header = req.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return { hasHeader: Boolean(header.trim()), token: match?.[1]?.trim() || '' };
}

export function createStudentAuthMiddleware({ getServices = getFirebaseServices, verifyIdToken } = {}) {
  return async (req, res, next) => {
    try {
      const services = typeof verifyIdToken === 'function' ? { auth: { verifyIdToken } } : getServices();
      if (!services?.auth) {
        return res.status(503).json({
          error: {
            code: 'FIREBASE_NOT_CONFIGURED',
            message: 'Student authentication service is not configured yet.',
          },
        });
      }

      const { token } = extractBearerToken(req);
      if (!token || token.length > 4096) {
        return res.status(401).json({
          error: {
            code: 'STUDENT_AUTH_REQUIRED',
            message: 'Student authentication token is required.',
          },
        });
      }

      const decoded = await services.auth.verifyIdToken(token, true);
      if (!decoded?.uid) {
        return res.status(401).json({
          error: {
            code: 'INVALID_STUDENT_TOKEN',
            message: 'Invalid student authentication token.',
          },
        });
      }

      // Enforce strict separation between student tokens and admin accounts.
      if (decoded.role === 'admin' || decoded.admin === true) {
        return res.status(403).json({
          error: {
            code: 'ROLE_SEPARATION_ENFORCED',
            message: 'Administrator accounts cannot access student endpoints with this token.',
          },
        });
      }

      req.student = {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '',
        name: typeof decoded.name === 'string' ? decoded.name : '',
        role: 'student',
        emailVerified: Boolean(decoded.email_verified),
      };
      req.firebaseServices = services;
      return next();
    } catch (error) {
      logEvent('warn', 'student.auth.failed', {
        requestId: req.id,
        errorCode: typeof error?.code === 'string' ? error.code : 'AUTH_ERROR',
      });
      return res.status(401).json({
        error: {
          code: 'INVALID_STUDENT_TOKEN',
          message: 'Your student session is invalid or expired. Please sign in again.',
        },
      });
    }
  };
}

export function createOptionalStudentAuthMiddleware({ getServices = getFirebaseServices, verifyIdToken } = {}) {
  return async (req, res, next) => {
    const { hasHeader, token } = extractBearerToken(req);
    if (!hasHeader) {
      req.student = null;
      return next();
    }

    const services = typeof verifyIdToken === 'function' ? { auth: { verifyIdToken } } : getServices();
    if (!services?.auth) {
      return res.status(503).json({
        error: {
          code: 'FIREBASE_NOT_CONFIGURED',
          message: 'Student authentication service is not configured yet.',
        },
      });
    }

    if (!token || token.length > 4096) {
      return res.status(401).json({
        error: {
          code: 'INVALID_STUDENT_TOKEN',
          message: 'Invalid student authentication token.',
        },
      });
    }

    try {
      const decoded = await services.auth.verifyIdToken(token, true);
      if (!decoded?.uid || decoded.role === 'admin' || decoded.admin === true) {
        return res.status(401).json({
          error: {
            code: 'INVALID_STUDENT_TOKEN',
            message: 'Invalid student authentication token.',
          },
        });
      }
      req.student = {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '',
        name: typeof decoded.name === 'string' ? decoded.name : '',
        role: 'student',
        emailVerified: Boolean(decoded.email_verified),
      };
      req.firebaseServices = services;
      return next();
    } catch {
      return res.status(401).json({
        error: {
          code: 'INVALID_STUDENT_TOKEN',
          message: 'Your student session is invalid or expired.',
        },
      });
    }
  };
}
