import { Router } from 'express';
import { createReadStream } from 'node:fs';
import { chmodSync, lstatSync, mkdirSync } from 'node:fs';
import { chmod, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { randomToken, digest } from '../security/passwords.js';
import { env } from '../config/env.js';
import { Admin, AdminSession, AuditLog, Examination, Paper, Syllabus, Mcq, PracticeSet, CurrentAffair, Resource, Category, Setting, Document, ExamAttempt } from '../models/index.js';

const publicModels = { papers: Paper, syllabus: Syllabus, 'practice-sets': PracticeSet, 'current-affairs': CurrentAffair, resources: Resource };
const adminModels = { examinations: Examination, papers: Paper, syllabus: Syllabus, mcqs: Mcq, 'practice-sets': PracticeSet, 'current-affairs': CurrentAffair, resources: Resource, categories: Category, settings: Setting };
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
const filters = ['exam', 'stage', 'year', 'language', 'subject', 'paper'];
const searchableTypes = ['papers', 'answer-keys', 'syllabus', 'practice-sets', 'current-affairs', 'resources'];
const searchFields = {
  papers: ['paper', 'stage'], 'answer-keys': ['paper', 'stage', 'answerKey.status'], syllabus: ['stage', 'subjects.title', 'subjects.topics.title', 'subjects.topics.children'],
  'practice-sets': ['title', 'subject', 'topic'], 'current-affairs': ['title', 'text', 'subjectTags'], resources: ['title', 'description'],
};
const titleField = { papers: 'paper', 'answer-keys': 'paper', syllabus: 'stage', 'practice-sets': 'title', 'current-affairs': 'title', resources: 'title' };
const searchProjection = { papers: '_id exam stage year paper language set publishedAt', 'answer-keys': '_id exam stage year paper language set answerKey.status answerKey.workflowStatus publishedAt', syllabus: '_id exam stage year subjects.title subjects.topics.title subjects.topics.children publishedAt', 'practice-sets': '_id title exam stage language subject topic questionCount durationMinutes publishedAt', 'current-affairs': '_id title text sourceUrl language exams subjectTags publishedForDate publishedAt', resources: '_id title description sourceUrl language exam category publishedAt' };
export function normalizeSearchQuery(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase();
}
export function searchTokens(value) {
  return normalizeSearchQuery(value).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, 12);
}
export function buildSearchFilter(type, query, tokens) {
  const result = { status: 'published' };
  const exam = typeof query.exam === 'string' ? query.exam.toUpperCase() : '';
  if (['MPSC', 'UPSC'].includes(exam)) result[type === 'current-affairs' ? 'exams' : 'exam'] = exam;
  if (typeof query.stage === 'string' && query.stage.length <= 80 && type !== 'current-affairs' && type !== 'resources') result.stage = query.stage;
  if (/^(?:19|20|21)\d{2}$/.test(String(query.year || '')) && ['papers', 'answer-keys', 'syllabus'].includes(type)) result.year = Number(query.year);
  if (typeof query.language === 'string' && query.language.length <= 40) result.language = query.language;
  if (typeof query.subject === 'string' && query.subject.length <= 100) {
    if (type === 'syllabus') result['subjects.title'] = { $regex: escapeRegex(query.subject), $options: 'i' };
    else if (type === 'practice-sets') result.subject = { $regex: escapeRegex(query.subject), $options: 'i' };
    else if (type === 'current-affairs') result.subjectTags = { $regex: escapeRegex(query.subject), $options: 'i' };
  }
  if (type === 'resources' && /^[a-f\d]{24}$/i.test(String(query.category || ''))) result.category = String(query.category);
  if (type === 'answer-keys') result['answerKey.workflowStatus'] = 'published';
  result.$and = tokens.map((token) => ({ $or: searchFields[type].map((field) => ({ [field]: { $regex: escapeRegex(token), $options: 'i' } })) }));
  return result;
}
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function safeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.toString() : '';
  } catch { return ''; }
}
function publicDocumentUrl(value) {
  const id = String(value || '');
  return /^[a-f\d]{24}$/i.test(id) ? `/api/v1/public/documents/${id}` : '';
}
function storedDocumentPath(directory, storageKey) {
  return typeof storageKey === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.pdf$/i.test(storageKey) ? path.join(directory, storageKey) : null;
}
function searchRelevance(type, item, normalizedQuery, tokens) {
  const title = String(item[titleField[type]] || '').normalize('NFKC').toLocaleLowerCase();
  const text = [item.paper, item.title, item.stage, item.subject, item.topic, ...(item.subjects || []).flatMap((subject) => [subject.title, ...(subject.topics || []).flatMap((topic) => [topic.title, ...(topic.children || [])])]), ...(item.subjectTags || []), item.description, item.text, item.answerKey?.status].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase();
  return (title === normalizedQuery ? 1000 : title.startsWith(normalizedQuery) ? 500 : title.includes(normalizedQuery) ? 250 : 0) + tokens.reduce((score, token) => score + (title.includes(token) ? 40 : text.includes(token) ? 10 : 0), 0);
}
function searchExcerpt(value, tokens) {
  const text = String(value || '').replace(/\s+/gu, ' ').trim();
  if (text.length <= 240) return text;
  const lower = text.toLocaleLowerCase(); const matches = tokens.map((token) => lower.indexOf(token)).filter((index) => index >= 0);
  const matchIndex = matches.length ? Math.min(...matches) : 0; const start = Math.max(0, Math.min(matchIndex - 70, text.length - 220));
  const excerpt = text.slice(start, start + 240).replace(/^\p{M}+/u, '').replace(/\p{M}+$/u, '').trim();
  return `${start > 0 ? '…' : ''}${excerpt}${start + 240 < text.length ? '…' : ''}`;
}
function searchResultItem(type, record, tokens) {
  const base = { _id: record._id, exam: record.exam, stage: record.stage, year: record.year, language: record.language, publishedAt: record.publishedAt };
  if (type === 'papers' || type === 'answer-keys') return { ...base, paper: record.paper, set: record.set, answerKey: type === 'answer-keys' ? { status: record.answerKey?.status } : undefined };
  if (type === 'syllabus') return { ...base, subject: (record.subjects || []).map((entry) => entry.title).join(', ') };
  if (type === 'practice-sets') return { ...base, title: record.title, subject: record.subject, topic: record.topic, questionCount: record.questionCount, durationMinutes: record.durationMinutes };
  if (type === 'current-affairs') return { ...base, title: record.title, text: searchExcerpt(record.text, tokens), sourceUrl: safeExternalUrl(record.sourceUrl), exams: record.exams, subjectTags: record.subjectTags, publishedForDate: record.publishedForDate };
  return { ...base, title: record.title, description: searchExcerpt(record.description, tokens), sourceUrl: safeExternalUrl(record.sourceUrl), category: record.category };
}
function cleanBody(type, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const allowed = fields[type];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return null;
  const cleaned = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key)));
  if (type === 'papers' && Object.hasOwn(cleaned, 'answerKey')) {
    const key = cleaned.answerKey;
    if (!key || typeof key !== 'object' || Array.isArray(key) || Object.keys(key).some((field) => !['status', 'url', 'sourceUrl', 'documentId', 'issueDate', 'history'].includes(field))) return null;
    cleaned.answerKey = { ...key, workflowStatus: 'draft', publishedAt: null, sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null } };
  }
  return cleaned;
}
function filterQuery(query, type) {
  const result = { status: 'published' };
  for (const key of filters) if (typeof query[key] === 'string' && query[key].length <= 100) {
    if (key === 'subject' && type === 'syllabus') result['subjects.title'] = query[key];
    else if (key === 'subject' && type === 'current-affairs') result.subjectTags = query[key];
    else if (key === 'exam' && type === 'current-affairs') result.exams = query[key];
    else if (key !== 'subject') result[key] = key === 'year' && /^\d{4}$/.test(query[key]) ? Number(query[key]) : query[key];
  }
  return result;
}
function publicItem(type, item) {
  delete item.sourceCheck;
  if (item.documentId) item.documentUrl = publicDocumentUrl(item.documentId);
  if (item.paperUrl) item.paperUrl = safeExternalUrl(item.paperUrl);
  if (item.officialPdfUrl) item.officialPdfUrl = safeExternalUrl(item.officialPdfUrl);
  if (item.sourceUrl) item.sourceUrl = safeExternalUrl(item.sourceUrl);
  if (type === 'papers') {
    if (item.answerKey?.workflowStatus !== 'published') item.answerKey = null;
    else if (item.answerKey) { const { sourceCheck, workflowStatus, ...key } = item.answerKey; item.answerKey = { ...key, verifiedAt: sourceCheck?.checkedAt || key.verifiedAt, sourceUrl: safeExternalUrl(sourceCheck?.sourceUrl || key.sourceUrl || ''), url: key.documentId ? publicDocumentUrl(key.documentId) : safeExternalUrl(key.url) }; }
  }
  if (type === 'practice-sets' && Array.isArray(item.questions)) item.questions = item.questions.filter((question) => question?.status === 'published').map((question) => ({ _id: question._id, question: question.question, options: question.options, exam: question.exam, language: question.language, subject: question.subject, topic: question.topic }));
  return item;
}

const participantIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) { const swap = randomInt(index + 1); [result[index], result[swap]] = [result[swap], result[index]]; }
  return result;
}
export function normalizeExamInput(input, questionSnapshot) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !['answers', 'markedForReview'].includes(key)) || !Array.isArray(input.answers) || !Array.isArray(input.markedForReview || [])) return null;
  if (input.answers.length > questionSnapshot.length || (input.markedForReview || []).length > questionSnapshot.length) return null;
  const questionIds = new Set(questionSnapshot.map((question) => String(question.question)));
  const seen = new Set(); const answers = [];
  for (const answer of input.answers) {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) || Object.keys(answer).some((key) => !['questionId', 'selectedIndex'].includes(key))) return null;
    const questionId = String(answer.questionId);
    if (!questionIds.has(questionId) || seen.has(questionId) || !Number.isInteger(answer.selectedIndex) || answer.selectedIndex < 0 || answer.selectedIndex > 3) return null;
    seen.add(questionId); answers.push({ question: questionId, selectedIndex: answer.selectedIndex });
  }
  const marked = new Set();
  for (const questionId of input.markedForReview || []) {
    const id = String(questionId); if (!questionIds.has(id) || marked.has(id)) return null; marked.add(id);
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
    return { questionId: String(question.question), prompt: question.prompt, options: question.optionOrder.map((index) => question.options[index]), selectedIndex: attempted ? selectedIndex : null, correctIndex, attempted, correct, subject: question.subject || 'Uncategorised', topic: question.topic || '', explanation: question.explanation, reference: question.reference || '' };
  });
  const attempted = review.filter((question) => question.attempted).length;
  const correct = review.filter((question) => question.correct).length;
  const incorrect = attempted - correct;
  const subjectMap = new Map();
  for (const question of review) {
    const stats = subjectMap.get(question.subject) || { subject: question.subject, total: 0, attempted: 0, correct: 0, incorrect: 0, unanswered: 0, marks: 0 };
    stats.total += 1;
    if (!question.attempted) stats.unanswered += 1;
    else if (question.correct) { stats.attempted += 1; stats.correct += 1; stats.marks += marksPerQuestion; }
    else { stats.attempted += 1; stats.incorrect += 1; stats.marks -= negativeMarking; }
    subjectMap.set(question.subject, stats);
  }
  const rawMarks = correct * marksPerQuestion - incorrect * negativeMarking;
  const elapsed = Math.max(0, Math.floor((new Date(now).getTime() - new Date(startedAt).getTime()) / 1000));
  const duration = Math.max(0, Math.floor((new Date(expiresAt).getTime() - new Date(startedAt).getTime()) / 1000));
  return { totalQuestions: review.length, attempted, correct, incorrect, unanswered: review.length - attempted, marks: Math.round(rawMarks * 100) / 100, maxMarks: Math.round(review.length * marksPerQuestion * 100) / 100, accuracy: attempted ? Math.round((correct / attempted) * 10000) / 100 : 0, timeTakenSeconds: Math.min(elapsed, duration), subjectAnalysis: [...subjectMap.values()].map((stats) => ({ ...stats, marks: Math.round(stats.marks * 100) / 100, accuracy: stats.attempted ? Math.round((stats.correct / stats.attempted) * 10000) / 100 : 0 })), review };
}
function publicExam(attempt, attemptToken) {
  const base = { id: String(attempt._id), attemptToken, setTitle: attempt.setTitle, exam: attempt.exam, stage: attempt.stage, status: attempt.status, durationSeconds: attempt.durationSeconds, marksPerQuestion: attempt.marksPerQuestion, negativeMarking: attempt.negativeMarking, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt };
  if (attempt.status !== 'in_progress') return { ...base, result: attempt.result };
  return { ...base, questions: attempt.questionSnapshot.map((question) => ({ id: String(question.question), prompt: question.prompt, options: question.optionOrder.map((index) => question.options[index]), subject: question.subject, topic: question.topic })), answers: (attempt.answers || []).map((answer) => ({ questionId: String(answer.question), selectedIndex: answer.selectedIndex })), markedForReview: (attempt.markedForReview || []).map(String) };
}
const rounded = (value) => Math.round((Number(value) || 0) * 100) / 100;
function performanceStatus(accuracy, count, minimum) {
  if (count < minimum) return 'insufficient_data';
  if (accuracy >= 75) return 'strong';
  if (accuracy >= 50) return 'average';
  return 'needs_improvement';
}
export function buildProgressData(attempts) {
  const subjectStats = new Map(); const topicStats = new Map();
  let attempted = 0; let correct = 0; let incorrect = 0; let unanswered = 0; let seconds = 0; let totalMarks = 0; let highestScore = null;
  for (const attempt of attempts) {
    const result = attempt.result || {};
    attempted += Number(result.attempted) || 0; correct += Number(result.correct) || 0; incorrect += Number(result.incorrect) || 0; unanswered += Number(result.unanswered) || 0; seconds += Number(result.timeTakenSeconds) || 0; totalMarks += Number(result.marks) || 0;
    highestScore = highestScore === null ? Number(result.marks) || 0 : Math.max(highestScore, Number(result.marks) || 0);
    for (const subject of result.subjectAnalysis || []) {
      const key = String(subject.subject || 'Uncategorised');
      const stats = subjectStats.get(key) || { subject: key, examsAttempted: 0, totalQuestions: 0, questionsAttempted: 0, correct: 0, incorrect: 0, unanswered: 0, marksTotal: 0 };
      stats.examsAttempted += 1; stats.totalQuestions += Number(subject.total) || 0; stats.questionsAttempted += Number(subject.attempted) || 0; stats.correct += Number(subject.correct) || 0; stats.incorrect += Number(subject.incorrect) || 0; stats.unanswered += Number(subject.unanswered) || 0; stats.marksTotal += Number(subject.marks) || 0;
      subjectStats.set(key, stats);
    }
    for (const question of result.review || []) {
      if (!question.topic) continue;
      const subject = String(question.subject || 'Uncategorised'); const key = `${subject}\u0000${question.topic}`;
      const stats = topicStats.get(key) || { subject, topic: String(question.topic), attemptIds: new Set(), totalQuestions: 0, questionsAttempted: 0, correct: 0, incorrect: 0, unanswered: 0 };
      stats.attemptIds.add(String(attempt._id)); stats.totalQuestions += 1;
      if (question.attempted) { stats.questionsAttempted += 1; if (question.correct) stats.correct += 1; else stats.incorrect += 1; }
      else stats.unanswered += 1;
      topicStats.set(key, stats);
    }
  }
  const subjects = [...subjectStats.values()].map((stats) => {
    const accuracy = stats.questionsAttempted ? rounded((stats.correct / stats.questionsAttempted) * 100) : 0;
    return { subject: stats.subject, examsAttempted: stats.examsAttempted, totalQuestions: stats.totalQuestions, questionsAttempted: stats.questionsAttempted, correct: stats.correct, incorrect: stats.incorrect, unanswered: stats.unanswered, accuracy, averageMarks: rounded(stats.marksTotal / stats.examsAttempted), performanceStatus: stats.questionsAttempted ? performanceStatus(accuracy, stats.examsAttempted, 2) : 'insufficient_data' };
  }).sort((a, b) => a.subject.localeCompare(b.subject));
  const topics = [...topicStats.values()].map((stats) => {
    const accuracy = stats.questionsAttempted ? rounded((stats.correct / stats.questionsAttempted) * 100) : 0;
    return { subject: stats.subject, topic: stats.topic, examsAttempted: stats.attemptIds.size, totalQuestions: stats.totalQuestions, questionsAttempted: stats.questionsAttempted, correct: stats.correct, incorrect: stats.incorrect, unanswered: stats.unanswered, accuracy, performanceStatus: performanceStatus(accuracy, stats.questionsAttempted, 3) };
  }).sort((a, b) => a.accuracy - b.accuracy || a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic));
  const count = attempts.length;
  const recentAttempts = [...attempts].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)).slice(0, 20).map((attempt) => ({ id: String(attempt._id), setTitle: attempt.setTitle, exam: attempt.exam, stage: attempt.stage, submittedAt: attempt.submittedAt, marks: Number(attempt.result?.marks) || 0, maxMarks: Number(attempt.result?.maxMarks) || 0, scorePercent: attempt.result?.maxMarks ? rounded((attempt.result.marks / attempt.result.maxMarks) * 100) : 0, accuracy: Number(attempt.result?.accuracy) || 0, attempted: Number(attempt.result?.attempted) || 0, correct: Number(attempt.result?.correct) || 0, incorrect: Number(attempt.result?.incorrect) || 0, unanswered: Number(attempt.result?.unanswered) || 0, timeTakenSeconds: Number(attempt.result?.timeTakenSeconds) || 0, subjects: (attempt.result?.subjectAnalysis || []).map((subject) => subject.subject) }));
  const trend = [...recentAttempts].reverse().map(({ id, setTitle, submittedAt, marks, maxMarks, scorePercent, accuracy }) => ({ id, setTitle, submittedAt, marks, maxMarks, scorePercent, accuracy }));
  const eligibleSubjects = subjects.filter((subject) => subject.examsAttempted >= 2 && subject.questionsAttempted > 0);
  const bestSubject = eligibleSubjects.reduce((best, subject) => !best || subject.accuracy > best.accuracy ? subject : best, null);
  return { summary: { totalExams: count, averageMarks: count ? rounded(totalMarks / count) : 0, averageAccuracy: count ? rounded(attempts.reduce((sum, attempt) => sum + (Number(attempt.result?.accuracy) || 0), 0) / count) : 0, highestScore: count ? rounded(highestScore) : 0, totalQuestionsAttempted: attempted, totalCorrect: correct, totalIncorrect: incorrect, totalUnanswered: unanswered, totalTimeSeconds: seconds }, subjects, topics, bestSubject: bestSubject ? bestSubject.subject : null, recentAttempts, trend };
}
const progressProjection = 'setTitle exam stage submittedAt result.marks result.maxMarks result.accuracy result.attempted result.correct result.incorrect result.unanswered result.timeTakenSeconds result.subjectAnalysis result.review.subject result.review.topic result.review.attempted result.review.correct';
const cookie = (req, key) => {
  try { return Object.fromEntries(String(req.headers.cookie || '').split(';').map((part) => { const i = part.indexOf('='); return [decodeURIComponent(part.slice(0, i).trim()), decodeURIComponent(part.slice(i + 1).trim())]; }))[key]; }
  catch { return undefined; }
};

export function createPublicRouter({ models = publicModels, DocumentModel = Document, AttemptModel = ExamAttempt, McqModel = Mcq, storageDir = env.documentStorageDir, dbReady = () => true } = {}) {
  const router = Router();
  const list = async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Content is temporarily unavailable.' } });
      const type = req.params.type;
      const model = models[type];
      if (!model) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
      const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
      const page = Math.max(Number(req.query.page) || 1, 1);
      let query = model.find(filterQuery(req.query, type)).sort({ publishedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit);
      if (type === 'practice-sets') query = query.populate({ path: 'questions', match: { status: 'published' } });
      const [rows, total] = await Promise.all([query.lean(), model.countDocuments(filterQuery(req.query, type))]);
      const items = rows.map((item) => publicItem(type, item));
      res.json({ items, page, limit, total });
    } catch (error) { next(error); }
  };
  router.get('/papers', (req, res, next) => { req.params.type = 'papers'; return list(req, res, next); });
  router.get('/syllabus', (req, res, next) => { req.params.type = 'syllabus'; return list(req, res, next); });
  router.get('/practice-sets', (req, res, next) => { req.params.type = 'practice-sets'; return list(req, res, next); });
  router.get('/current-affairs', (req, res, next) => { req.params.type = 'current-affairs'; return list(req, res, next); });
  router.get('/resources', (req, res, next) => { req.params.type = 'resources'; return list(req, res, next); });
  router.post('/exams/start', rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exams are temporarily unavailable.' } });
      const { practiceSetId, participantId } = req.body || {};
      if (typeof practiceSetId !== 'string' || !participantIdPattern.test(participantId || '')) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A published practice set and browser participant ID are required.' } });
      const set = await models['practice-sets'].findOne({ _id: practiceSetId, status: 'published' }).lean();
      if (!set) return res.status(404).json({ error: { code: 'SET_NOT_FOUND', message: 'Published practice set not found.' } });
      const docs = await McqModel.find({ _id: { $in: set.questions || [] }, status: 'published', exam: set.exam }).lean();
      const byId = new Map(docs.map((question) => [String(question._id), question]));
      let ordered = (set.questions || []).map((id) => byId.get(String(id))).filter((question) => question && (!set.subject || question.subject === set.subject) && (!set.topic || question.topic === set.topic));
      if (set.randomizeQuestions !== false) ordered = shuffled(ordered);
      const limit = Number(set.questionCount) > 0 ? Number(set.questionCount) : ordered.length;
      ordered = ordered.slice(0, limit);
      if (!ordered.length) return res.status(409).json({ error: { code: 'NO_PUBLISHED_QUESTIONS', message: 'This set has no published questions available for this exam.' } });
      const questionSnapshot = ordered.map((question) => ({ question: question._id, prompt: question.question, options: question.options, correctIndex: question.correctAnswer, explanation: question.explanation, reference: safeExternalUrl(question.reference), subject: question.subject || set.subject || '', topic: question.topic || set.topic || '', optionOrder: set.randomizeOptions ? shuffled([0, 1, 2, 3]) : [0, 1, 2, 3] }));
      const now = new Date(); const durationSeconds = Math.max(60, Math.min(360 * 60, Math.floor((Number(set.durationMinutes) || 60) * 60)));
      const attemptToken = randomToken();
      const attempt = await AttemptModel.create({ tokenHash: digest(attemptToken), participantHash: digest(participantId), practiceSet: set._id, setTitle: set.title, exam: set.exam, stage: set.stage, durationSeconds, marksPerQuestion: Number(set.marksPerQuestion) || 0, negativeMarking: Number(set.negativeMarking) || 0, startedAt: now, expiresAt: new Date(now.getTime() + durationSeconds * 1000), questionSnapshot, answers: [], markedForReview: [], status: 'in_progress' });
      res.status(201).json({ exam: publicExam(attempt, attemptToken) });
    } catch (error) { next(error); }
  });
  router.get('/exams/progress', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Progress is temporarily unavailable.' } });
      const participantId = String(req.query.participantId || '');
      if (!participantIdPattern.test(participantId)) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A valid browser participant ID is required.' } });
      const attempts = await AttemptModel.find({ participantHash: digest(participantId), status: 'submitted' }).select(progressProjection).sort({ submittedAt: -1 }).lean();
      res.json(buildProgressData(attempts));
    } catch (error) { next(error); }
  });
  router.get('/exams/history', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam history is temporarily unavailable.' } });
      if (!participantIdPattern.test(String(req.query.participantId || ''))) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A valid browser participant ID is required.' } });
      const attempts = await AttemptModel.find({ participantHash: digest(req.query.participantId), status: { $in: ['submitted', 'expired'] } }).sort({ submittedAt: -1 }).limit(50).lean();
      res.json({ items: attempts.map((attempt) => ({ id: String(attempt._id), setTitle: attempt.setTitle, exam: attempt.exam, stage: attempt.stage, status: attempt.status, submittedAt: attempt.submittedAt, result: { marks: attempt.result?.marks || 0, maxMarks: attempt.result?.maxMarks || 0, accuracy: attempt.result?.accuracy || 0, correct: attempt.result?.correct || 0, incorrect: attempt.result?.incorrect || 0, unanswered: attempt.result?.unanswered || 0, timeTakenSeconds: attempt.result?.timeTakenSeconds || 0 } })) });
    } catch (error) { next(error); }
  });
  router.get('/exams/history/:attemptId', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam review is temporarily unavailable.' } });
      const participantId = String(req.query.participantId || '');
      if (!participantIdPattern.test(participantId) || !/^[a-f\d]{24}$/i.test(req.params.attemptId)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Submitted examination not found.' } });
      const attempt = await AttemptModel.findOne({ _id: req.params.attemptId, participantHash: digest(participantId), status: { $in: ['submitted', 'expired'] } }).select('setTitle exam stage status startedAt submittedAt result').lean();
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Submitted examination not found.' } });
      res.json({ exam: { id: String(attempt._id), setTitle: attempt.setTitle, exam: attempt.exam, stage: attempt.stage, status: attempt.status, startedAt: attempt.startedAt, submittedAt: attempt.submittedAt, result: attempt.result } });
    } catch (error) { next(error); }
  });
  router.get('/exams/:token', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam attempts are temporarily unavailable.' } });
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(req.params.token)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      const attempt = await AttemptModel.findOne({ tokenHash: digest(req.params.token) }).select('+tokenHash');
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      res.json({ exam: publicExam(attempt, req.params.token) });
    } catch (error) { next(error); }
  });
  router.patch('/exams/:token/answers', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam answers could not be saved.' } });
      const attempt = await AttemptModel.findOne({ tokenHash: digest(req.params.token) }).select('+tokenHash');
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      if (attempt.status !== 'in_progress' || new Date(attempt.expiresAt) <= new Date()) return res.status(409).json({ error: { code: 'EXAM_EXPIRED', message: 'This exam is no longer accepting responses.' } });
      const normalized = normalizeExamInput(req.body, attempt.questionSnapshot);
      if (!normalized) return res.status(400).json({ error: { code: 'INVALID_ANSWERS', message: 'Answer choices or question IDs are invalid.' } });
      const updated = await AttemptModel.findOneAndUpdate({ _id: attempt._id, status: 'in_progress', expiresAt: { $gt: new Date() } }, { $set: normalized }, { new: true });
      if (!updated) return res.status(409).json({ error: { code: 'EXAM_EXPIRED', message: 'This exam is no longer accepting responses.' } });
      res.json({ saved: true });
    } catch (error) { next(error); }
  });
  router.post('/exams/:token/submit', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Exam submission is temporarily unavailable.' } });
      const attempt = await AttemptModel.findOne({ tokenHash: digest(req.params.token) }).select('+tokenHash');
      if (!attempt) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exam attempt not found.' } });
      if (attempt.status !== 'in_progress') return res.status(409).json({ error: { code: 'DUPLICATE_SUBMISSION', message: 'This exam has already been submitted.' } });
      const normalized = normalizeExamInput(req.body, attempt.questionSnapshot);
      if (!normalized) return res.status(400).json({ error: { code: 'INVALID_ANSWERS', message: 'Answer choices or question IDs are invalid.' } });
      const now = new Date(); const expired = now >= new Date(attempt.expiresAt);
      const result = calculateExamResult({ questionSnapshot: attempt.questionSnapshot, answers: normalized.answers, marksPerQuestion: attempt.marksPerQuestion, negativeMarking: attempt.negativeMarking, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, now });
      const status = expired ? 'expired' : 'submitted';
      const updated = await AttemptModel.findOneAndUpdate({ _id: attempt._id, status: 'in_progress' }, { $set: { ...normalized, status, submittedAt: now, result } }, { new: true });
      if (!updated) return res.status(409).json({ error: { code: 'DUPLICATE_SUBMISSION', message: 'This exam has already been submitted.' } });
      res.json({ status, result });
    } catch (error) { next(error); }
  });
  router.get('/documents/:id', async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Documents are temporarily unavailable.' } });
      const document = await DocumentModel.findOne({ _id: req.params.id, status: 'published' }).select('+storageKey');
      if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const filePath = storedDocumentPath(storageDir, document.storageKey);
      if (!filePath) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const name = String(document.originalName || 'document.pdf').replace(/[\r\n"]/g, '_');
      res.set({ 'Content-Type': 'application/pdf', 'Content-Length': String(document.size), 'Content-Disposition': `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      createReadStream(filePath).on('error', next).pipe(res);
    } catch (error) { next(error); }
  });
  router.get('/search', async (req, res, next) => {
    try {
      const raw = typeof req.query.q === 'string' ? req.query.q : '';
      if (req.query.q !== undefined && typeof req.query.q !== 'string') return res.status(400).json({ error: { code: 'INVALID_SEARCH', message: 'Search terms must be a single text value.' } });
      if (raw.length > 100) return res.status(400).json({ error: { code: 'INVALID_SEARCH', message: 'Search terms must be 100 characters or fewer.' } });
      const text = normalizeSearchQuery(raw);
      if (!text) return res.json({ query: '', items: [], page: 1, limit: 20, total: 0, hasMore: false });
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Search is temporarily unavailable.' } });
      if (req.query.type && !searchableTypes.includes(String(req.query.type))) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The content type filter is invalid.' } });
      if (req.query.category && !/^[a-f\d]{24}$/i.test(String(req.query.category))) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The category filter is invalid.' } });
      for (const key of ['exam', 'subject', 'stage', 'language']) if (req.query[key] && (typeof req.query[key] !== 'string' || req.query[key].length > 100)) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: `The ${key} filter is invalid.` } });
      if (req.query.exam && !['MPSC', 'UPSC'].includes(String(req.query.exam).toUpperCase())) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The examination filter is invalid.' } });
      if (req.query.language && !['English', 'Marathi', 'Bilingual'].includes(String(req.query.language))) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The language filter is invalid.' } });
      if (req.query.year && !/^(?:19|20|21)\d{2}$/.test(String(req.query.year))) return res.status(400).json({ error: { code: 'INVALID_SEARCH_FILTER', message: 'The year filter is invalid.' } });
      const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 20);
      if (!Number.isInteger(page) || page < 1 || page > 10 || !Number.isInteger(limit) || limit < 1 || limit > 50) return res.status(400).json({ error: { code: 'INVALID_SEARCH_PAGINATION', message: 'Search page or page size is outside the supported range.' } });
      const tokens = searchTokens(text); const types = req.query.type ? [String(req.query.type)] : searchableTypes; const capacity = page * limit;
      const groups = await Promise.all(types.map(async (type) => {
        const model = type === 'answer-keys' ? models.papers : models[type];
        if (!model) return { items: [], total: 0 };
        const filter = buildSearchFilter(type, req.query, tokens);
        const sourceType = type === 'answer-keys' ? 'papers' : type;
        let query = model.find(filter).select(searchProjection[type]).sort({ publishedAt: -1, _id: -1 }).limit(capacity);
        if (sourceType === 'resources' && typeof query.populate === 'function') query = query.populate({ path: 'category', match: { active: true, status: 'published' }, select: 'name' });
        const [rows, total] = await Promise.all([query.lean(), model.countDocuments(filter)]);
        return { items: rows.map((record) => ({ type, item: searchResultItem(type, record, tokens), relevance: searchRelevance(type, record, text, tokens) })), total };
      }));
      const allItems = groups.flatMap((group) => group.items).sort((a, b) => b.relevance - a.relevance || new Date(b.item.publishedAt || b.item.publishedForDate || 0) - new Date(a.item.publishedAt || a.item.publishedForDate || 0));
      const total = groups.reduce((sum, group) => sum + group.total, 0); const start = (page - 1) * limit;
      const facets = { subjects: [...new Set(allItems.flatMap(({ item }) => [item.subject, ...(item.subjects || []).map((subject) => subject.title), ...(item.subjectTags || [])]).filter(Boolean))].sort((a, b) => a.localeCompare(b)), years: [...new Set(allItems.map(({ item }) => item.year).filter(Boolean))].sort((a, b) => b - a), categories: [...new Map(allItems.map(({ item }) => [String(item.category?._id || ''), item.category?.name]).filter(([id, name]) => id && name)).entries()].map(([id, name]) => ({ id, name })) };
      const items = allItems.slice(start, start + limit).map(({ type, item }) => ({ type, item, category: item.category?.name || '', categoryId: item.category?._id ? String(item.category._id) : '', subject: item.subject || (item.subjects || []).map((subject) => subject.title).join(', ') || (item.subjectTags || []).join(', '), publishedAt: item.publishedAt || item.publishedForDate || null }));
      const windowLimit = limit * 10;
      res.json({ query: text, items, facets, page, limit, total, windowLimit, hasMore: page < 10 && start + items.length < Math.min(total, windowLimit) });
    } catch (error) { next(error); }
  });
  return router;
}

export function createAdminRouter({ models = adminModels, AdminModel = Admin, SessionModel = AdminSession, AuditModel = AuditLog, DocumentModel = Document, storageDir = env.documentStorageDir, secure = false, dbReady = () => true } = {}) {
  const router = Router();
  storageDir = path.resolve(storageDir);
  if (storageDir === path.parse(storageDir).root) throw new Error('DOCUMENT_STORAGE_DIR must be a private directory, not a filesystem root.');
  mkdirSync(storageDir, { recursive: true, mode: 0o700 });
  if (lstatSync(storageDir).isSymbolicLink()) throw new Error('DOCUMENT_STORAGE_DIR cannot be a symbolic link.');
  chmodSync(storageDir, 0o700);
  const upload = multer({ storage: multer.diskStorage({ destination: storageDir, filename: (_req, _file, callback) => callback(null, `${randomUUID()}.part`) }), limits: { fileSize: 25 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, callback) => callback(file.mimetype === 'application/pdf' ? null : Object.assign(new Error('Only PDF files are accepted.'), { status: 415 }), file.mimetype === 'application/pdf') });
  const auth = async (req, res, next) => {
    try {
      if (!dbReady()) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Admin services are temporarily unavailable.' } });
      const token = cookie(req, 'aasha_admin');
      const csrfCookie = cookie(req, 'aasha_csrf');
      const csrfHeader = req.get('x-csrf-token');
      if (!token) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: 'CSRF token is missing or invalid.' } });
      const session = await SessionModel.findOne({ tokenHash: digest(token), csrfHash: digest(csrfHeader), revokedAt: null, expiresAt: { $gt: new Date() } });
      if (!session) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      const admin = await AdminModel.findOne({ _id: session.admin, active: true }).select('_id');
      if (!admin) return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Admin authentication is required.' } });
      req.adminId = admin._id;
      req.session = session;
      next();
    } catch (error) { next(error); }
  };
  router.use(auth);
  router.post('/documents', rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }), upload.single('file'), async (req, res, next) => {
    let tempPath = req.file?.path;
    let finalPath;
    try {
      if (!req.file) return res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Select a PDF file to upload.' } });
      await chmod(tempPath, 0o600);
      const handle = await open(tempPath, 'r'); const signature = Buffer.alloc(5); await handle.read(signature, 0, 5, 0); await handle.close();
      if (signature.toString('ascii') !== '%PDF-') { await unlink(tempPath).catch(() => {}); return res.status(415).json({ error: { code: 'INVALID_PDF', message: 'The uploaded file is not a valid PDF.' } }); }
      const sha = createHash('sha256'); for await (const chunk of createReadStream(tempPath)) sha.update(chunk);
      const storageKey = `${randomUUID()}.pdf`; finalPath = path.join(storageDir, storageKey); await rename(tempPath, finalPath); tempPath = null;
      const document = await DocumentModel.create({ storageKey, originalName: path.basename(req.file.originalname).replace(/[\r\n\0]/g, '_').slice(0, 240) || 'document.pdf', mimeType: 'application/pdf', size: req.file.size, sha256: sha.digest('hex'), uploadedBy: req.adminId, status: 'draft' });
      await AuditModel.create({ actor: req.adminId, action: 'document.upload', targetType: 'documents', targetId: String(document._id), outcome: 'success', requestId: req.id });
      res.status(201).json({ document: { id: String(document._id), originalName: document.originalName, size: document.size, mimeType: document.mimeType, sha256: document.sha256, previewUrl: `/api/v1/admin/documents/${document._id}/preview` } });
    } catch (error) { if (tempPath) await unlink(tempPath).catch(() => {}); if (finalPath) await unlink(finalPath).catch(() => {}); next(error); }
  });
  router.get('/documents/:id/preview', async (req, res, next) => {
    try {
      const document = await DocumentModel.findById(req.params.id).select('+storageKey');
      if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      const filePath = storedDocumentPath(storageDir, document.storageKey);
      if (!filePath) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found.' } });
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="document.pdf"', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      createReadStream(filePath).on('error', next).pipe(res);
    } catch (error) { next(error); }
  });
  router.get('/dashboard', async (_req, res, next) => {
    try {
      const [papers, papersWithKeys, drafts, publishedMcqs, currentAffairs, resources, verifiedPapers, brokenLinks] = await Promise.all([
        models.papers.countDocuments({ status: { $ne: 'archived' } }),
        models.papers.countDocuments({ 'answerKey.workflowStatus': 'published', status: { $ne: 'archived' } }),
        Promise.all(Object.entries(models).filter(([type]) => !['examinations', 'settings'].includes(type)).map(([, model]) => model.countDocuments({ status: 'draft' }))).then((counts) => counts.reduce((sum, count) => sum + count, 0)),
        models.mcqs.countDocuments({ status: 'published' }), models['current-affairs'].countDocuments({ status: 'published' }),
        models.resources.countDocuments({ status: 'published' }), models.papers.countDocuments({ status: 'published', 'sourceCheck.verified': true }),
        AuditModel.countDocuments({ action: 'link.check', outcome: 'failure' }),
      ]);
      res.json({ stats: { papers, papersWithKeys, drafts, publishedMcqs, currentAffairs, resources, verifiedPapers, brokenLinks } });
    } catch (error) { next(error); }
  });
  router.get('/:type', async (req, res, next) => {
    try {
      const model = models[req.params.type];
      if (!model) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content type not found.' } });
      const page = Math.max(Number(req.query.page) || 1, 1); const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
      const query = req.params.type === 'examinations' ? {} : req.params.type === 'settings' ? { archivedAt: null } : { status: { $ne: 'archived' } };
      const [items, total] = await Promise.all([model.find(query).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), model.countDocuments(query)]);
      res.json({ items, page, limit, total });
    } catch (error) { next(error); }
  });
  router.post('/:type', async (req, res, next) => {
    try {
      const model = models[req.params.type]; const body = cleanBody(req.params.type, req.body);
      if (!model || !body || !Object.keys(body).length) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Content type or fields are invalid.' } });
      if (req.params.type !== 'examinations' && req.params.type !== 'settings') body.status = 'draft';
      if (req.params.type === 'settings') body.updatedBy = req.adminId;
      const doc = await model.create(body);
      await AuditModel.create({ actor: req.adminId, action: 'content.create', targetType: req.params.type, targetId: String(doc._id), outcome: 'success', requestId: req.id });
      res.status(201).json({ item: doc });
    } catch (error) { next(error); }
  });
  router.patch('/:type/:id', async (req, res, next) => {
    try {
      const model = models[req.params.type]; const body = cleanBody(req.params.type, req.body);
      if (!model || !body || !Object.keys(body).length) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Content type or fields are invalid.' } });
      const previous = req.params.type === 'examinations' || req.params.type === 'settings' ? null : await model.findById(req.params.id);
      if (req.params.type === 'papers' && !body.paperUrl && !body.documentId && !previous?.paperUrl && !previous?.documentId) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'A paper URL or attached PDF is required.' } });
      if (req.params.type !== 'examinations' && req.params.type !== 'settings') Object.assign(body, { status: 'draft', publishedAt: null, sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null } });
      if (req.params.type === 'settings') body.updatedBy = req.adminId;
      const item = await model.findByIdAndUpdate(req.params.id, { $set: body }, { new: true, runValidators: true });
      if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content not found.' } });
      if (previous && ['papers', 'syllabus', 'resources'].includes(req.params.type)) {
        const previousDocumentIds = [previous.documentId, previous.answerKey?.documentId].filter(Boolean);
        if (previousDocumentIds.length) await DocumentModel.updateMany({ _id: { $in: previousDocumentIds } }, { $set: { status: 'draft' } });
      }
      await AuditModel.create({ actor: req.adminId, action: 'content.update', targetType: req.params.type, targetId: String(item._id), outcome: 'success', requestId: req.id });
      res.json({ item });
    } catch (error) { next(error); }
  });
  router.delete('/:type/:id', async (req, res, next) => {
    try {
      const model = models[req.params.type]; if (!model) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content type not found.' } });
      const update = req.params.type === 'examinations' ? { active: false } : { status: 'archived', archivedAt: new Date() };
      const item = await model.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });
      if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content not found.' } });
      if (item.documentId) await DocumentModel.updateOne({ _id: item.documentId }, { $set: { status: 'archived' } });
      if (item.answerKey?.documentId) await DocumentModel.updateOne({ _id: item.answerKey.documentId }, { $set: { status: 'archived' } });
      await AuditModel.create({ actor: req.adminId, action: 'content.archive', targetType: req.params.type, targetId: String(item._id), outcome: 'success', requestId: req.id });
      res.json({ item });
    } catch (error) { next(error); }
  });
  router.post('/:type/:id/preview', (req, res, next) => workflow(req, res, next, 'preview'));
  router.post('/:type/:id/check-source', (req, res, next) => workflow(req, res, next, 'check'));
  router.post('/:type/:id/publish', (req, res, next) => workflow(req, res, next, 'publish'));
  router.post('/:type/:id/archive', (req, res, next) => workflow(req, res, next, 'archive'));
  router.post('/papers/:id/answer-key/:action', async (req, res, next) => {
    try {
      const paper = await models.papers.findById(req.params.id);
      if (!paper) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Paper not found.' } });
      const key = paper.answerKey;
      const action = req.params.action;
      if (action === 'preview') {
        if (key.workflowStatus !== 'draft') return res.status(409).json({ error: { code: 'INVALID_TRANSITION', message: 'Only draft answer keys can enter preview.' } });
        key.workflowStatus = 'preview';
      } else if (action === 'check-source') {
        let url; try { url = new URL(req.body?.sourceUrl); } catch { return res.status(400).json({ error: { code: 'INVALID_SOURCE_CHECK', message: 'A verified HTTPS source URL is required.' } }); }
        if (key.workflowStatus !== 'preview' || typeof req.body?.verified !== 'boolean' || url.protocol !== 'https:' || !url.hostname || url.username || url.password) return res.status(400).json({ error: { code: 'INVALID_SOURCE_CHECK', message: 'Preview answer key and verified HTTPS source are required.' } });
        key.sourceCheck = { verified: req.body.verified, sourceUrl: url.toString(), checkedAt: new Date(), checkedBy: req.adminId };
        key.workflowStatus = req.body.verified ? 'source_checked' : 'preview';
      } else if (action === 'publish') {
        if (key.workflowStatus !== 'source_checked' || !key.sourceCheck?.verified || !key.sourceCheck?.checkedAt || !key.sourceCheck?.checkedBy) return res.status(409).json({ error: { code: 'SOURCE_CHECK_REQUIRED', message: 'Verified source check is required before publishing.' } });
        key.workflowStatus = 'published'; key.publishedAt = new Date(); key.verifiedAt = key.sourceCheck.checkedAt;
        if (key.documentId) await DocumentModel.updateOne({ _id: key.documentId }, { $set: { status: 'published' } });
      } else if (action === 'archive') { key.workflowStatus = 'archived'; if (key.documentId) await DocumentModel.updateOne({ _id: key.documentId }, { $set: { status: 'archived' } }); }
      else return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Answer-key action not found.' } });
      await paper.save();
      await AuditModel.create({ actor: req.adminId, action: `answer_key.${action}`, targetType: 'papers', targetId: String(paper._id), outcome: 'success', requestId: req.id });
      res.json({ item: paper });
    } catch (error) { next(error); }
  });
  async function workflow(req, res, next, action) {
    try {
      const model = models[req.params.type];
      if (!model || req.params.type === 'examinations' || req.params.type === 'settings') return res.status(400).json({ error: { code: 'INVALID_WORKFLOW', message: 'This content type has no publishing workflow.' } });
      const item = await model.findById(req.params.id);
      if (!item) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Content not found.' } });
      if (action === 'preview') {
        if (item.status !== 'draft') return res.status(409).json({ error: { code: 'INVALID_TRANSITION', message: 'Only draft content can enter preview.' } });
        item.status = 'preview';
      } else if (action === 'check') {
        if (item.status !== 'preview' || typeof req.body?.verified !== 'boolean') return res.status(400).json({ error: { code: 'INVALID_SOURCE_CHECK', message: 'Preview content and a verified boolean are required.' } });
        let url; try { url = new URL(req.body.sourceUrl); } catch { return res.status(400).json({ error: { code: 'INVALID_SOURCE_CHECK', message: 'A valid HTTPS source URL is required.' } }); }
        if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return res.status(400).json({ error: { code: 'INVALID_SOURCE_CHECK', message: 'A valid HTTPS source URL without embedded credentials is required.' } });
        item.sourceCheck = { verified: req.body.verified, sourceUrl: url.toString(), checkedAt: new Date(), checkedBy: req.adminId };
        item.status = req.body.verified ? 'source_checked' : 'preview';
      } else if (action === 'publish') {
        if (item.status !== 'source_checked' || !item.sourceCheck?.verified || !item.sourceCheck?.checkedAt || !item.sourceCheck?.checkedBy) return res.status(409).json({ error: { code: 'SOURCE_CHECK_REQUIRED', message: 'Verified source check is required before publishing.' } });
        item.status = 'published'; item.publishedAt = new Date();
        if (['papers', 'syllabus', 'current-affairs', 'resources'].includes(req.params.type)) item.verifiedAt = item.sourceCheck.checkedAt;
        if (item.documentId) await DocumentModel.updateOne({ _id: item.documentId }, { $set: { status: 'published' } });
      } else { item.status = 'archived'; item.archivedAt = new Date(); if (item.documentId) await DocumentModel.updateOne({ _id: item.documentId }, { $set: { status: 'archived' } }); if (item.answerKey?.documentId) await DocumentModel.updateOne({ _id: item.answerKey.documentId }, { $set: { status: 'archived' } }); }
      await item.save();
      await AuditModel.create({ actor: req.adminId, action: `content.${action}`, targetType: req.params.type, targetId: String(item._id), outcome: 'success', requestId: req.id });
      res.json({ item });
    } catch (error) { next(error); }
  }
  return router;
}
