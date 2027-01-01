import { Router } from 'express';
import { createReadStream, chmodSync, lstatSync, mkdirSync } from 'node:fs';
import { chmod, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { getFirebaseServices, getFirestoreDb } from '../config/firebase.js';
import { createOptionalStudentAuthMiddleware } from '../middleware/studentAuth.js';
import {
  createAdminAuthRepository,
  createContentRepository,
  createExamRepository,
  createStudentRepository,
  isValidFirestoreId,
  normalizeSearchQuery,
  searchTokens,
} from '../repositories/firestore/index.js';
import { digest, randomToken } from '../security/passwords.js';

export { normalizeSearchQuery, searchTokens };

const PUBLIC_TYPES = new Set(['papers', 'syllabus', 'mcqs', 'practice-sets', 'current-affairs', 'resources', 'categories', 'examinations']);
const ADMIN_CONTENT_TYPES = ['examinations', 'papers', 'syllabus', 'mcqs', 'practice-sets', 'current-affairs', 'resources', 'categories', 'settings'];

const fields = {
  examinations: ['exam', 'stages', 'years', 'paperNames', 'active'],
  papers: ['exam', 'stage', 'year', 'paper', 'language', 'set', 'paperUrl', 'documentId', 'sourceUrl', 'rights', 'answerKey'],
  syllabus: ['exam', 'stage', 'year', 'subjects', 'officialPdfUrl', 'sourceUrl', 'documentId', 'previousVersion'],
  mcqs: ['question', 'options', 'correctAnswer', 'explanation', 'reference', 'subject', 'topic', 'exam', 'language'],
  'practice-sets': ['title', 'exam', 'stage', 'questions', 'language', 'subject', 'topic', 'questionCount', 'durationMinutes', 'marksPerQuestion', 'negativeMarking', 'randomizeQuestions', 'randomizeOptions'],
  'current-affairs': ['title', 'text', 'sourceUrl', 'language', 'exams', 'subjectTags', 'publishedForDate'],
  resources: ['title', 'description', 'sourceUrl', 'documentId', 'language', 'exam', 'category'],
  categories: ['name', 'type', 'parent', 'exam', 'order', 'active'],
  settings: ['key', 'websiteTitle', 'logoUrl', 'footerText', 'disclaimer', 'privacyText', 'contactEmail', 'supportedLanguages'],
};

const searchableTypes = ['papers', 'answer-keys', 'syllabus', 'practice-sets', 'current-affairs', 'resources'];
const participantIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.toString() : '';
  } catch {
    return '';
  }
}

function storedDocumentPath(directory, storageKey) {
  return typeof storageKey === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.pdf$/i.test(storageKey)
    ? path.join(directory, storageKey)
    : null;
}

function cleanBody(type, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const allowed = fields[type];
  if (!allowed || Object.keys(body).some((key) => !allowed.includes(key))) return null;
  const cleaned = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key)));
  if (type === 'papers' && Object.hasOwn(cleaned, 'answerKey')) {
    const key = cleaned.answerKey;
    if (!key || typeof key !== 'object' || Array.isArray(key) || Object.keys(key).some((field) => !['status', 'url', 'sourceUrl', 'documentId', 'issueDate', 'history'].includes(field))) {
      return null;
    }
    cleaned.answerKey = {
      ...key,
      workflowStatus: 'draft',
      publishedAt: null,
      sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null },
    };
  }
  return cleaned;
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function normalizeExamInput(input, questionSnapshot) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !['answers', 'markedForReview'].includes(key)) ||
    !Array.isArray(input.answers) ||
    !Array.isArray(input.markedForReview || [])
  ) {
    return null;
  }
  if (input.answers.length > questionSnapshot.length || (input.markedForReview || []).length > questionSnapshot.length) {
    return null;
  }
  const questionIds = new Set(questionSnapshot.map((question) => String(question.question)));
  const seen = new Set();
  const answers = [];
  for (const answer of input.answers) {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) || Object.keys(answer).some((key) => !['questionId', 'selectedIndex'].includes(key))) {
      return null;
    }
    const questionId = String(answer.questionId);
    if (!questionIds.has(questionId) || seen.has(questionId) || !Number.isInteger(answer.selectedIndex) || answer.selectedIndex < 0 || answer.selectedIndex > 3) {
      return null;
    }
    seen.add(questionId);
    answers.push({ question: questionId, selectedIndex: answer.selectedIndex });
  }
  const marked = new Set();
  for (const questionId of input.markedForReview || []) {
    const id = String(questionId);
    if (!questionIds.has(id) || marked.has(id)) return null;
    marked.add(id);
  }
  return { answers, markedForReview: [...marked] };
}

export function calculateExamResult({ questionSnapshot, answers, marksPerQuestion, negativeMarking, startedAt, expiresAt, now = new Date() }) {
  const answerById = new Map(answers.map((answer) => [String(answer.question), answer.selectedIndex]));
  const review = questionSnapshot.map((question) => {
    const selectedIndex = answerById.get(String(question.question));
    const correctIndex = question.optionOrder.indexOf(question.correctIndex);
    const attempted = selectedIndex !== undefined;
    const correct = attempted && selectedIndex === correctIndex;
    return {
      questionId: String(question.question),
      prompt: question.prompt,
      options: question.optionOrder.map((index) => question.options[index]),
      selectedIndex: attempted ? selectedIndex : null,
      correctIndex,
      attempted,
      correct,
      subject: question.subject || 'Uncategorised',
      topic: question.topic || '',
      explanation: question.explanation,
      reference: question.reference || '',
    };
  });
  const attempted = review.filter((question) => question.attempted).length;
  const correct = review.filter((question) => question.correct).length;
  const incorrect = attempted - correct;
  const subjectMap = new Map();
  for (const question of review) {
    const stats = subjectMap.get(question.subject) || { subject: question.subject, total: 0, attempted: 0, correct: 0, incorrect: 0, unanswered: 0, marks: 0 };
    stats.total += 1;
    if (!question.attempted) {
      stats.unanswered += 1;
    } else if (question.correct) {
      stats.attempted += 1;
      stats.correct += 1;
      stats.marks += marksPerQuestion;
    } else {
      stats.attempted += 1;
      stats.incorrect += 1;
      stats.marks -= negativeMarking;
    }
    subjectMap.set(question.subject, stats);
  }
  const rawMarks = correct * marksPerQuestion - incorrect * negativeMarking;
  const elapsed = Math.max(0, Math.floor((new Date(now).getTime() - new Date(startedAt).getTime()) / 1000));
  const duration = Math.max(0, Math.floor((new Date(expiresAt).getTime() - new Date(startedAt).getTime()) / 1000));
  return {
    totalQuestions: review.length,
    attempted,
    correct,
    incorrect,
    unanswered: review.length - attempted,
    marks: Math.round(rawMarks * 100) / 100,
    maxMarks: Math.round(review.length * marksPerQuestion * 100) / 100,
    accuracy: attempted ? Math.round((correct / attempted) * 10000) / 100 : 0,
    timeTakenSeconds: Math.min(elapsed, duration),
    subjectAnalysis: [...subjectMap.values()].map((stats) => ({
      ...stats,
      marks: Math.round(stats.marks * 100) / 100,
      accuracy: stats.attempted ? Math.round((stats.correct / stats.attempted) * 10000) / 100 : 0,
    })),
    review,
  };
}

function publicExam(attempt, attemptToken) {
  const base = {
    id: String(attempt._id),
    attemptToken,
    setTitle: attempt.setTitle,
    exam: attempt.exam,
    stage: attempt.stage,
    status: attempt.status,
    durationSeconds: attempt.durationSeconds,
    marksPerQuestion: attempt.marksPerQuestion,
    negativeMarking: attempt.negativeMarking,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
  };
  if (attempt.status !== 'in_progress') return { ...base, result: attempt.result };
  return {
    ...base,
    questions: attempt.questionSnapshot.map((question) => ({
      id: String(question.question),
      prompt: question.prompt,
      options: question.optionOrder.map((index) => question.options[index]),
      subject: question.subject,
      topic: question.topic,
    })),
    answers: (attempt.answers || []).map((answer) => ({ questionId: String(answer.question), selectedIndex: answer.selectedIndex })),
    markedForReview: (attempt.markedForReview || []).map(String),
  };
}

const rounded = (value) => Math.round((Number(value) || 0) * 100) / 100;
function performanceStatus(accuracy, count, minimum) {
  if (count < minimum) return 'insufficient_data';
  if (accuracy >= 75) return 'strong';
  if (accuracy >= 50) return 'average';
  return 'needs_improvement';
}

export function buildProgressData(attempts) {
  const subjectStats = new Map();
  const topicStats = new Map();
  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let unanswered = 0;
  let seconds = 0;
  let totalMarks = 0;
  let highestScore = null;

  for (const attempt of attempts) {
    const result = attempt.result || {};
    attempted += Number(result.attempted) || 0;
    correct += Number(result.correct) || 0;
    incorrect += Number(result.incorrect) || 0;
    unanswered += Number(result.unanswered) || 0;
    seconds += Number(result.timeTakenSeconds) || 0;
    totalMarks += Number(result.marks) || 0;
    highestScore = highestScore === null ? Number(result.marks) || 0 : Math.max(highestScore, Number(result.marks) || 0);

    for (const subject of result.subjectAnalysis || []) {
      const key = String(subject.subject || 'Uncategorised');
      const stats = subjectStats.get(key) || { subject: key, examsAttempted: 0, totalQuestions: 0, questionsAttempted: 0, correct: 0, incorrect: 0, unanswered: 0, marksTotal: 0 };
      stats.examsAttempted += 1;
      stats.totalQuestions += Number(subject.total) || 0;
      stats.questionsAttempted += Number(subject.attempted) || 0;
      stats.correct += Number(subject.correct) || 0;
      stats.incorrect += Number(subject.incorrect) || 0;
      stats.unanswered += Number(subject.unanswered) || 0;
      stats.marksTotal += Number(subject.marks) || 0;
      subjectStats.set(key, stats);
    }

    for (const question of result.review || []) {
      if (!question.topic) continue;
      const subject = String(question.subject || 'Uncategorised');
      const key = `${subject}\u0000${question.topic}`;
      const stats = topicStats.get(key) || { subject, topic: String(question.topic), attemptIds: new Set(), totalQuestions: 0, questionsAttempted: 0, correct: 0, incorrect: 0, unanswered: 0 };
      stats.attemptIds.add(String(attempt._id));
      stats.totalQuestions += 1;
      if (question.attempted) {
        stats.questionsAttempted += 1;
        if (question.correct) stats.correct += 1;
        else stats.incorrect += 1;
      } else {
        stats.unanswered += 1;
      }
      topicStats.set(key, stats);
    }
  }

  const subjects = [...subjectStats.values()]
    .map((stats) => {
      const accuracy = stats.questionsAttempted ? rounded((stats.correct / stats.questionsAttempted) * 100) : 0;
      return {
        subject: stats.subject,
        examsAttempted: stats.examsAttempted,
        totalQuestions: stats.totalQuestions,
        questionsAttempted: stats.questionsAttempted,
        correct: stats.correct,
        incorrect: stats.incorrect,
        unanswered: stats.unanswered,
        accuracy,
        averageMarks: rounded(stats.marksTotal / stats.examsAttempted),
        performanceStatus: stats.questionsAttempted ? performanceStatus(accuracy, stats.examsAttempted, 2) : 'insufficient_data',
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const topics = [...topicStats.values()]
    .map((stats) => {
      const accuracy = stats.questionsAttempted ? rounded((stats.correct / stats.questionsAttempted) * 100) : 0;
      return {
        subject: stats.subject,
        topic: stats.topic,
        examsAttempted: stats.attemptIds.size,
        totalQuestions: stats.totalQuestions,
        questionsAttempted: stats.questionsAttempted,
        correct: stats.correct,
        incorrect: stats.incorrect,
        unanswered: stats.unanswered,
        accuracy,
        performanceStatus: performanceStatus(accuracy, stats.questionsAttempted, 3),
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy || a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic));

  const count = attempts.length;
  const recentAttempts = [...attempts]
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
    .slice(0, 20)
    .map((attempt) => ({
      id: String(attempt._id),
      setTitle: attempt.setTitle,
      exam: attempt.exam,
      stage: attempt.stage,
      submittedAt: attempt.submittedAt,
      marks: Number(attempt.result?.marks) || 0,
      maxMarks: Number(attempt.result?.maxMarks) || 0,
      scorePercent: attempt.result?.maxMarks ? rounded((attempt.result.marks / attempt.result.maxMarks) * 100) : 0,
      accuracy: Number(attempt.result?.accuracy) || 0,
      attempted: Number(attempt.result?.attempted) || 0,
      correct: Number(attempt.result?.correct) || 0,
      incorrect: Number(attempt.result?.incorrect) || 0,
      unanswered: Number(attempt.result?.unanswered) || 0,
      timeTakenSeconds: Number(attempt.result?.timeTakenSeconds) || 0,
      subjects: (attempt.result?.subjectAnalysis || []).map((subject) => subject.subject),
    }));

  const trend = [...recentAttempts].reverse().map(({ id, setTitle, submittedAt, marks, maxMarks, scorePercent, accuracy }) => ({ id, setTitle, submittedAt, marks, maxMarks, scorePercent, accuracy }));
  const eligibleSubjects = subjects.filter((subject) => subject.examsAttempted >= 2 && subject.questionsAttempted > 0);
  const bestSubject = eligibleSubjects.reduce((best, subject) => (!best || subject.accuracy > best.accuracy ? subject : best), null);
  return {
    summary: {
      totalExams: count,
      averageMarks: count ? rounded(totalMarks / count) : 0,
      averageAccuracy: count ? rounded(attempts.reduce((sum, attempt) => sum + (Number(attempt.result?.accuracy) || 0), 0) / count) : 0,
      highestScore: count ? rounded(highestScore) : 0,
      totalQuestionsAttempted: attempted,
      totalCorrect: correct,
      totalIncorrect: incorrect,
      totalUnanswered: unanswered,
      totalTimeSeconds: seconds,
    },
    subjects,
    topics,
    bestSubject: bestSubject ? bestSubject.subject : null,
    recentAttempts,
    trend,
  };
}

const cookie = (req, key) => {
  try {
    return Object.fromEntries(
      String(req.headers.cookie || '')
        .split(';')
        .map((part) => {
          const i = part.indexOf('=');
          return [decodeURIComponent(part.slice(0, i).trim()), decodeURIComponent(part.slice(i + 1).trim())];
        }),
    )[key];
  } catch {
    return undefined;
  }
};

export function createPublicRouter({
  getDb = getFirestoreDb,
  contentRepo,
  examRepo,
  getFirebaseServices: resolveFirebase = getFirebaseServices,
  verifyStudentIdToken,
  storageDir = env.documentStorageDir,
  dbReady = () => Boolean(getDb()),
} = {}) {
  const router = Router();
  const cRepo = contentRepo || createContentRepository({ getDb });
  const eRepo = examRepo || createExamRepository({ getDb });
  const optionalStudentAuth = createOptionalStudentAuthMiddleware({
    getServices: resolveFirebase,
    verifyIdToken: verifyStudentIdToken,
  });

  const list = async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Content is temporarily unavailable.' } });
      const type = req.params.type;
      if (!PUBLIC_TYPES.has(type)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
      const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
      const page = Math.max(Number(req.query.page) || 1, 1);
      const data = await cRepo.listPublic(type, req.query, { page, limit });
      if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
      res.json(data);
    } catch (error) {
      next(error);
    }
  };

  router.get('/papers', (req, res, next) => { req.params.type = 'papers'; return list(req, res, next); });
  router.get('/syllabus', (req, res, next) => { req.params.type = 'syllabus'; return list(req, res, next); });
  router.get('/mcqs', (req, res, next) => { req.params.type = 'mcqs'; return list(req, res, next); });
  router.get('/practice-sets', (req, res, next) => { req.params.type = 'practice-sets'; return list(req, res, next); });
  router.get('/current-affairs', (req, res, next) => { req.params.type = 'current-affairs'; return list(req, res, next); });
  router.get('/resources', (req, res, next) => { req.params.type = 'resources'; return list(req, res, next); });
  router.get('/categories', (req, res, next) => { req.params.type = 'categories'; return list(req, res, next); });
  router.get('/examinations', (req, res, next) => { req.params.type = 'examinations'; return list(req, res, next); });

  for (const detailType of ['papers', 'current-affairs', 'resources']) {
    router.get(`/${detailType}/:id`, async (req, res, next) => {
      try {
        if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Content is temporarily unavailable.' } });
        const item = await cRepo.getPublicById(detailType, req.params.id);
        if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content not found.' } });
        return res.json({ item });
      } catch (error) {
        return next(error);
      }
    });
  }

  router.post('/mcqs/:id/check', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Practice checking is temporarily unavailable.' } });
      const selectedIndex = req.body?.selectedIndex;
      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Select an option index between 0 and 3.' } });
      }
      const mcq = await cRepo.getPublishedMcqWithAnswer(req.params.id);
      if (!mcq) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Practice question not found.' } });
      const correct = selectedIndex === Number(mcq.correctAnswer);
      return res.json({
        correct,
        correctAnswer: Number(mcq.correctAnswer),
        explanation: mcq.explanation,
        reference: safeExternalUrl(mcq.reference),
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/exams/start',
    optionalStudentAuth,
    rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }),
    async (req, res, next) => {
      try {
        if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exams are temporarily unavailable.' } });
        const { practiceSetId, participantId } = req.body || {};
        const uid = req.student?.uid || '';
        const hasValidParticipant = participantIdPattern.test(participantId || '');
        if (typeof practiceSetId !== 'string' || !practiceSetId || (!uid && !hasValidParticipant)) {
          return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A published practice set and student session or browser participant ID are required.' } });
        }

        const { set, questions } = await cRepo.getPublishedSetAndQuestions(practiceSetId);
        if (!set) return res.status(404).json({ error: { code: 'SET_NOT_FOUND', message: 'Published practice set not found.' } });

        const byId = new Map(questions.map((q) => [String(q._id), q]));
        let ordered = (set.questions || [])
          .map((id) => byId.get(String(id)))
          .filter((question) => question && (!set.subject || question.subject === set.subject) && (!set.topic || question.topic === set.topic));
        if (set.randomizeQuestions !== false) ordered = shuffled(ordered);
        const limit = Number(set.questionCount) > 0 ? Number(set.questionCount) : ordered.length;
        ordered = ordered.slice(0, limit);
        if (!ordered.length) {
          return res.status(409).json({ error: { code: 'NO_PUBLISHED_QUESTIONS', message: 'This set has no published questions available for this exam.' } });
        }

        const questionSnapshot = ordered.map((question) => ({
          question: question._id,
          prompt: question.question,
          options: question.options,
          correctIndex: question.correctAnswer,
          explanation: question.explanation,
          reference: safeExternalUrl(question.reference),
          subject: question.subject || set.subject || '',
          topic: question.topic || set.topic || '',
          optionOrder: set.randomizeOptions ? shuffled([0, 1, 2, 3]) : [0, 1, 2, 3],
        }));

        const now = new Date();
        const durationSeconds = Math.max(60, Math.min(360 * 60, Math.floor((Number(set.durationMinutes) || 60) * 60)));
        const attemptToken = randomToken();
        const attempt = await eRepo.createAttempt({
          tokenHash: digest(attemptToken),
          uid: uid || null,
          participantHash: hasValidParticipant ? digest(participantId) : '',
          practiceSet: set._id,
          setTitle: set.title,
          exam: set.exam,
          stage: set.stage,
          durationSeconds,
          marksPerQuestion: Number(set.marksPerQuestion) || 0,
          negativeMarking: Number(set.negativeMarking) || 0,
          startedAt: now,
          expiresAt: new Date(now.getTime() + durationSeconds * 1000),
          questionSnapshot,
          answers: [],
          markedForReview: [],
          status: 'in_progress',
        });

        res.status(201).json({ exam: publicExam(attempt, attemptToken) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/exams/progress', optionalStudentAuth, async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Progress is temporarily unavailable.' } });
      const uid = req.student?.uid || '';
      const participantId = String(req.query.participantId || '');
      const hasValidParticipant = participantIdPattern.test(participantId);
      if (!uid && !hasValidParticipant) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A valid browser participant ID or signed-in student session is required.' } });
      }
      const attempts = await eRepo.listSubmittedForProgress({
        uid,
        participantHash: hasValidParticipant ? digest(participantId) : '',
      });
      res.json(buildProgressData(attempts));
    } catch (error) {
      next(error);
    }
  });

  router.get('/exams/history', optionalStudentAuth, async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam history is temporarily unavailable.' } });
      const uid = req.student?.uid || '';
      const participantId = String(req.query.participantId || '');
      const hasValidParticipant = participantIdPattern.test(participantId);
      if (!uid && !hasValidParticipant) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A valid browser participant ID or signed-in student session is required.' } });
      }
      const attempts = await eRepo.listHistory({
        uid,
        participantHash: hasValidParticipant ? digest(participantId) : '',
        limit: 50,
      });
      res.json({
        items: attempts.map((attempt) => ({
          id: String(attempt._id),
          setTitle: attempt.setTitle,
          exam: attempt.exam,
          stage: attempt.stage,
          status: attempt.status,
          submittedAt: attempt.submittedAt,
          result: {
            marks: attempt.result?.marks || 0,
            maxMarks: attempt.result?.maxMarks || 0,
            accuracy: attempt.result?.accuracy || 0,
            correct: attempt.result?.correct || 0,
            incorrect: attempt.result?.incorrect || 0,
            unanswered: attempt.result?.unanswered || 0,
            timeTakenSeconds: attempt.result?.timeTakenSeconds || 0,
          },
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/exams/history/:attemptId', optionalStudentAuth, async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam review is temporarily unavailable.' } });
      const uid = req.student?.uid || '';
      const participantId = String(req.query.participantId || '');
      const hasValidParticipant = participantIdPattern.test(participantId);
      if ((!uid && !hasValidParticipant) || !isValidFirestoreId(req.params.attemptId)) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Submitted examination not found.' } });
      }
      const attempt = await eRepo.getHistoryDetail({
        attemptId: req.params.attemptId,
        uid,
        participantHash: hasValidParticipant ? digest(participantId) : '',
      });
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Submitted examination not found.' } });
      res.json({
        exam: {
          id: String(attempt._id),
          setTitle: attempt.setTitle,
          exam: attempt.exam,
          stage: attempt.stage,
          status: attempt.status,
          startedAt: attempt.startedAt,
          submittedAt: attempt.submittedAt,
          result: attempt.result,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/exams/:token', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam attempts are temporarily unavailable.' } });
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(req.params.token)) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      }
      const attempt = await eRepo.getByTokenHash(digest(req.params.token));
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      res.json({ exam: publicExam(attempt, req.params.token) });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/exams/:token/answers', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam answers could not be saved.' } });
      const attempt = await eRepo.getByTokenHash(digest(req.params.token));
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      if (attempt.status !== 'in_progress' || new Date(attempt.expiresAt) <= new Date()) {
        return res.status(409).json({ error: { code: 'EXAM_EXPIRED', message: 'This exam is no longer accepting responses.' } });
      }
      const normalized = normalizeExamInput(req.body, attempt.questionSnapshot);
      if (!normalized) return res.status(400).json({ error: { code: 'INVALID_ANSWERS', message: 'Answer choices or question IDs are invalid.' } });
      const outcome = await eRepo.saveProgress(digest(req.params.token), normalized);
      if (outcome.status === 'not_found') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      if (outcome.status !== 'saved') return res.status(409).json({ error: { code: 'EXAM_EXPIRED', message: 'This exam is no longer accepting responses.' } });
      res.json({ saved: true });
    } catch (error) {
      next(error);
    }
  });

  router.post('/exams/:token/submit', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam submission is temporarily unavailable.' } });
      const outcome = await eRepo.submitAttempt(digest(req.params.token), (current) => {
        const normalized = normalizeExamInput(req.body, current.questionSnapshot);
        if (!normalized) {
          return { error: 'INVALID_ANSWERS', message: 'Answer choices or question IDs are invalid.' };
        }
        const now = new Date();
        const expired = now >= new Date(current.expiresAt);
        const result = calculateExamResult({
          questionSnapshot: current.questionSnapshot,
          answers: normalized.answers,
          marksPerQuestion: current.marksPerQuestion,
          negativeMarking: current.negativeMarking,
          startedAt: current.startedAt,
          expiresAt: current.expiresAt,
          now,
        });
        return {
          update: {
            ...normalized,
            status: expired ? 'expired' : 'submitted',
            submittedAt: now,
            result,
          },
        };
      });

      if (outcome.status === 'not_found') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      if (outcome.status === 'already_submitted') return res.status(409).json({ error: { code: 'DUPLICATE_SUBMISSION', message: 'This exam has already been submitted.' } });
      if (outcome.error) return res.status(400).json({ error: { code: outcome.error, message: outcome.message } });
      res.json({ status: outcome.resultStatus, result: outcome.result });
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Documents are temporarily unavailable.' } });
      const document = await cRepo.getDocumentById(req.params.id, { publishedOnly: true });
      if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const filePath = storedDocumentPath(storageDir, document.storageKey);
      if (!filePath) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const name = String(document.originalName || 'document.pdf').replace(/[\r\n"]/g, '_');
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': String(document.size),
        'Content-Disposition': `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      createReadStream(filePath).on('error', next).pipe(res);
    } catch (error) {
      next(error);
    }
  });

  router.get('/search', async (req, res, next) => {
    try {
      const raw = typeof req.query.q === 'string' ? req.query.q : '';
      if (req.query.q !== undefined && typeof req.query.q !== 'string') {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH', message: 'Search terms must be a single text value.' } });
      }
      if (raw.length > 100) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH', message: 'Search terms must be 100 characters or fewer.' } });
      }
      const text = normalizeSearchQuery(raw);
      if (!text) return res.json({ query: '', items: [], page: 1, limit: 20, total: 0, hasMore: false });
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Search is temporarily unavailable.' } });
      if (req.query.type && !searchableTypes.includes(String(req.query.type))) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The content type filter is invalid.' } });
      }
      if (req.query.category && !isValidFirestoreId(String(req.query.category))) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The category filter is invalid.' } });
      }
      for (const key of ['exam', 'subject', 'stage', 'language']) {
        if (req.query[key] && (typeof req.query[key] !== 'string' || req.query[key].length > 100)) {
          return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: `The ${key} filter is invalid.` } });
        }
      }
      if (req.query.exam && !['MPSC', 'UPSC'].includes(String(req.query.exam).toUpperCase())) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The examination filter is invalid.' } });
      }
      if (req.query.language && !['English', 'Marathi', 'Bilingual'].includes(String(req.query.language))) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The language filter is invalid.' } });
      }
      if (req.query.year && !/^(?:19|20|21)\d{2}$/.test(String(req.query.year))) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The year filter is invalid.' } });
      }
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 20);
      if (!Number.isInteger(page) || page < 1 || page > 10 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        return res.status(400).json({ error: { code: 'INVALID_SEARCH_PAGINATION', message: 'Search page or page size is outside the supported range.' } });
      }
      const payload = await cRepo.searchPublished({ ...req.query, page, limit });
      res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createAdminRouter({
  getDb = getFirestoreDb,
  contentRepo,
  authRepo,
  studentRepo,
  storageDir = env.documentStorageDir,
  dbReady = () => Boolean(getDb()),
} = {}) {
  const router = Router();
  const cRepo = contentRepo || createContentRepository({ getDb });
  const aRepo = authRepo || createAdminAuthRepository({ getDb });
  const sRepo = studentRepo || createStudentRepository({ getDb });

  storageDir = path.resolve(storageDir);
  if (storageDir === path.parse(storageDir).root) {
    throw new Error('DOCUMENT_STORAGE_DIR must be a private directory, not a filesystem root.');
  }
  mkdirSync(storageDir, { recursive: true, mode: 0o700 });
  if (lstatSync(storageDir).isSymbolicLink()) {
    throw new Error('DOCUMENT_STORAGE_DIR cannot be a symbolic link.');
  }
  chmodSync(storageDir, 0o700);

  const upload = multer({
    storage: multer.diskStorage({
      destination: storageDir,
      filename: (_req, _file, callback) => callback(null, `${randomUUID()}.part`),
    }),
    limits: { fileSize: 25 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) =>
      callback(
        file.mimetype === 'application/pdf' ? null : Object.assign(new Error('Only PDF files are accepted.'), { status: 415 }),
        file.mimetype === 'application/pdf',
      ),
  });

  const auth = async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Admin services are temporarily unavailable.' } });
      const token = cookie(req, 'aasha_admin');
      const csrfCookie = cookie(req, 'aasha_csrf');
      const csrfHeader = req.get('x-csrf-token');
      if (!token) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
        return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: 'CSRF token is missing or invalid.' } });
      }
      const session = await aRepo.findActiveSession({ tokenHash: digest(token), csrfHash: digest(csrfHeader) });
      if (!session) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      const admin = await aRepo.findAdminById(session.adminId || session.admin);
      if (!admin) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      req.adminId = admin._id;
      req.session = session;
      next();
    } catch (error) {
      next(error);
    }
  };

  router.use(auth);

  router.post('/documents', rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }), upload.single('file'), async (req, res, next) => {
    let tempPath = req.file?.path;
    let finalPath;
    try {
      if (!req.file) return res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Select a PDF file to upload.' } });
      await chmod(tempPath, 0o600);
      const handle = await open(tempPath, 'r');
      const signature = Buffer.alloc(5);
      await handle.read(signature, 0, 5, 0);
      await handle.close();
      if (signature.toString('ascii') !== '%PDF-') {
        await unlink(tempPath).catch(() => {});
        return res.status(415).json({ error: { code: 'INVALID_PDF', message: 'The uploaded file is not a valid PDF.' } });
      }
      const sha = createHash('sha256');
      for await (const chunk of createReadStream(tempPath)) sha.update(chunk);
      const storageKey = `${randomUUID()}.pdf`;
      finalPath = path.join(storageDir, storageKey);
      await rename(tempPath, finalPath);
      tempPath = null;
      const document = await cRepo.createDocument({
        storageKey,
        originalName: path.basename(req.file.originalname).replace(/[\r\n\0]/g, '_').slice(0, 240) || 'document.pdf',
        mimeType: 'application/pdf',
        size: req.file.size,
        sha256: sha.digest('hex'),
        uploadedBy: req.adminId,
        status: 'draft',
      });
      await aRepo.recordAudit({
        actor: req.adminId,
        action: 'document.upload',
        targetType: 'documents',
        targetId: String(document._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.status(201).json({
        document: {
          id: String(document._id),
          originalName: document.originalName,
          size: document.size,
          mimeType: document.mimeType,
          sha256: document.sha256,
          previewUrl: `/api/v1/admin/documents/${document._id}/preview`,
        },
      });
    } catch (error) {
      if (tempPath) await unlink(tempPath).catch(() => {});
      if (finalPath) await unlink(finalPath).catch(() => {});
      next(error);
    }
  });

  router.get('/documents', async (req, res, next) => {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const data = await cRepo.listDocuments({ page, limit, status: req.query.status ? String(req.query.status) : '' });
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id/preview', async (req, res, next) => {
    try {
      const document = await cRepo.getDocumentById(req.params.id);
      if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const filePath = storedDocumentPath(storageDir, document.storageKey);
      if (!filePath) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="document.pdf"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });
      createReadStream(filePath).on('error', next).pipe(res);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/documents/:id', async (req, res, next) => {
    try {
      const deleted = await cRepo.deleteDocument(req.params.id);
      if (!deleted) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const filePath = storedDocumentPath(storageDir, deleted.storageKey);
      if (filePath) await unlink(filePath).catch(() => {});
      await aRepo.recordAudit({
        actor: req.adminId,
        action: 'document.delete',
        targetType: 'documents',
        targetId: String(req.params.id),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ deleted: true, id: req.params.id });
    } catch (error) {
      next(error);
    }
  });

  router.get('/dashboard', async (_req, res, next) => {
    try {
      const stats = await cRepo.getDashboardStats({
        countBrokenLinks: () => aRepo.countFailedLinkChecks(),
      });
      res.json({ stats });
    } catch (error) {
      next(error);
    }
  });

  router.get('/students', async (req, res, next) => {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const data = await sRepo.listStudents({
        page,
        limit,
        q: typeof req.query.q === 'string' ? req.query.q : '',
        status: typeof req.query.status === 'string' ? req.query.status : '',
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/students/:uid', async (req, res, next) => {
    try {
      const nextStatus = req.body?.status;
      if (!['active', 'suspended'].includes(nextStatus)) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Status must be active or suspended.' } });
      }
      const item = await sRepo.updateStudentStatus(req.params.uid, nextStatus);
      if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Student not found.' } });
      await aRepo.recordAudit({
        actor: req.adminId,
        action: `student.${nextStatus}`,
        targetType: 'students',
        targetId: String(req.params.uid),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ item });
    } catch (error) {
      next(error);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const data = await aRepo.listAuditLogs({
        page,
        limit,
        action: typeof req.query.action === 'string' ? req.query.action : '',
        outcome: typeof req.query.outcome === 'string' ? req.query.outcome : '',
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:type', async (req, res, next) => {
    try {
      const type = req.params.type;
      if (!ADMIN_CONTENT_TYPES.includes(type)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content type not found.' } });
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
      const data = await cRepo.listAdmin(type, req.query, { page, limit });
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:type', async (req, res, next) => {
    try {
      const type = req.params.type;
      const body = cleanBody(type, req.body);
      if (!ADMIN_CONTENT_TYPES.includes(type) || !body || !Object.keys(body).length) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Content type or fields are invalid.' } });
      }
      const outcome = await cRepo.createRecord(type, body, req.adminId);
      if (outcome.error) return res.status(outcome.status || 400).json({ error: { code: 'INVALID_INPUT', message: outcome.error } });
      await aRepo.recordAudit({
        actor: req.adminId,
        action: 'content.create',
        targetType: type,
        targetId: String(outcome.item._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.status(201).json({ item: outcome.item });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:type/:id', async (req, res, next) => {
    try {
      const type = req.params.type;
      const body = cleanBody(type, req.body);
      if (!ADMIN_CONTENT_TYPES.includes(type) || !body || !Object.keys(body).length) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Content type or fields are invalid.' } });
      }
      const outcome = await cRepo.updateRecord(type, req.params.id, body, req.adminId);
      if (outcome.error) {
        const code = outcome.status === 404 ? 'NOT_FOUND' : 'INVALID_INPUT';
        return res.status(outcome.status || 400).json({ error: { code, message: outcome.error } });
      }
      await aRepo.recordAudit({
        actor: req.adminId,
        action: 'content.update',
        targetType: type,
        targetId: String(outcome.item._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ item: outcome.item });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:type/:id', async (req, res, next) => {
    try {
      const type = req.params.type;
      if (!ADMIN_CONTENT_TYPES.includes(type)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content type not found.' } });
      const item = await cRepo.archiveRecord(type, req.params.id);
      if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content not found.' } });
      await aRepo.recordAudit({
        actor: req.adminId,
        action: 'content.archive',
        targetType: type,
        targetId: String(item._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ item });
    } catch (error) {
      next(error);
    }
  });

  const handleWorkflow = (action) => async (req, res, next) => {
    try {
      const type = req.params.type;
      const outcome = await cRepo.transitionWorkflow(type, req.params.id, action, {
        sourceUrl: req.body?.sourceUrl,
        verified: req.body?.verified,
        adminId: req.adminId,
      });
      if (outcome.error) {
        return res.status(outcome.status || 400).json({ error: { code: outcome.code || 'WORKFLOW_ERROR', message: outcome.error } });
      }
      await aRepo.recordAudit({
        actor: req.adminId,
        action: `content.${action === 'check-source' ? 'check' : action}`,
        targetType: type,
        targetId: String(outcome.item._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ item: outcome.item });
    } catch (error) {
      next(error);
    }
  };

  router.post('/:type/:id/preview', handleWorkflow('preview'));
  router.post('/:type/:id/check-source', handleWorkflow('check-source'));
  router.post('/:type/:id/publish', handleWorkflow('publish'));
  router.post('/:type/:id/unpublish', handleWorkflow('unpublish'));
  router.post('/:type/:id/archive', handleWorkflow('archive'));

  router.post('/papers/:id/answer-key/:action', async (req, res, next) => {
    try {
      const action = req.params.action;
      const outcome = await cRepo.transitionAnswerKey(req.params.id, action, {
        sourceUrl: req.body?.sourceUrl,
        verified: req.body?.verified,
        adminId: req.adminId,
      });
      if (outcome.error) {
        return res.status(outcome.status || 400).json({ error: { code: outcome.code || 'WORKFLOW_ERROR', message: outcome.error } });
      }
      await aRepo.recordAudit({
        actor: req.adminId,
        action: `answer_key.${action}`,
        targetType: 'papers',
        targetId: String(outcome.item._id),
        outcome: 'success',
        requestId: req.id,
      });
      res.json({ item: outcome.item });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
