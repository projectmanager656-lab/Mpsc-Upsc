import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { buildProgressData, buildSearchFilter, calculateExamResult, normalizeSearchQuery, searchTokens } from '../src/routes/content.js';
import { digest, hashPassword, verifyPassword } from '../src/security/passwords.js';

async function withServer(app, run) {
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}
const config = { nodeEnv: 'test', clientOrigin: 'http://localhost:5173' };

test('health accurately reports unavailable database', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'disconnected' }), async (base) => {
    const response = await fetch(`${base}/api/v1/health`);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).database, 'disconnected');
  });
});

test('public endpoints are unavailable when database is disconnected', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'disconnected' }), async (base) => {
    for (const path of ['papers', 'search?q=history', 'syllabus', 'practice-sets', 'current-affairs', 'resources']) {
      const response = await fetch(`${base}/api/v1/public/${path}`);
      assert.equal(response.status, 503, path);
    }
  });
});

test('published public queries filter out drafts and hide unverified answer keys', async () => {
  let seen;
  const PaperModel = {
    find(query) {
      seen = query;
      return { sort() { return this; }, skip() { return this; }, limit() { return this; }, async lean() {
        return [{ exam: 'MPSC', answerKey: { workflowStatus: 'draft', url: 'private' }, sourceCheck: { verified: false } }];
      } };
    },
    async countDocuments() { return 1; },
  };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { papers: PaperModel } }), async (base) => {
    const response = await fetch(`${base}/api/v1/public/papers?exam=MPSC`);
    assert.equal(response.status, 200);
    assert.equal(seen.status, 'published');
    assert.equal(seen.exam, 'MPSC');
    const body = await response.json();
    assert.equal(body.items[0].answerKey, null);
    assert.equal('sourceCheck' in body.items[0], false);
  });
});

test('public content strips unsafe external URL schemes and credentials', async () => {
  const findOnePage = (item) => ({ find() { return { sort() { return this; }, skip() { return this; }, limit() { return this; }, async lean() { return [{ ...item }]; } }; }, async countDocuments() { return 1; } });
  const PaperModel = findOnePage({ _id: 'paper-1', paper: 'Paper I', status: 'published', paperUrl: 'javascript:alert(1)', answerKey: { workflowStatus: 'published', status: 'FINAL', url: 'https://user:secret@unsafe.example/key', sourceUrl: 'javascript:alert(2)', sourceCheck: { verified: true, sourceUrl: 'https://user:secret@official.example/' } } });
  const ResourceModel = findOnePage({ _id: 'resource-1', title: 'Reference', status: 'published', sourceUrl: 'data:text/html,unsafe' });
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { papers: PaperModel, resources: ResourceModel } }), async (base) => {
    const paper = await (await fetch(`${base}/api/v1/public/papers`)).json();
    assert.equal(paper.items[0].paperUrl, '');
    assert.equal(paper.items[0].answerKey.url, '');
    assert.equal(paper.items[0].answerKey.sourceUrl, '');
    const resource = await (await fetch(`${base}/api/v1/public/resources`)).json();
    assert.equal(resource.items[0].sourceUrl, '');
  });
});

test('admin endpoints reject missing sessions and invalid input', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected' }), async (base) => {
    const unauthorized = await fetch(`${base}/api/v1/admin/papers`);
    assert.equal(unauthorized.status, 401);
    const badCsrf = await fetch(`${base}/api/v1/admin/papers`, { headers: { cookie: 'aasha_admin=opaque; aasha_csrf=csrf' } });
    assert.equal(badCsrf.status, 403);
    const badJson = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: config.clientOrigin }, body: '{' });
    assert.equal(badJson.status, 400);
  });
});

test('admin password hashes are salted and verified without storing plaintext', async () => {
  const password = 'a long unique test password';
  const encoded = await hashPassword(password);
  assert.match(encoded, /^scrypt\$[a-f\d]{32}\$[a-f\d]{128}$/i);
  assert.notEqual(encoded, password);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('incorrect password', encoded), false);
});

test('expired and disabled administrator sessions are rejected', async () => {
  let sessionFilter;
  const expiredSession = { findOne(filter) { sessionFilter = filter; return Promise.resolve(null); } };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', authModels: { AdminSession: expiredSession } }), async (base) => {
    const response = await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: 'aasha_admin=expired-session' } });
    assert.equal(response.status, 401);
    assert.deepEqual(sessionFilter.revokedAt, null);
    assert.ok(sessionFilter.expiresAt.$gt instanceof Date);
  });

  const SessionModel = { async findOne() { return { admin: 'disabled-admin' }; } };
  const AdminModel = { findOne() { return { select: async () => null }; } };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', SessionModel, AdminModel }), async (base) => {
    const response = await fetch(`${base}/api/v1/admin/dashboard`, { headers: { cookie: 'aasha_admin=valid-looking; aasha_csrf=csrf', 'x-csrf-token': 'csrf' } });
    assert.equal(response.status, 401);
  });
});

test('admin login has a dedicated brute-force rate limit', async () => {
  let failedAudits = 0;
  const AdminModel = { findOne() { return { select: async () => null }; } };
  const AuditModel = { async create() { failedAudits += 1; } };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', authModels: { Admin: AdminModel, AdminSession: {}, AuditLog: AuditModel } }), async (base) => {
    let last;
    for (let index = 0; index < 7; index += 1) {
      last = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: config.clientOrigin, cookie: 'aasha_csrf=csrf', 'x-csrf-token': 'csrf' }, body: JSON.stringify({ email: 'not-an-admin@example.test', password: `test-secret-${index}` }) });
      if (index < 6) assert.equal(last.status, 401);
    }
    assert.equal(last.status, 429);
    assert.equal(failedAudits, 6);
  });
});

test('admin login rejects invalid credentials and accounts outside the admin collection', async () => {
  const password = 'valid administrator password';
  const administrator = { _id: 'admin-credentials', name: 'Test Admin', email: 'admin@example.test', passwordHash: await hashPassword(password), active: true };
  const auditEvents = [];
  let sessionCreates = 0;
  const AdminModel = { findOne({ email }) { return { select: async () => email === administrator.email ? administrator : null }; } };
  const SessionModel = { async create() { sessionCreates += 1; } };
  const AuditModel = { async create(event) { auditEvents.push(event); } };

  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', authModels: { Admin: AdminModel, AdminSession: SessionModel, AuditLog: AuditModel } }), async (base) => {
    const login = (email, attemptPassword) => fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: config.clientOrigin, cookie: 'aasha_csrf=csrf', 'x-csrf-token': 'csrf' },
      body: JSON.stringify({ email, password: attemptPassword }),
    });
    const wrongPassword = await login(administrator.email, 'incorrect password');
    const nonAdmin = await login('student@example.test', password);
    assert.equal(wrongPassword.status, 401);
    assert.equal(nonAdmin.status, 401);
    assert.deepEqual((await wrongPassword.json()).error, { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    assert.deepEqual((await nonAdmin.json()).error, { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
  });

  assert.equal(sessionCreates, 0);
  assert.deepEqual(auditEvents.map((entry) => entry.outcome), ['failure', 'failure']);
});

test('successful production login uses secure session cookies and logout revokes the session', async () => {
  const password = 'this is a secure test passphrase';
  const administrator = { _id: 'admin-1', name: 'Test Admin', email: 'admin@example.test', passwordHash: await hashPassword(password), active: true, async save() {} };
  let sessionDoc; const auditEvents = []; const logged = []; const originalInfo = console.info;
  const AdminModel = { findOne() { return { select: async () => administrator }; }, findById() { return { select: async () => administrator }; } };
  const SessionModel = {
    async create(body) { sessionDoc = { ...body, admin: administrator._id }; return sessionDoc; },
    async findOne(filter) { return sessionDoc && !sessionDoc.revokedAt && sessionDoc.tokenHash === filter.tokenHash && (!filter.csrfHash || sessionDoc.csrfHash === filter.csrfHash) ? sessionDoc : null; },
    async updateOne(_filter, update) { Object.assign(sessionDoc, update.$set); },
  };
  const AuditModel = { async create(event) { auditEvents.push(event); } };
  console.info = (line) => logged.push(String(line));
  try {
    await withServer(createApp({ env: { ...config, nodeEnv: 'production', clientOrigin: 'https://study.example.test' }, getDatabaseState: () => 'connected', authModels: { Admin: AdminModel, AdminSession: SessionModel, AuditLog: AuditModel }, AdminModel, SessionModel }), async (base) => {
      const login = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://study.example.test', cookie: 'aasha_csrf=csrf-value', 'x-csrf-token': 'csrf-value' }, body: JSON.stringify({ email: administrator.email, password }) });
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie') || '';
      assert.match(cookie, /HttpOnly/i); assert.match(cookie, /Secure/i); assert.match(cookie, /SameSite=Strict/i); assert.match(cookie, /Path=\/api\/v1/i);
      const sessionToken = cookie.match(/aasha_admin=([^;]+)/)?.[1]; assert.ok(sessionToken);
      const session = await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: `aasha_admin=${sessionToken}` } });
      assert.equal(session.status, 200);
      assert.equal((await session.json()).admin.email, administrator.email);
      const logout = await fetch(`${base}/api/v1/auth/logout`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://study.example.test', cookie: `aasha_admin=${sessionToken}; aasha_csrf=csrf-value`, 'x-csrf-token': 'csrf-value' }, body: '{}' });
      assert.equal(logout.status, 204);
      assert.ok(sessionDoc.revokedAt instanceof Date);
      const sessionAfterLogout = await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: `aasha_admin=${sessionToken}` } });
      assert.equal(sessionAfterLogout.status, 401);
      const dashboardAfterLogout = await fetch(`${base}/api/v1/admin/dashboard`, { headers: { cookie: `aasha_admin=${sessionToken}; aasha_csrf=csrf-value`, 'x-csrf-token': 'csrf-value' } });
      assert.equal(dashboardAfterLogout.status, 401);
      assert.deepEqual(auditEvents.map((entry) => entry.action), ['auth.login', 'auth.logout']);
    });
  } finally { console.info = originalInfo; }
  assert.equal(logged.some((line) => line.includes(password)), false);
});

test('CORS does not allow an unconfigured origin', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'disconnected' }), async (base) => {
    const response = await fetch(`${base}/api/v1/health`, { headers: { origin: 'https://untrusted.example' } });
    assert.notEqual(response.headers.get('access-control-allow-origin'), 'https://untrusted.example');
  });
});

test('admin CRUD creates draft content and blocks publishing without source verification', async () => {
  const doc = { _id: 'paper-1', status: 'draft', answerKey: {}, async save() {} };
  const PaperModel = {
    async create(body) { Object.assign(doc, body); return doc; },
    async findById() { return doc; },
  };
  const SessionModel = { async findOne() { return { admin: 'admin-1' }; } };
  const AdminModel = { findOne() { return { select: async () => ({ _id: 'admin-1' }) }; } };
  const AuditModel = { async create() {} };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', adminModels: { papers: PaperModel }, SessionModel, AdminModel, AuditModel }), async (base) => {
    const headers = { 'content-type': 'application/json', cookie: 'aasha_admin=session; aasha_csrf=csrf', 'x-csrf-token': 'csrf' };
    const created = await fetch(`${base}/api/v1/admin/papers`, { method: 'POST', headers, body: JSON.stringify({ exam: 'MPSC', stage: 'Prelims', year: 2026, paper: 'Paper I', language: 'English', paperUrl: 'https://official.example/paper' }) });
    assert.equal(created.status, 201);
    assert.equal(doc.status, 'draft');
    const publish = await fetch(`${base}/api/v1/admin/papers/paper-1/publish`, { method: 'POST', headers, body: '{}' });
    assert.equal(publish.status, 409);
  });
});

test('PDF upload requires an authenticated CSRF-protected admin session and stores bytes outside MongoDB', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  const created = [];
  const DocumentModel = { async create(body) { const item = { ...body, _id: `doc-${created.length + 1}` }; created.push(item); return item; } };
  const SessionModel = { async findOne() { return { admin: 'admin-1' }; } };
  const AdminModel = { findOne() { return { select: async () => ({ _id: 'admin-1' }) }; } };
  const AuditLogModel = { async create() {} };
  try {
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', storageDir, DocumentModel, SessionModel, AdminModel, AuditModel: AuditLogModel }), async (base) => {
      const form = new FormData(); form.append('file', new Blob(['%PDF-1.4\nvalid pdf bytes'], { type: 'application/pdf' }), 'paper.pdf');
      const response = await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', headers: { cookie: 'aasha_admin=session; aasha_csrf=csrf', 'x-csrf-token': 'csrf' }, body: form });
      assert.equal(response.status, 201);
      const payload = await response.json();
      assert.equal(payload.document.mimeType, 'application/pdf');
      assert.equal('storageKey' in payload.document, false);
      assert.equal(created.length, 1);
      const stored = await readdir(storageDir);
      assert.equal(stored.length, 1);
      assert.match((await readFile(path.join(storageDir, stored[0]))).toString(), /^%PDF-/);
    });
  } finally { await rm(storageDir, { recursive: true, force: true }); }
});

test('PDF upload rejects non-PDF content with a PDF MIME type', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  const DocumentModel = { async create() { assert.fail('Invalid file must not create document metadata.'); } };
  const SessionModel = { async findOne() { return { admin: 'admin-1' }; } };
  const AdminModel = { findOne() { return { select: async () => ({ _id: 'admin-1' }) }; } };
  try {
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', storageDir, DocumentModel, SessionModel, AdminModel, AuditModel: { async create() {} } }), async (base) => {
      const form = new FormData(); form.append('file', new Blob(['not a pdf'], { type: 'application/pdf' }), 'fake.pdf');
      const response = await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', headers: { cookie: 'aasha_admin=session; aasha_csrf=csrf', 'x-csrf-token': 'csrf' }, body: form });
      assert.equal(response.status, 415);
      assert.equal((await response.json()).error.code, 'INVALID_PDF');
      assert.deepEqual(await readdir(storageDir), []);
    });
  } finally { await rm(storageDir, { recursive: true, force: true }); }
});

test('PDF uploads reject requests without a session and CSRF token', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  try {
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', storageDir }), async (base) => {
      const form = new FormData(); form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'paper.pdf');
      const response = await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', body: form });
      assert.equal(response.status, 401);
      assert.deepEqual(await readdir(storageDir), []);
    });
  } finally { await rm(storageDir, { recursive: true, force: true }); }
});

test('admin document preview requires a session and uses a private storage directory', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-preview-'));
  const storageKey = 'a235a653-243d-4fa5-9d9a-6dcde2ac4a1b.pdf';
  const { writeFile, stat } = await import('node:fs/promises');
  await writeFile(path.join(storageDir, storageKey), '%PDF-1.4\npreview');
  const DocumentModel = { findById() { return { select: async () => ({ storageKey }) }; } };
  const SessionModel = { async findOne() { return { admin: 'admin-1' }; } };
  const AdminModel = { findOne() { return { select: async () => ({ _id: 'admin-1' }) }; } };
  try {
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', storageDir, DocumentModel, SessionModel, AdminModel }), async (base) => {
      const denied = await fetch(`${base}/api/v1/admin/documents/doc-1/preview`);
      assert.equal(denied.status, 401);
      const allowed = await fetch(`${base}/api/v1/admin/documents/doc-1/preview`, { headers: { cookie: 'aasha_admin=session; aasha_csrf=csrf', 'x-csrf-token': 'csrf' } });
      assert.equal(allowed.status, 200);
      assert.match(await allowed.text(), /^%PDF-/);
      assert.equal((await stat(storageDir)).mode & 0o777, 0o700);
    });
  } finally { await rm(storageDir, { recursive: true, force: true }); }
});

test('public PDF downloads are available only after document publication and use safe storage keys', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  let storageKey = '2f31e802-401f-4fa7-963e-c1c46b97ef0d.pdf';
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(storageDir, storageKey), '%PDF-1.4\npublic');
  let status = 'draft';
  const DocumentModel = { findOne() { return { select: async () => status === 'published' ? { storageKey, originalName: 'public.pdf', size: 15 } : null }; } };
  try {
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', storageDir, DocumentModel }), async (base) => {
      const hidden = await fetch(`${base}/api/v1/public/documents/doc-1`);
      assert.equal(hidden.status, 404);
      status = 'published';
      const shown = await fetch(`${base}/api/v1/public/documents/doc-1?download=1`);
      assert.equal(shown.status, 200);
      assert.match(shown.headers.get('content-disposition'), /^attachment;/);
      assert.equal((await shown.text()).startsWith('%PDF-'), true);
      storageKey = '../../private.txt';
      const unsafePath = await fetch(`${base}/api/v1/public/documents/doc-1`);
      assert.equal(unsafePath.status, 404);
      storageKey = '2f31e802-401f-4fa7-963e-c1c46b97ef0d.pdf'; status = 'archived';
      const archived = await fetch(`${base}/api/v1/public/documents/doc-1`);
      assert.equal(archived.status, 404);
    });
  } finally { await rm(storageDir, { recursive: true, force: true }); }
});

const participantId = 'e8baf0de-7489-4707-999b-65ba715d5b1e';
function examHarness({ setStatus = 'published', publishedQuestions = true } = {}) {
  const set = { _id: 'set-1', title: 'Timed practice', exam: 'UPSC', stage: 'Prelims', subject: 'Polity', topic: 'Rights', language: 'English', questionCount: 1, durationMinutes: 30, marksPerQuestion: 2, negativeMarking: 0.5, randomizeQuestions: false, randomizeOptions: false, questions: ['q-1', 'q-unpublished'] };
  const question = { _id: 'q-1', question: 'Which answer is correct?', options: ['A', 'B', 'C', 'D'], correctAnswer: 1, explanation: 'B is supported by the stated rule.', reference: 'https://official.example/source', subject: 'Polity', topic: 'Rights', exam: 'UPSC', status: 'published' };
  let attempt = null;
  const setModel = { findOne: () => ({ lean: async () => setStatus === 'published' ? { ...set, status: 'published' } : null }) };
  const questionModel = { find: () => ({ lean: async () => publishedQuestions ? [question] : [] }) };
  const attemptModel = {
    async create(body) { attempt = { ...body, _id: 'attempt-1' }; return attempt; },
    findOne: () => ({ select: async () => attempt }),
    async findOneAndUpdate(filter, update) { if (!attempt || attempt.status !== 'in_progress' || String(filter._id) !== String(attempt._id)) return null; Object.assign(attempt, update.$set); return attempt; },
  };
  return { setModel, questionModel, attemptModel, getAttempt: () => attempt };
}

test('exam result calculation applies negative marking and counts unanswered questions by subject', () => {
  const questionSnapshot = [
    { question: 'q1', prompt: 'One', options: ['a', 'b', 'c', 'd'], correctIndex: 1, optionOrder: [1, 0, 2, 3], explanation: 'why', subject: 'Polity' },
    { question: 'q2', prompt: 'Two', options: ['a', 'b', 'c', 'd'], correctIndex: 0, optionOrder: [0, 1, 2, 3], explanation: 'why', subject: 'History' },
    { question: 'q3', prompt: 'Three', options: ['a', 'b', 'c', 'd'], correctIndex: 2, optionOrder: [0, 1, 2, 3], explanation: 'why', subject: 'Polity' },
  ];
  const result = calculateExamResult({ questionSnapshot, answers: [{ question: 'q1', selectedIndex: 0 }, { question: 'q2', selectedIndex: 2 }], marksPerQuestion: 2, negativeMarking: 0.5, startedAt: new Date(0), expiresAt: new Date(120_000), now: new Date(60_000) });
  assert.equal(result.totalQuestions, 3);
  assert.equal(result.attempted, 2);
  assert.equal(result.incorrect, 1);
  assert.equal(result.unanswered, 1);
  assert.equal(result.marks, 1.5);
  assert.equal(result.subjectAnalysis.find((subject) => subject.subject === 'Polity').unanswered, 1);
  assert.equal(result.timeTakenSeconds, 60);
});

test('exam start only snapshots published questions and hides answer keys until submission', async () => {
  const harness = examHarness();
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': harness.setModel }, McqModel: harness.questionModel, AttemptModel: harness.attemptModel }), async (base) => {
    const response = await fetch(`${base}/api/v1/public/exams/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }) });
    assert.equal(response.status, 201);
    const { exam } = await response.json();
    assert.equal(exam.questions.length, 1);
    assert.equal(exam.questions[0].id, 'q-1');
    assert.equal('correctAnswer' in exam.questions[0], false);
    assert.equal('correctIndex' in exam.questions[0], false);
    assert.equal('explanation' in exam.questions[0], false);
    assert.equal(JSON.stringify(exam).includes('B is supported'), false);
  });
});

test('published practice-set reads omit answer keys and explanations', async () => {
  const setModel = {
    find() { return { sort() { return this; }, skip() { return this; }, limit() { return this; }, populate() { return this; }, async lean() { return [{ _id: 'set-1', status: 'published', questions: [{ _id: 'q-1', status: 'published', question: 'Question', options: ['A', 'B', 'C', 'D'], correctAnswer: 2, explanation: 'Hidden until submit.', subject: 'Polity' }] }]; } }; },
    async countDocuments() { return 1; },
  };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': setModel } }), async (base) => {
    const response = await fetch(`${base}/api/v1/public/practice-sets`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.items[0].questions[0].question, 'Question');
    assert.equal('correctAnswer' in payload.items[0].questions[0], false);
    assert.equal('explanation' in payload.items[0].questions[0], false);
  });
});

test('exam submission rejects invalid choices, reports server score, and prevents duplicate submission', async () => {
  const harness = examHarness();
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': harness.setModel }, McqModel: harness.questionModel, AttemptModel: harness.attemptModel }), async (base) => {
    const started = await fetch(`${base}/api/v1/public/exams/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }) });
    const { exam } = await started.json();
    const invalid = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 8 }], markedForReview: [] }) });
    assert.equal(invalid.status, 400);
    const submitted = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 0 }], markedForReview: [] }) });
    assert.equal(submitted.status, 200);
    const body = await submitted.json();
    assert.equal(body.result.incorrect, 1);
    assert.equal(body.result.marks, -0.5);
    assert.equal(body.result.review[0].correctIndex, 1);
    assert.equal(body.result.review[0].explanation, 'B is supported by the stated rule.');
    const duplicate = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: [], markedForReview: [] }) });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'DUPLICATE_SUBMISSION');
  });
});

test('saved exam answers and review marks are restored when the attempt is fetched again', async () => {
  const harness = examHarness();
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': harness.setModel }, McqModel: harness.questionModel, AttemptModel: harness.attemptModel }), async (base) => {
    const started = await fetch(`${base}/api/v1/public/exams/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }) });
    const { exam } = await started.json();
    const saved = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/answers`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 2 }], markedForReview: ['q-1'] }) });
    assert.equal(saved.status, 200);
    const resumed = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}`);
    const payload = await resumed.json();
    assert.deepEqual(payload.exam.answers, [{ questionId: 'q-1', selectedIndex: 2 }]);
    assert.deepEqual(payload.exam.markedForReview, ['q-1']);
    assert.equal('correctIndex' in payload.exam.questions[0], false);
  });
});

test('expired exams submit with expired status, while unpublished sets and questions cannot start', async () => {
  const expiredHarness = examHarness();
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': expiredHarness.setModel }, McqModel: expiredHarness.questionModel, AttemptModel: expiredHarness.attemptModel }), async (base) => {
    const started = await fetch(`${base}/api/v1/public/exams/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }) });
    const { exam } = await started.json(); expiredHarness.getAttempt().expiresAt = new Date(Date.now() - 1);
    const response = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: [], markedForReview: [] }) });
    assert.equal(response.status, 200); assert.equal((await response.json()).status, 'expired');
  });
  for (const options of [{ setStatus: 'draft' }, { publishedQuestions: false }]) {
    const harness = examHarness(options);
    await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'practice-sets': harness.setModel }, McqModel: harness.questionModel, AttemptModel: harness.attemptModel }), async (base) => {
      const response = await fetch(`${base}/api/v1/public/exams/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }) });
      assert.equal(response.status, options.setStatus === 'draft' ? 404 : 409);
    });
  }
});

test('progress aggregation uses submitted results and applies minimum-data rules', () => {
  const attempt = (id, marks, accuracy, subjects, review, seconds = 60) => ({ _id: id, setTitle: id, exam: 'MPSC', stage: 'Prelims', submittedAt: new Date(`2026-01-0${id === 'a' ? 1 : 2}T00:00:00Z`), result: { marks, maxMarks: 10, accuracy, attempted: 4, correct: 3, incorrect: 1, unanswered: 1, timeTakenSeconds: seconds, subjectAnalysis: subjects, review } });
  const attempts = [
    attempt('a', 5, 75, [{ subject: 'Polity', total: 3, attempted: 2, correct: 1, incorrect: 1, unanswered: 1, marks: 1 }, { subject: 'History', total: 2, attempted: 2, correct: 2, incorrect: 0, unanswered: 0, marks: 4 }], [{ subject: 'Polity', topic: 'Rights', attempted: true, correct: false }, { subject: 'Polity', topic: 'Rights', attempted: true, correct: true }]),
    attempt('b', 8, 50, [{ subject: 'Polity', total: 3, attempted: 2, correct: 1, incorrect: 1, unanswered: 1, marks: 1 }, { subject: 'History', total: 2, attempted: 2, correct: 1, incorrect: 1, unanswered: 0, marks: 1 }], [{ subject: 'Polity', topic: 'Rights', attempted: true, correct: false }, { subject: 'Polity', topic: 'Rights', attempted: false, correct: false }], 120),
  ];
  const progress = buildProgressData(attempts);
  assert.equal(progress.summary.totalExams, 2);
  assert.equal(progress.summary.averageMarks, 6.5);
  assert.equal(progress.summary.totalTimeSeconds, 180);
  assert.equal(progress.subjects.find((item) => item.subject === 'Polity').performanceStatus, 'average');
  assert.equal(progress.bestSubject, 'History');
  const topic = progress.topics.find((item) => item.topic === 'Rights');
  assert.equal(topic.questionsAttempted, 3);
  assert.equal(topic.performanceStatus, 'needs_improvement');
  assert.equal(progress.recentAttempts.length, 2);
  const early = buildProgressData([attempt('a', 5, 75, [{ subject: 'Polity', total: 2, attempted: 2, correct: 2, incorrect: 0, unanswered: 0, marks: 4 }], [{ subject: 'Polity', topic: 'Rights', attempted: true, correct: true }])]);
  assert.equal(early.subjects[0].performanceStatus, 'insufficient_data');
  assert.equal(early.topics[0].performanceStatus, 'insufficient_data');
  assert.equal(early.bestSubject, null);
});

test('progress endpoint hashes browser identity and only queries submitted attempts', async () => {
  const requested = [];
  const records = [{ _id: 'attempt-1', setTitle: 'Practice', exam: 'UPSC', stage: 'Prelims', submittedAt: new Date(), result: { marks: 2, maxMarks: 2, accuracy: 100, attempted: 1, correct: 1, incorrect: 0, unanswered: 0, timeTakenSeconds: 30, subjectAnalysis: [], review: [] } }];
  const AttemptModel = { find(filter) { requested.push(filter); return { select() { return this; }, sort() { return this; }, async lean() { return records; } }; } };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', AttemptModel }), async (base) => {
    const invalid = await fetch(`${base}/api/v1/public/exams/progress?participantId=invalid`);
    assert.equal(invalid.status, 400);
    const response = await fetch(`${base}/api/v1/public/exams/progress?participantId=${participantId}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).summary.totalExams, 1);
    assert.equal(requested.length, 1);
    assert.deepEqual(requested[0], { participantHash: digest(participantId), status: 'submitted' });
  });
});

test('history result details are available only to their browser participant ID', async () => {
  const record = { _id: '507f1f77bcf86cd799439011', participantHash: digest(participantId), status: 'submitted', setTitle: 'Private mock', exam: 'MPSC', stage: 'Prelims', result: { review: [{ prompt: 'Only this browser may see this.' }] } };
  let seen;
  const AttemptModel = { findOne(filter) { seen = filter; return { select() { return this; }, async lean() { return filter.participantHash === record.participantHash ? record : null; } }; } };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', AttemptModel }), async (base) => {
    const own = await fetch(`${base}/api/v1/public/exams/history/${record._id}?participantId=${participantId}`);
    assert.equal(own.status, 200);
    assert.equal((await own.json()).exam.result.review[0].prompt, 'Only this browser may see this.');
    assert.equal(seen.participantHash, digest(participantId));
    const otherId = 'c8baf0de-7489-4707-999b-65ba715d5b1e';
    const other = await fetch(`${base}/api/v1/public/exams/history/${record._id}?participantId=${otherId}`);
    assert.equal(other.status, 404);
  });
});

test('search normalization preserves Marathi and handles punctuation, spacing, and partial tokens', () => {
  assert.equal(normalizeSearchQuery('  CIVIL—Services   '), 'civil—services');
  assert.deepEqual(searchTokens('  CIVIL—Services / संविधान  '), ['civil', 'services', 'संविधान']);
  const filter = buildSearchFilter('current-affairs', { exam: 'UPSC', subject: 'अर्थव्यवस्था' }, searchTokens('भारतीय अर्थव्यवस्था'));
  assert.equal(filter.status, 'published');
  assert.equal(filter.exams, 'UPSC');
  assert.deepEqual(filter.subjectTags, { $regex: 'अर्थव्यवस्था', $options: 'i' });
  assert.equal(filter.$and.length, 2);
  const resourceFilter = buildSearchFilter('resources', { category: '507f1f77bcf86cd799439011' }, searchTokens('reference'));
  assert.equal(resourceFilter.category, '507f1f77bcf86cd799439011');
});

test('published content search supports Marathi queries, subject and type filters, relevance metadata, and page loading', async () => {
  const records = Array.from({ length: 25 }, (_, index) => ({ _id: `507f1f77bcf86cd7994390${String(index).padStart(2, '0')}`, status: 'published', title: index === 0 ? 'भारतीय' : `भारतीय संविधान संदर्भ ${index}`, description: 'मूळ संदर्भ', subjectTags: ['Polity'], exams: ['UPSC'], language: 'Marathi', publishedAt: new Date(2026, 0, index + 1) }));
  records.push({ _id: '507f1f77bcf86cd799439099', status: 'draft', title: 'भारतीय संविधान गुप्त मसुदा', subjectTags: ['Polity'] });
  const observed = [];
  const CurrentAffairModel = {
    find(filter) { observed.push(filter); const published = records.filter((record) => record.status === filter.status); return { select() { return this; }, sort() { return this; }, limit(count) { this.count = count; return this; }, async lean() { return published.slice(0, this.count); } }; },
    async countDocuments(filter) { return records.filter((record) => record.status === filter.status).length; },
  };
  await withServer(createApp({ env: config, getDatabaseState: () => 'connected', publicModels: { 'current-affairs': CurrentAffairModel } }), async (base) => {
    const firstResponse = await fetch(`${base}/api/v1/public/search?q=${encodeURIComponent('भारतीय')}&type=current-affairs&subject=Polity&exam=UPSC&limit=20&page=1`);
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.items.length, 20);
    assert.equal(first.total, 25);
    assert.equal(first.hasMore, true);
    assert.equal(first.items[0].type, 'current-affairs');
    assert.equal(first.items[0].item.title, 'भारतीय');
    assert.equal(first.items.some((entry) => entry.item.title.includes('गुप्त मसुदा')), false);
    assert.equal('status' in first.items[0].item, false);
    assert.equal(first.items[0].subject, 'Polity');
    assert.equal(observed[0].status, 'published');
    assert.equal(observed[0].exams, 'UPSC');
    assert.deepEqual(observed[0].subjectTags, { $regex: 'Polity', $options: 'i' });
    const secondResponse = await fetch(`${base}/api/v1/public/search?q=${encodeURIComponent('भारतीय संविधान')}&type=current-affairs&limit=20&page=2`);
    const second = await secondResponse.json();
    assert.equal(second.items.length, 5);
    assert.equal(second.hasMore, false);
    const tooLong = await fetch(`${base}/api/v1/public/search?q=${'x'.repeat(101)}`);
    assert.equal(tooLong.status, 400);
    const badCategory = await fetch(`${base}/api/v1/public/search?q=source&category=invalid`);
    assert.equal(badCategory.status, 400);
  });
});
