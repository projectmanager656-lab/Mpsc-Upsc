import { randomUUID } from 'node:crypto';
import { COLLECTION_NAMES, docToObject, getDocumentsByIds, isValidFirestoreId, resolveDb, sortByDateDesc, stripUndefined } from './client.js';

const WORKFLOW_TYPES = new Set(['papers', 'syllabus', 'mcqs', 'practice-sets', 'current-affairs', 'resources', 'categories']);
const EXAM_CODES = new Set(['MPSC', 'UPSC']);
const ANSWER_KEY_STATUSES = new Set(['FINAL', 'PROVISIONAL', 'REVISED', 'UNAVAILABLE']);

export function normalizeSearchQuery(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase();
}

export function searchTokens(value) {
  return normalizeSearchQuery(value).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, 12);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.toString() : '';
  } catch {
    return '';
  }
}

export function publicDocumentUrl(value) {
  const id = String(value || '');
  return isValidFirestoreId(id) ? `/api/v1/public/documents/${encodeURIComponent(id)}` : '';
}

function normalizeSyllabusSubjects(subjects = []) {
  if (!Array.isArray(subjects)) return [];
  return subjects.map((subject, sIdx) => ({
    _id: subject._id || subject.id || `sub-${sIdx + 1}-${randomUUID().slice(0, 8)}`,
    title: String(subject.title || '').trim(),
    order: Number.isFinite(Number(subject.order)) ? Number(subject.order) : sIdx,
    topics: Array.isArray(subject.topics)
      ? subject.topics.map((topic, tIdx) => ({
          _id: topic._id || topic.id || `top-${tIdx + 1}-${randomUUID().slice(0, 8)}`,
          title: String(topic.title || '').trim(),
          order: Number.isFinite(Number(topic.order)) ? Number(topic.order) : tIdx,
          children: Array.isArray(topic.children) ? topic.children.map((c) => String(c || '').trim()).filter(Boolean) : [],
        }))
      : [],
  }));
}

function normalizeCreatePayload(type, body) {
  const now = new Date();
  const base = { ...body };

  if (type === 'papers') {
    const ak = base.answerKey && typeof base.answerKey === 'object' ? base.answerKey : {};
    base.year = Number(base.year);
    base.answerKey = {
      status: ANSWER_KEY_STATUSES.has(ak.status) ? ak.status : 'UNAVAILABLE',
      url: String(ak.url || '').trim(),
      sourceUrl: String(ak.sourceUrl || '').trim(),
      documentId: ak.documentId || null,
      issueDate: ak.issueDate || null,
      history: Array.isArray(ak.history) ? ak.history : [],
      workflowStatus: 'draft',
      publishedAt: null,
      verifiedAt: null,
      sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null },
    };
  }

  if (type === 'syllabus') {
    base.year = Number(base.year);
    base.subjects = normalizeSyllabusSubjects(base.subjects);
  }

  if (type === 'mcqs') {
    base.correctAnswer = Number(base.correctAnswer);
  }

  if (type === 'practice-sets') {
    base.questionCount = Number(base.questionCount || 0);
    base.durationMinutes = Number(base.durationMinutes || 60);
    base.marksPerQuestion = Number(base.marksPerQuestion ?? 1);
    base.negativeMarking = Number(base.negativeMarking ?? 0);
    base.randomizeQuestions = base.randomizeQuestions !== false;
    base.randomizeOptions = Boolean(base.randomizeOptions);
    base.questions = Array.isArray(base.questions) ? base.questions.map(String) : [];
  }

  if (type === 'examinations') {
    base.active = base.active !== false;
    return { ...base, createdAt: now, updatedAt: now };
  }

  if (type === 'settings') {
    base.supportedLanguages = Array.isArray(base.supportedLanguages) && base.supportedLanguages.length
      ? base.supportedLanguages
      : ['English', 'Marathi'];
    base.archivedAt = null;
    return { ...base, createdAt: now, updatedAt: now };
  }

  return {
    ...base,
    status: 'draft',
    publishedAt: null,
    archivedAt: null,
    sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null },
    createdAt: now,
    updatedAt: now,
  };
}

function validateRecordIntegrity(type, record) {
  if (type === 'papers') {
    if (!EXAM_CODES.has(record.exam)) return 'Examination must be MPSC or UPSC.';
    if (!record.stage || !record.paper || !record.language || !Number.isFinite(Number(record.year))) {
      return 'Exam, stage, year, paper name, and language are required.';
    }
    if (!record.paperUrl && !record.documentId) {
      return 'A paper URL or attached PDF is required.';
    }
  }
  if (type === 'mcqs') {
    if (!EXAM_CODES.has(record.exam)) return 'Examination must be MPSC or UPSC.';
    if (!Array.isArray(record.options) || record.options.length !== 4 || record.options.some((o) => !String(o).trim())) {
      return 'A question must have exactly four non-empty options.';
    }
    const ans = Number(record.correctAnswer);
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) return 'Correct answer index must be between 0 and 3.';
    if (!record.question || !record.explanation || !record.language) return 'Question, explanation, and language are required.';
  }
  if (type === 'current-affairs') {
    if (!record.title || !record.text || !record.sourceUrl || !record.language || !Array.isArray(record.exams) || !record.exams.length) {
      return 'Headline, article text, source URL, language, and at least one examination are required.';
    }
  }
  if (type === 'resources') {
    if (!EXAM_CODES.has(record.exam) || !record.title || !record.description || !record.sourceUrl || !record.language) {
      return 'Title, description, source URL, exam, and language are required.';
    }
  }
  if (type === 'syllabus') {
    if (!EXAM_CODES.has(record.exam) || !record.stage || !Number.isFinite(Number(record.year))) {
      return 'Examination, stage, and year are required.';
    }
  }
  if (type === 'practice-sets') {
    if (!EXAM_CODES.has(record.exam) || !record.title || !record.stage || !record.language) {
      return 'Title, exam, stage, and language are required.';
    }
  }
  if (type === 'categories') {
    if (!record.name || !record.type) return 'Category name and type are required.';
  }
  return null;
}

function matchesFilter(record, type, query = {}) {
  if (query.exam) {
    const targetExam = String(query.exam).toUpperCase();
    if (type === 'current-affairs') {
      if (!Array.isArray(record.exams) || !record.exams.includes(targetExam)) return false;
    } else if (record.exam !== targetExam) {
      return false;
    }
  }
  if (query.stage && String(record.stage || '').toLowerCase() !== String(query.stage).toLowerCase()) {
    return false;
  }
  if (query.year && /^\d{4}$/.test(String(query.year))) {
    if (Number(record.year) !== Number(query.year)) return false;
  }
  if (query.language && String(record.language || '').toLowerCase() !== String(query.language).toLowerCase()) {
    return false;
  }
  if (query.paper && String(record.paper || '').toLowerCase() !== String(query.paper).toLowerCase()) {
    return false;
  }
  if (query.subject) {
    const rx = new RegExp(escapeRegex(String(query.subject)), 'i');
    if (type === 'syllabus') {
      if (!Array.isArray(record.subjects) || !record.subjects.some((s) => rx.test(String(s.title || '')))) return false;
    } else if (type === 'current-affairs') {
      if (!Array.isArray(record.subjectTags) || !record.subjectTags.some((t) => rx.test(String(t || '')))) return false;
    } else if (!rx.test(String(record.subject || ''))) {
      return false;
    }
  }
  if (query.category && type === 'resources') {
    if (String(record.category || '') !== String(query.category)) return false;
  }
  if (query.status && record.status !== String(query.status)) {
    return false;
  }
  if (query.q) {
    const needle = String(query.q).trim().toLowerCase();
    const haystack = [
      record.paper,
      record.title,
      record.question,
      record.stage,
      record.subject,
      record.topic,
      record.description,
      record.text,
      record.name,
      record.exam,
      record.key,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

export function sanitizePublicItem(type, rawItem) {
  const item = { ...rawItem };
  delete item.sourceCheck;
  if (item.documentId) item.documentUrl = publicDocumentUrl(item.documentId);
  if (item.paperUrl) item.paperUrl = safeExternalUrl(item.paperUrl);
  if (item.officialPdfUrl) item.officialPdfUrl = safeExternalUrl(item.officialPdfUrl);
  if (item.sourceUrl) item.sourceUrl = safeExternalUrl(item.sourceUrl);
  if (type === 'papers') {
    if (item.answerKey?.workflowStatus !== 'published') {
      item.answerKey = null;
    } else if (item.answerKey) {
      const { sourceCheck, workflowStatus, ...key } = item.answerKey;
      item.answerKey = {
        ...key,
        verifiedAt: sourceCheck?.checkedAt || key.verifiedAt || null,
        sourceUrl: safeExternalUrl(sourceCheck?.sourceUrl || key.sourceUrl || ''),
        url: key.documentId ? publicDocumentUrl(key.documentId) : safeExternalUrl(key.url),
      };
    }
  }
  if (type === 'practice-sets' && Array.isArray(item.questions)) {
    item.questions = item.questions
      .filter((question) => question && typeof question === 'object' && question.status === 'published')
      .map((question) => ({
        _id: question._id,
        id: question._id,
        question: question.question,
        options: question.options,
        exam: question.exam,
        language: question.language,
        subject: question.subject,
        topic: question.topic,
      }));
  }
  if (type === 'mcqs') {
    delete item.correctAnswer;
    delete item.explanation;
  }
  return item;
}

function searchFieldText(type, item) {
  if (type === 'papers') return [item.paper, item.stage].filter(Boolean);
  if (type === 'answer-keys') return [item.paper, item.stage, item.answerKey?.status].filter(Boolean);
  if (type === 'syllabus') {
    return [
      item.stage,
      ...(item.subjects || []).flatMap((s) => [
        s.title,
        ...(s.topics || []).flatMap((t) => [t.title, ...(t.children || [])]),
      ]),
    ].filter(Boolean);
  }
  if (type === 'practice-sets') return [item.title, item.subject, item.topic].filter(Boolean);
  if (type === 'current-affairs') return [item.title, item.text, ...(item.subjectTags || [])].filter(Boolean);
  return [item.title, item.description].filter(Boolean);
}

function searchTitleValue(type, item) {
  if (type === 'papers' || type === 'answer-keys') return item.paper || '';
  if (type === 'syllabus') return item.stage || '';
  return item.title || '';
}

function searchRelevance(type, item, normalizedQuery, tokens) {
  const title = String(searchTitleValue(type, item)).normalize('NFKC').toLocaleLowerCase();
  const fullText = searchFieldText(type, item).join(' ').normalize('NFKC').toLocaleLowerCase();
  const titleBoost = title === normalizedQuery ? 1000 : title.startsWith(normalizedQuery) ? 500 : title.includes(normalizedQuery) ? 250 : 0;
  return titleBoost + tokens.reduce((score, token) => score + (title.includes(token) ? 40 : fullText.includes(token) ? 10 : 0), 0);
}

function searchExcerpt(value, tokens) {
  const text = String(value || '').replace(/\s+/gu, ' ').trim();
  if (text.length <= 240) return text;
  const lower = text.toLocaleLowerCase();
  const matches = tokens.map((token) => lower.indexOf(token)).filter((index) => index >= 0);
  const matchIndex = matches.length ? Math.min(...matches) : 0;
  const start = Math.max(0, Math.min(matchIndex - 70, text.length - 220));
  const excerpt = text.slice(start, start + 240).replace(/^\p{M}+/u, '').replace(/\p{M}+$/u, '').trim();
  return `${start > 0 ? '…' : ''}${excerpt}${start + 240 < text.length ? '…' : ''}`;
}

function buildSearchResultItem(type, record, tokens, categoryMap) {
  const base = {
    _id: record._id,
    id: record._id,
    exam: record.exam,
    stage: record.stage,
    year: record.year,
    language: record.language,
    publishedAt: record.publishedAt,
  };
  if (type === 'papers' || type === 'answer-keys') {
    return {
      ...base,
      paper: record.paper,
      set: record.set,
      answerKey: type === 'answer-keys' ? { status: record.answerKey?.status } : undefined,
    };
  }
  if (type === 'syllabus') {
    return { ...base, subject: (record.subjects || []).map((entry) => entry.title).join(', '), subjects: record.subjects };
  }
  if (type === 'practice-sets') {
    return {
      ...base,
      title: record.title,
      subject: record.subject,
      topic: record.topic,
      questionCount: record.questionCount,
      durationMinutes: record.durationMinutes,
    };
  }
  if (type === 'current-affairs') {
    return {
      ...base,
      title: record.title,
      text: searchExcerpt(record.text, tokens),
      sourceUrl: safeExternalUrl(record.sourceUrl),
      exams: record.exams,
      subjectTags: record.subjectTags,
      publishedForDate: record.publishedForDate,
    };
  }
  const resolvedCategory = record.category && categoryMap?.get(String(record.category));
  return {
    ...base,
    title: record.title,
    description: searchExcerpt(record.description, tokens),
    sourceUrl: safeExternalUrl(record.sourceUrl),
    category: resolvedCategory ? { _id: resolvedCategory._id, name: resolvedCategory.name } : record.category || null,
  };
}

export function createContentRepository({ getDb = () => resolveDb() } = {}) {
  const requireDb = () => {
    const db = getDb();
    if (!db) {
      const error = new Error('Firestore is not configured.');
      error.code = 'FIREBASE_NOT_CONFIGURED';
      throw error;
    }
    return db;
  };

  return {
    async listPublic(type, query = {}, { page = 1, limit = 30 } = {}) {
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return null;

      let snapshot;
      if (type === 'examinations' || type === 'categories') {
        snapshot = await db.collection(collectionName).where('active', '==', true).get();
      } else {
        snapshot = await db.collection(collectionName).where('status', '==', 'published').get();
      }

      let rows = snapshot.docs.map(docToObject).filter(Boolean);
      rows = rows.filter((row) => matchesFilter(row, type, query));
      rows = sortByDateDesc(rows, 'publishedAt', 'updatedAt');

      const total = rows.length;
      const start = (page - 1) * limit;
      let pageRows = rows.slice(start, start + limit);

      if (type === 'practice-sets' && pageRows.length) {
        const questionIds = pageRows.flatMap((set) => set.questions || []);
        const questionDocs = await getDocumentsByIds(db, COLLECTION_NAMES.mcqs, questionIds);
        const byId = new Map(questionDocs.map((q) => [String(q._id), q]));
        pageRows = pageRows.map((set) => ({
          ...set,
          questions: (set.questions || []).map((id) => byId.get(String(id))).filter(Boolean),
        }));
      }

      const items = pageRows.map((item) => sanitizePublicItem(type, item));
      return { items, page, limit, total };
    },

    async getPublicById(type, id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return null;
      const snap = await db.collection(collectionName).doc(String(id)).get();
      const item = docToObject(snap);
      if (!item || item.status !== 'published') return null;
      return sanitizePublicItem(type, item);
    },

    async getPublishedMcqWithAnswer(id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const snap = await db.collection(COLLECTION_NAMES.mcqs).doc(String(id)).get();
      const mcq = docToObject(snap);
      if (!mcq || mcq.status !== 'published') return null;
      return mcq;
    },

    async getPublishedSetAndQuestions(practiceSetId) {
      if (!isValidFirestoreId(String(practiceSetId || ''))) return { set: null, questions: [] };
      const db = requireDb();
      const setSnap = await db.collection(COLLECTION_NAMES['practice-sets']).doc(String(practiceSetId)).get();
      const set = docToObject(setSnap);
      if (!set || set.status !== 'published') return { set: null, questions: [] };
      const allQuestions = await getDocumentsByIds(db, COLLECTION_NAMES.mcqs, set.questions || []);
      const questions = allQuestions.filter((q) => q.status === 'published' && q.exam === set.exam);
      return { set, questions };
    },

    async searchPublished(query = {}) {
      const db = requireDb();
      const text = normalizeSearchQuery(query.q || '');
      const tokens = searchTokens(text);
      const searchableTypes = ['papers', 'answer-keys', 'syllabus', 'practice-sets', 'current-affairs', 'resources'];
      const types = query.type ? [String(query.type)] : searchableTypes;
      const page = Number(query.page || 1);
      const limit = Number(query.limit || 20);

      let categoryMap = new Map();
      if (types.includes('resources')) {
        const catSnap = await db.collection(COLLECTION_NAMES.categories).where('active', '==', true).get();
        const cats = catSnap.docs.map(docToObject).filter((c) => c && c.status === 'published');
        categoryMap = new Map(cats.map((c) => [String(c._id), c]));
      }

      const collectionCache = new Map();
      const loadPublished = async (sourceType) => {
        if (collectionCache.has(sourceType)) return collectionCache.get(sourceType);
        const snap = await db.collection(COLLECTION_NAMES[sourceType]).where('status', '==', 'published').get();
        const rows = snap.docs.map(docToObject).filter(Boolean);
        collectionCache.set(sourceType, rows);
        return rows;
      };

      const groups = await Promise.all(
        types.map(async (type) => {
          const sourceType = type === 'answer-keys' ? 'papers' : type;
          let rows = await loadPublished(sourceType);
          if (type === 'answer-keys') {
            rows = rows.filter((r) => r.answerKey?.workflowStatus === 'published');
          }
          rows = rows.filter((record) => {
            if (!matchesFilter(record, sourceType, {
              exam: query.exam,
              stage: type !== 'current-affairs' && type !== 'resources' ? query.stage : undefined,
              year: ['papers', 'answer-keys', 'syllabus'].includes(type) ? query.year : undefined,
              language: query.language,
              subject: query.subject,
              category: type === 'resources' ? query.category : undefined,
            })) {
              return false;
            }
            const combined = searchFieldText(type, record).join(' ').normalize('NFKC').toLocaleLowerCase();
            return tokens.every((token) => combined.includes(token));
          });

          const total = rows.length;
          const ranked = rows
            .map((record) => ({
              type,
              item: buildSearchResultItem(type, record, tokens, categoryMap),
              relevance: searchRelevance(type, record, text, tokens),
            }))
            .sort((a, b) => b.relevance - a.relevance || new Date(b.item.publishedAt || b.item.publishedForDate || 0) - new Date(a.item.publishedAt || a.item.publishedForDate || 0));

          return { items: ranked, total };
        }),
      );

      const allItems = groups
        .flatMap((group) => group.items)
        .sort((a, b) => b.relevance - a.relevance || new Date(b.item.publishedAt || b.item.publishedForDate || 0) - new Date(a.item.publishedAt || a.item.publishedForDate || 0));

      const total = groups.reduce((sum, group) => sum + group.total, 0);
      const start = (page - 1) * limit;
      const facets = {
        subjects: [...new Set(allItems.flatMap(({ item }) => [item.subject, ...(item.subjects || []).map((s) => s.title), ...(item.subjectTags || [])]).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
        years: [...new Set(allItems.map(({ item }) => item.year).filter(Boolean))].sort((a, b) => b - a),
        categories: [...new Map(allItems.map(({ item }) => [String(item.category?._id || ''), item.category?.name]).filter(([id, name]) => id && name)).entries()].map(([id, name]) => ({ id, name })),
      };
      const items = allItems.slice(start, start + limit).map(({ type, item }) => ({
        type,
        item,
        category: item.category?.name || '',
        categoryId: item.category?._id ? String(item.category._id) : '',
        subject: item.subject || (item.subjects || []).map((s) => s.title).join(', ') || (item.subjectTags || []).join(', '),
        publishedAt: item.publishedAt || item.publishedForDate || null,
      }));
      const windowLimit = limit * 10;
      return { query: text, items, facets, page, limit, total, windowLimit, hasMore: page < 10 && start + items.length < Math.min(total, windowLimit) };
    },

    async getDashboardStats({ countBrokenLinks = async () => 0 } = {}) {
      const db = requireDb();
      const [
        papersSnap,
        syllabusSnap,
        mcqsSnap,
        setsSnap,
        affairsSnap,
        resourcesSnap,
        categoriesSnap,
        studentsSnap,
        documentsSnap,
        attemptsSnap,
        brokenLinks,
      ] = await Promise.all([
        db.collection(COLLECTION_NAMES.papers).get(),
        db.collection(COLLECTION_NAMES.syllabus).get(),
        db.collection(COLLECTION_NAMES.mcqs).get(),
        db.collection(COLLECTION_NAMES['practice-sets']).get(),
        db.collection(COLLECTION_NAMES['current-affairs']).get(),
        db.collection(COLLECTION_NAMES.resources).get(),
        db.collection(COLLECTION_NAMES.categories).get(),
        db.collection(COLLECTION_NAMES.students).get(),
        db.collection(COLLECTION_NAMES.documents).get(),
        db.collection(COLLECTION_NAMES.examAttempts).get(),
        countBrokenLinks(),
      ]);

      const docsOf = (snap) => snap.docs.map(docToObject).filter(Boolean);
      const papersList = docsOf(papersSnap);
      const allWorkflowRecords = [
        ...papersList,
        ...docsOf(syllabusSnap),
        ...docsOf(mcqsSnap),
        ...docsOf(setsSnap),
        ...docsOf(affairsSnap),
        ...docsOf(resourcesSnap),
        ...docsOf(categoriesSnap),
      ];

      return {
        papers: papersList.filter((p) => p.status !== 'archived').length,
        papersWithKeys: papersList.filter((p) => p.status !== 'archived' && p.answerKey?.workflowStatus === 'published').length,
        drafts: allWorkflowRecords.filter((r) => r.status === 'draft').length,
        publishedMcqs: docsOf(mcqsSnap).filter((m) => m.status === 'published').length,
        currentAffairs: docsOf(affairsSnap).filter((c) => c.status === 'published').length,
        resources: docsOf(resourcesSnap).filter((r) => r.status === 'published').length,
        verifiedPapers: papersList.filter((p) => p.status === 'published' && p.sourceCheck?.verified === true).length,
        brokenLinks,
        students: docsOf(studentsSnap).length,
        documents: docsOf(documentsSnap).filter((d) => d.status !== 'archived').length,
        examAttempts: docsOf(attemptsSnap).filter((a) => a.status === 'submitted').length,
      };
    },

    async listAdmin(type, query = {}, { page = 1, limit = 30 } = {}) {
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return null;
      const snapshot = await db.collection(collectionName).get();
      let items = snapshot.docs.map(docToObject).filter(Boolean);

      if (type === 'settings') {
        items = items.filter((item) => !item.archivedAt);
      } else if (type !== 'examinations') {
        items = items.filter((item) => query.status ? item.status === query.status : item.status !== 'archived');
      }

      if (query.exam || query.q || query.stage || query.language) {
        items = items.filter((item) => matchesFilter(item, type, { ...query, status: undefined }));
      }

      items = sortByDateDesc(items, 'updatedAt', 'createdAt');
      const total = items.length;
      const start = (page - 1) * limit;
      return { items: items.slice(start, start + limit), page, limit, total };
    },

    async createRecord(type, cleanedBody, adminId) {
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return { error: 'Content type not found.', status: 404 };

      if (type === 'examinations') {
        const dup = await db.collection(collectionName).where('exam', '==', cleanedBody.exam).limit(1).get();
        if (!dup.empty) return { error: `Examination ${cleanedBody.exam} already exists.`, status: 400 };
      }
      if (type === 'settings' && cleanedBody.key) {
        const dup = await db.collection(collectionName).where('key', '==', cleanedBody.key).limit(1).get();
        if (!dup.empty) return { error: `Setting key '${cleanedBody.key}' already exists.`, status: 400 };
      }

      const payload = normalizeCreatePayload(type, cleanedBody);
      if (type === 'settings') payload.updatedBy = String(adminId);
      const integrityError = validateRecordIntegrity(type, payload);
      if (integrityError) return { error: integrityError, status: 400 };

      const id = randomUUID();
      await db.collection(collectionName).doc(id).set(stripUndefined(payload));
      return { item: docToObject({ exists: true, id, data: () => payload }) };
    },

    async getById(type, id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return null;
      const snap = await db.collection(collectionName).doc(String(id)).get();
      return docToObject(snap);
    },

    async updateRecord(type, id, cleanedBody, adminId) {
      if (!isValidFirestoreId(String(id || ''))) return { error: 'Content not found.', status: 404 };
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return { error: 'Content type not found.', status: 404 };

      const docRef = db.collection(collectionName).doc(String(id));
      const snap = await docRef.get();
      const previous = docToObject(snap);
      if (!previous) return { error: 'Content not found.', status: 404 };

      const merged = { ...previous, ...cleanedBody, updatedAt: new Date() };
      if (type === 'syllabus' && Object.hasOwn(cleanedBody, 'subjects')) {
        merged.subjects = normalizeSyllabusSubjects(cleanedBody.subjects);
      }
      if (type === 'papers' && Object.hasOwn(cleanedBody, 'answerKey')) {
        merged.answerKey = {
          ...(previous.answerKey || {}),
          ...cleanedBody.answerKey,
          workflowStatus: 'draft',
          publishedAt: null,
          sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null },
        };
      }
      if (type !== 'examinations' && type !== 'settings') {
        Object.assign(merged, {
          status: 'draft',
          publishedAt: null,
          sourceCheck: { verified: false, sourceUrl: '', checkedAt: null, checkedBy: null },
        });
      }
      if (type === 'settings') {
        merged.updatedBy = String(adminId);
      }

      const integrityError = validateRecordIntegrity(type, merged);
      if (integrityError) return { error: integrityError, status: 400 };

      const { _id, id: _dropId, ...storable } = merged;
      await docRef.set(stripUndefined(storable));

      if (['papers', 'syllabus', 'resources'].includes(type)) {
        const previousDocIds = [previous.documentId, previous.answerKey?.documentId].filter(isValidFirestoreId);
        if (previousDocIds.length) {
          await this.updateDocumentsStatus(previousDocIds, 'draft');
        }
      }

      return { item: docToObject({ exists: true, id: String(id), data: () => storable }) };
    },

    async archiveRecord(type, id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const collectionName = COLLECTION_NAMES[type];
      if (!collectionName) return null;

      const docRef = db.collection(collectionName).doc(String(id));
      const snap = await docRef.get();
      const existing = docToObject(snap);
      if (!existing) return null;

      const now = new Date();
      const update = type === 'examinations'
        ? { active: false, updatedAt: now }
        : { status: 'archived', archivedAt: now, updatedAt: now };

      await docRef.set(stripUndefined(update), { merge: true });

      const docIds = [existing.documentId, existing.answerKey?.documentId].filter(isValidFirestoreId);
      if (docIds.length) {
        await this.updateDocumentsStatus(docIds, 'archived');
      }

      const nextSnap = await docRef.get();
      return docToObject(nextSnap);
    },

    async transitionWorkflow(type, id, action, { sourceUrl, verified, adminId }) {
      if (!WORKFLOW_TYPES.has(type)) {
        return { error: 'This content type has no publishing workflow.', code: 'INVALID_WORKFLOW', status: 400 };
      }
      if (!isValidFirestoreId(String(id || ''))) return { error: 'Content not found.', code: 'NOT_FOUND', status: 404 };
      const db = requireDb();
      const docRef = db.collection(COLLECTION_NAMES[type]).doc(String(id));
      const snap = await docRef.get();
      const item = docToObject(snap);
      if (!item) return { error: 'Content not found.', code: 'NOT_FOUND', status: 404 };

      const now = new Date();
      const patch = { updatedAt: now };

      if (action === 'preview') {
        if (item.status !== 'draft') {
          return { error: 'Only draft content can enter preview.', code: 'INVALID_TRANSITION', status: 409 };
        }
        patch.status = 'preview';
      } else if (action === 'check-source') {
        if (item.status !== 'preview' || typeof verified !== 'boolean') {
          return { error: 'Preview content and a verified boolean are required.', code: 'INVALID_SOURCE_CHECK', status: 400 };
        }
        let parsedUrl;
        try { parsedUrl = new URL(sourceUrl); } catch {
          return { error: 'A valid HTTPS source URL is required.', code: 'INVALID_SOURCE_CHECK', status: 400 };
        }
        if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname || parsedUrl.username || parsedUrl.password) {
          return { error: 'A valid HTTPS source URL without embedded credentials is required.', code: 'INVALID_SOURCE_CHECK', status: 400 };
        }
        patch.sourceCheck = {
          verified,
          sourceUrl: parsedUrl.toString(),
          checkedAt: now,
          checkedBy: String(adminId),
        };
        patch.status = verified ? 'source_checked' : 'preview';
      } else if (action === 'publish') {
        if (item.status !== 'source_checked' || !item.sourceCheck?.verified || !item.sourceCheck?.checkedAt || !item.sourceCheck?.checkedBy) {
          return { error: 'Verified source check is required before publishing.', code: 'SOURCE_CHECK_REQUIRED', status: 409 };
        }
        patch.status = 'published';
        patch.publishedAt = now;
        if (['papers', 'syllabus', 'current-affairs', 'resources'].includes(type)) {
          patch.verifiedAt = item.sourceCheck.checkedAt;
        }
        if (isValidFirestoreId(item.documentId)) {
          await this.updateDocumentsStatus([item.documentId], 'published');
        }
      } else if (action === 'unpublish') {
        if (item.status !== 'published') {
          return { error: 'Only published content can be unpublished.', code: 'INVALID_TRANSITION', status: 409 };
        }
        patch.status = 'draft';
        patch.publishedAt = null;
        if (isValidFirestoreId(item.documentId)) {
          await this.updateDocumentsStatus([item.documentId], 'draft');
        }
      } else if (action === 'archive') {
        patch.status = 'archived';
        patch.archivedAt = now;
        const docIds = [item.documentId, item.answerKey?.documentId].filter(isValidFirestoreId);
        if (docIds.length) {
          await this.updateDocumentsStatus(docIds, 'archived');
        }
      } else {
        return { error: 'Workflow action not found.', code: 'NOT_FOUND', status: 404 };
      }

      await docRef.set(stripUndefined(patch), { merge: true });
      const updatedSnap = await docRef.get();
      return { item: docToObject(updatedSnap) };
    },

    async transitionAnswerKey(paperId, action, { sourceUrl, verified, adminId }) {
      if (!isValidFirestoreId(String(paperId || ''))) return { error: 'Paper not found.', code: 'NOT_FOUND', status: 404 };
      const db = requireDb();
      const docRef = db.collection(COLLECTION_NAMES.papers).doc(String(paperId));
      const snap = await docRef.get();
      const paper = docToObject(snap);
      if (!paper) return { error: 'Paper not found.', code: 'NOT_FOUND', status: 404 };

      const key = { ...(paper.answerKey || {}) };
      const now = new Date();

      if (action === 'preview') {
        if ((key.workflowStatus || 'draft') !== 'draft') {
          return { error: 'Only draft answer keys can enter preview.', code: 'INVALID_TRANSITION', status: 409 };
        }
        key.workflowStatus = 'preview';
      } else if (action === 'check-source') {
        let parsedUrl;
        try { parsedUrl = new URL(sourceUrl); } catch {
          return { error: 'A verified HTTPS source URL is required.', code: 'INVALID_SOURCE_CHECK', status: 400 };
        }
        if (key.workflowStatus !== 'preview' || typeof verified !== 'boolean' || parsedUrl.protocol !== 'https:' || !parsedUrl.hostname || parsedUrl.username || parsedUrl.password) {
          return { error: 'Preview answer key and verified HTTPS source are required.', code: 'INVALID_SOURCE_CHECK', status: 400 };
        }
        key.sourceCheck = {
          verified,
          sourceUrl: parsedUrl.toString(),
          checkedAt: now,
          checkedBy: String(adminId),
        };
        key.workflowStatus = verified ? 'source_checked' : 'preview';
      } else if (action === 'publish') {
        if (key.workflowStatus !== 'source_checked' || !key.sourceCheck?.verified || !key.sourceCheck?.checkedAt || !key.sourceCheck?.checkedBy) {
          return { error: 'Verified source check is required before publishing.', code: 'SOURCE_CHECK_REQUIRED', status: 409 };
        }
        key.workflowStatus = 'published';
        key.publishedAt = now;
        key.verifiedAt = key.sourceCheck.checkedAt;
        if (isValidFirestoreId(key.documentId)) {
          await this.updateDocumentsStatus([key.documentId], 'published');
        }
      } else if (action === 'unpublish') {
        if (key.workflowStatus !== 'published') {
          return { error: 'Only published answer keys can be unpublished.', code: 'INVALID_TRANSITION', status: 409 };
        }
        key.workflowStatus = 'draft';
        key.publishedAt = null;
        if (isValidFirestoreId(key.documentId)) {
          await this.updateDocumentsStatus([key.documentId], 'draft');
        }
      } else if (action === 'archive') {
        key.workflowStatus = 'archived';
        if (isValidFirestoreId(key.documentId)) {
          await this.updateDocumentsStatus([key.documentId], 'archived');
        }
      } else {
        return { error: 'Answer-key action not found.', code: 'NOT_FOUND', status: 404 };
      }

      await docRef.set(stripUndefined({ answerKey: key, updatedAt: now }), { merge: true });
      const updated = await docRef.get();
      return { item: docToObject(updated) };
    },

    async createDocument({ storageKey, originalName, mimeType, size, sha256, uploadedBy, status = 'draft' }) {
      const db = requireDb();
      const id = randomUUID();
      const now = new Date();
      const record = {
        storageKey,
        originalName,
        mimeType,
        size,
        sha256,
        status,
        uploadedBy: String(uploadedBy),
        createdAt: now,
        updatedAt: now,
      };
      await db.collection(COLLECTION_NAMES.documents).doc(id).set(stripUndefined(record));
      return { ...record, _id: id, id };
    },

    async getDocumentById(id, { publishedOnly = false } = {}) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const snap = await db.collection(COLLECTION_NAMES.documents).doc(String(id)).get();
      const doc = docToObject(snap);
      if (!doc) return null;
      if (publishedOnly && doc.status !== 'published') return null;
      return doc;
    },

    async listDocuments({ page = 1, limit = 50, status = '' } = {}) {
      const db = requireDb();
      const snapshot = await db.collection(COLLECTION_NAMES.documents).get();
      let items = snapshot.docs.map(docToObject).filter(Boolean);
      items = items.filter((doc) => (status ? doc.status === status : doc.status !== 'archived'));
      items = sortByDateDesc(items, 'updatedAt', 'createdAt').map(({ storageKey: _secret, ...safe }) => safe);
      const total = items.length;
      const start = (page - 1) * limit;
      return { items: items.slice(start, start + limit), page, limit, total };
    },

    async updateDocumentsStatus(ids = [], status) {
      const db = requireDb();
      const now = new Date();
      const validIds = [...new Set((ids || []).map((id) => String(id || '')).filter(isValidFirestoreId))];
      await Promise.all(
        validIds.map((docId) =>
          db.collection(COLLECTION_NAMES.documents).doc(docId).set({ status, updatedAt: now }, { merge: true }).catch(() => {}),
        ),
      );
    },

    async deleteDocument(id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const docRef = db.collection(COLLECTION_NAMES.documents).doc(String(id));
      const snap = await docRef.get();
      const existing = docToObject(snap);
      if (!existing) return null;
      await docRef.delete();
      return existing;
    },
  };
}
