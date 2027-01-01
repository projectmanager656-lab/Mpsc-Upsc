import { Router } from 'express';
import { getFirebaseServices } from '../config/firebase.js';
import { createStudentAuthMiddleware } from '../middleware/studentAuth.js';
import { createExamRepository, createStudentRepository } from '../repositories/firestore/index.js';
import { logEvent } from '../security/log.js';

const PREPARING_FOR_OPTIONS = ['MPSC', 'UPSC', 'Both MPSC & UPSC'];
const PREFERRED_LANGUAGES = ['English', 'Marathi'];
const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/;
const FORBIDDEN_FIELDS = new Set(['role', 'isAdmin', 'admin', 'status', 'password', 'passwordHash', 'uid']);
const ALLOWED_FIELDS = new Set(['fullName', 'mobileNumber', 'preparingFor', 'preferredLanguage']);

function validateProfilePayload(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid profile payload.' };
  }
  const keys = Object.keys(body);
  if (keys.some((key) => FORBIDDEN_FIELDS.has(key) || !ALLOWED_FIELDS.has(key))) {
    return { error: 'Unsupported or restricted profile field submitted.' };
  }

  const cleaned = {};
  if (!partial || Object.hasOwn(body, 'fullName')) {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (fullName.length < 2 || fullName.length > 120) {
      return { error: 'Full name must be between 2 and 120 characters.' };
    }
    cleaned.fullName = fullName;
  }

  if (!partial || Object.hasOwn(body, 'mobileNumber')) {
    const mobile = typeof body.mobileNumber === 'string' ? body.mobileNumber.replace(/\s+/g, '') : '';
    if (!INDIAN_MOBILE_PATTERN.test(mobile)) {
      return { error: 'Enter a valid 10-digit Indian mobile number.' };
    }
    cleaned.mobileNumber = mobile;
  }

  if (Object.hasOwn(body, 'preparingFor') && body.preparingFor !== '') {
    if (!PREPARING_FOR_OPTIONS.includes(body.preparingFor)) {
      return { error: 'Select MPSC, UPSC, or Both MPSC & UPSC.' };
    }
    cleaned.preparingFor = body.preparingFor;
  } else if (!partial) {
    cleaned.preparingFor = 'Both MPSC & UPSC';
  }

  if (Object.hasOwn(body, 'preferredLanguage') && body.preferredLanguage !== '') {
    if (!PREFERRED_LANGUAGES.includes(body.preferredLanguage)) {
      return { error: 'Preferred language must be English or Marathi.' };
    }
    cleaned.preferredLanguage = body.preferredLanguage;
  } else if (!partial) {
    cleaned.preferredLanguage = 'English';
  }

  if (partial && Object.keys(cleaned).length === 0) {
    return { error: 'Provide at least one profile field to update.' };
  }

  return { cleaned };
}

function validateSavedItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!id || id.length > 180 || !title || title.length > 300) return null;
  const type = typeof item.type === 'string' ? item.type.trim().slice(0, 40) : 'page';
  const path = typeof item.path === 'string' && item.path.startsWith('/') ? item.path.slice(0, 240) : '/';
  return {
    id,
    type,
    path,
    title,
    description: typeof item.description === 'string' ? item.description.slice(0, 600) : '',
    recordId: typeof item.recordId === 'string' ? item.recordId.slice(0, 128) : undefined,
    questionId: typeof item.questionId === 'string' ? item.questionId.slice(0, 128) : undefined,
    setId: typeof item.setId === 'string' ? item.setId.slice(0, 128) : undefined,
    savedAt: Number.isFinite(Number(item.savedAt)) ? Number(item.savedAt) : Date.now(),
  };
}

function serializeProfile(uid, studentAuth, data = {}) {
  return {
    uid,
    fullName: data.fullName || studentAuth.name || '',
    email: data.email || studentAuth.email || '',
    mobileNumber: data.mobileNumber || '',
    preparingFor: data.preparingFor || 'Both MPSC & UPSC',
    preferredLanguage: data.preferredLanguage || 'English',
    role: 'student',
    status: data.status || 'active',
    emailVerified: Boolean(studentAuth.emailVerified || data.emailVerified),
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  };
}

const rounded = (v) => Math.round((Number(v) || 0) * 100) / 100;

export function createStudentRouter({
  getServices = getFirebaseServices,
  verifyIdToken,
  studentRepo,
  examRepo,
} = {}) {
  const router = Router();
  const authenticate = createStudentAuthMiddleware({ getServices, verifyIdToken });
  router.use(authenticate);

  const resolveServices = (req) => {
    const services = req.firebaseServices?.db ? req.firebaseServices : getServices();
    return services?.db ? services : null;
  };

  const resolveRepos = (req) => {
    const services = resolveServices(req);
    const db = services?.db || null;
    if (!db && !studentRepo) return { services: null, sRepo: null, eRepo: null };
    return {
      services,
      sRepo: studentRepo || createStudentRepository({ getDb: () => db }),
      eRepo: examRepo || createExamRepository({ getDb: () => db }),
    };
  };

  router.get('/profile', async (req, res, next) => {
    try {
      const { sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }
      const data = await sRepo.getProfile(req.student.uid);
      return res.json({ profile: serializeProfile(req.student.uid, req.student, data || {}) });
    } catch (error) {
      return next(error);
    }
  });

  const upsertProfile = (partial) => async (req, res, next) => {
    try {
      const { services, sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }

      const existing = await sRepo.getProfile(req.student.uid);
      if (existing?.status === 'suspended') {
        return res.status(403).json({
          error: { code: 'ACCOUNT_SUSPENDED', message: 'This student account is suspended. Contact support.' },
        });
      }

      const { cleaned, error } = validateProfilePayload(req.body, { partial });
      if (error) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: error } });
      }

      const { existed, profile } = await sRepo.upsertProfile(
        req.student.uid,
        req.student.email,
        cleaned,
        req.student.emailVerified,
      );

      if (typeof services?.auth?.setCustomUserClaims === 'function') {
        await services.auth.setCustomUserClaims(req.student.uid, { role: 'student' }).catch(() => {});
      }

      logEvent('info', existed ? 'student.profile.updated' : 'student.profile.created', {
        requestId: req.id,
        uid: req.student.uid,
      });

      return res.status(existed ? 200 : 201).json({
        profile: serializeProfile(req.student.uid, req.student, profile),
      });
    } catch (error) {
      return next(error);
    }
  };

  router.post('/profile', upsertProfile(false));
  router.patch('/profile', upsertProfile(true));

  router.get('/dashboard', async (req, res, next) => {
    try {
      const { sRepo, eRepo } = resolveRepos(req);
      if (!sRepo || !eRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }

      const [profileData, savedItems, attempts] = await Promise.all([
        sRepo.getProfile(req.student.uid),
        sRepo.listSavedItems(req.student.uid),
        eRepo.listSubmittedForProgress({ uid: req.student.uid }),
      ]);

      const totalExams = attempts.length;
      const totalMarks = attempts.reduce((sum, a) => sum + (Number(a.result?.marks) || 0), 0);
      const totalAccuracy = attempts.reduce((sum, a) => sum + (Number(a.result?.accuracy) || 0), 0);

      const recentActivity = [
        ...attempts.slice(0, 5).map((attempt) => ({
          kind: 'exam',
          id: attempt._id,
          title: attempt.setTitle,
          meta: `${attempt.exam} · ${attempt.result?.marks || 0}/${attempt.result?.maxMarks || 0} (${attempt.result?.accuracy || 0}%)`,
          at: attempt.submittedAt,
          path: `/practice/history/${attempt._id}`,
        })),
        ...savedItems.slice(0, 5).map((item) => ({
          kind: 'saved',
          id: item.id,
          title: item.title,
          meta: item.type,
          at: item.savedAt ? new Date(item.savedAt).toISOString() : item.updatedAt,
          path: item.path || '/saved',
        })),
      ]
        .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
        .slice(0, 8);

      return res.json({
        profile: serializeProfile(req.student.uid, req.student, profileData || {}),
        stats: {
          totalExams,
          averageMarks: totalExams ? rounded(totalMarks / totalExams) : 0,
          averageAccuracy: totalExams ? rounded(totalAccuracy / totalExams) : 0,
          savedCount: savedItems.length,
        },
        recentActivity,
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/saved-items', async (req, res, next) => {
    try {
      const { sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }
      const items = await sRepo.listSavedItems(req.student.uid);
      return res.json({ items });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/saved-items', async (req, res, next) => {
    try {
      const { sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }

      const rawList = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [req.body];
      const validated = rawList.map(validateSavedItem).filter(Boolean);
      if (!validated.length) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Valid saved item payload is required.' } });
      }

      await Promise.all(validated.map((entry) => sRepo.upsertSavedItem(req.student.uid, entry)));
      const items = await sRepo.listSavedItems(req.student.uid);
      return res.status(201).json({ items });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/saved-items/:itemId', async (req, res, next) => {
    try {
      const { sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }
      await sRepo.removeSavedItem(req.student.uid, req.params.itemId);
      const items = await sRepo.listSavedItems(req.student.uid);
      return res.json({ items });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/saved-items', async (req, res, next) => {
    try {
      const { sRepo } = resolveRepos(req);
      if (!sRepo) {
        return res.status(503).json({
          error: { code: 'FIREBASE_NOT_CONFIGURED', message: 'Firestore is not configured yet.' },
        });
      }
      await sRepo.clearSavedItems(req.student.uid);
      return res.json({ items: [] });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
