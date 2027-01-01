import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { buildProgressData, calculateExamResult, normalizeSearchQuery, searchTokens } from '../src/routes/content.js';
import { createAdminAuthRepository, createContentRepository } from '../src/repositories/firestore/index.js';
import { hashPassword, verifyPassword } from '../src/security/passwords.js';

function createMemoryFirestore() {
  const store = new Map();

  const ensureCol = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const getPath = (obj, field) => field.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);

  const makeDocRef = (colPath, id) => {
    const colMap = ensureCol(colPath);
    return {
      id,
      collection(subName) {
        return makeCollection(`${colPath}/${id}/${subName}`);
      },
      async get() {
        const data = colMap.get(id);
        return data !== undefined
          ? { exists: true, id, ref: this, data: () => structuredClone(data) }
          : { exists: false, id, ref: this, data: () => undefined };
      },
      async set(payload, opts = {}) {
        const existing = colMap.get(id);
        const next = opts?.merge && existing ? { ...existing, ...structuredClone(payload) } : structuredClone(payload);
        colMap.set(id, next);
      },
      async delete() {
        colMap.delete(id);
      },
    };
  };

  const makeQuery = (colPath, filters = [], maxLimit = null) => ({
    where(field, op, value) {
      return makeQuery(colPath, [...filters, { field, op, value }], maxLimit);
    },
    limit(n) {
      return makeQuery(colPath, filters, n);
    },
    async get() {
      const colMap = ensureCol(colPath);
      const matched = [];
      for (const [id, raw] of colMap.entries()) {
        const ok = filters.every(({ field, op, value }) => {
          const actual = getPath(raw, field);
          if (op === '==') return actual === value;
          return false;
        });
        if (ok) {
          const ref = makeDocRef(colPath, id);
          matched.push({ exists: true, id, ref, data: () => structuredClone(raw) });
        }
      }
      const docs = maxLimit !== null ? matched.slice(0, maxLimit) : matched;
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  });

  const makeCollection = (colPath) => ({
    doc(id = randomUUID()) {
      return makeDocRef(colPath, id);
    },
    where(field, op, value) {
      return makeQuery(colPath, [{ field, op, value }]);
    },
    limit(n) {
      return makeQuery(colPath, [], n);
    },
    async get() {
      return makeQuery(colPath).get();
    },
  });

  return {
    collection(name) {
      return makeCollection(name);
    },
    async runTransaction(fn) {
      const tx = {
        get: (docRef) => docRef.get(),
        set: (docRef, payload, opts) => docRef.set(payload, opts),
        delete: (docRef) => docRef.delete(),
      };
      return fn(tx);
    },
    seed(colName, id, data) {
      ensureCol(colName).set(id, structuredClone(data));
    },
    raw(colName) {
      return ensureCol(colName);
    },
  };
}

async function withServer(app, run) {
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const config = { nodeEnv: 'test', clientOrigin: 'http://localhost:5173' };

async function createAdminAndCookie(base, db, { email = 'admin@example.test', password = 'a very strong admin passphrase', origin = config.clientOrigin } = {}) {
  const authRepo = createAdminAuthRepository({ getDb: () => db });
  const admin = await authRepo.createAdmin({ name: 'Test Admin', email, passwordHash: await hashPassword(password) });
  const csrfRes = await fetch(`${base}/api/v1/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  const loginRes = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, cookie: `aasha_csrf=${csrfToken}`, 'x-csrf-token': csrfToken },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get('set-cookie') || '';
  const sessionToken = setCookie.match(/aasha_admin=([^;]+)/)?.[1];
  assert.ok(sessionToken);
  return { admin, sessionToken, csrfToken, headers: { cookie: `aasha_admin=${sessionToken}; aasha_csrf=${csrfToken}`, 'x-csrf-token': csrfToken } };
}

test('health accurately reports unconfigured vs configured Firestore state', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'not_configured' }), async (base) => {
    const response = await fetch(`${base}/api/v1/health`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.database, 'firestore');
    assert.equal(body.firebase, 'not_configured');
    const caps = await fetch(`${base}/api/v1/capabilities`);
    assert.equal(caps.status, 200);
    assert.equal((await caps.json()).firebaseAdminConfigured, false);
  });

  const db = createMemoryFirestore();
  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const response = await fetch(`${base}/api/v1/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.database, 'firestore');
    const caps = await fetch(`${base}/api/v1/capabilities`);
    assert.equal(caps.status, 200);
    assert.equal((await caps.json()).firebaseAdminConfigured, true);
  });
});

test('public endpoints are unavailable when Firestore is not configured', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'not_configured' }), async (base) => {
    for (const p of ['papers', 'search?q=history', 'syllabus', 'mcqs', 'practice-sets', 'current-affairs', 'resources']) {
      const response = await fetch(`${base}/api/v1/public/${p}`);
      assert.equal(response.status, 503, p);
    }
  });
});

test('published public queries filter out drafts and hide unverified answer keys', async () => {
  const db = createMemoryFirestore();
  db.seed('papers', 'p-pub', {
    exam: 'MPSC', stage: 'Prelims', year: 2026, paper: 'Paper I', language: 'English',
    paperUrl: 'https://mpsc.gov.in/paper1.pdf', status: 'published', publishedAt: new Date(),
    answerKey: { workflowStatus: 'draft', url: 'https://private.example/key' },
    sourceCheck: { verified: true, sourceUrl: 'https://mpsc.gov.in/', checkedAt: new Date(), checkedBy: 'adm' },
  });
  db.seed('papers', 'p-draft', {
    exam: 'MPSC', stage: 'Prelims', year: 2026, paper: 'Draft Paper', language: 'English',
    paperUrl: 'https://mpsc.gov.in/draft.pdf', status: 'draft',
  });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const response = await fetch(`${base}/api/v1/public/papers?exam=MPSC`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 1);
    assert.equal(body.items[0]._id, 'p-pub');
    assert.equal(body.items[0].answerKey, null);
    assert.equal('sourceCheck' in body.items[0], false);
  });
});

test('public content strips unsafe external URL schemes and credentials', async () => {
  const db = createMemoryFirestore();
  db.seed('papers', 'p-unsafe', {
    exam: 'UPSC', stage: 'Prelims', year: 2026, paper: 'Paper I', language: 'English',
    paperUrl: 'javascript:alert(1)', status: 'published', publishedAt: new Date(),
    answerKey: {
      workflowStatus: 'published', status: 'FINAL', url: 'https://user:secret@unsafe.example/key',
      sourceUrl: 'javascript:alert(2)', sourceCheck: { verified: true, sourceUrl: 'https://user:secret@official.example/' },
    },
  });
  db.seed('resources', 'r-unsafe', {
    title: 'Reference', description: 'Ref', exam: 'UPSC', language: 'English',
    sourceUrl: 'data:text/html,unsafe', status: 'published', publishedAt: new Date(),
  });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const paper = await (await fetch(`${base}/api/v1/public/papers`)).json();
    assert.equal(paper.items[0].paperUrl, '');
    assert.equal(paper.items[0].answerKey.url, '');
    assert.equal(paper.items[0].answerKey.sourceUrl, '');
    const resource = await (await fetch(`${base}/api/v1/public/resources`)).json();
    assert.equal(resource.items[0].sourceUrl, '');
  });
});

test('admin endpoints reject missing sessions and invalid input', async () => {
  const db = createMemoryFirestore();
  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    assert.equal((await fetch(`${base}/api/v1/admin/papers`)).status, 401);
    assert.equal((await fetch(`${base}/api/v1/admin/papers`, { headers: { cookie: 'aasha_admin=opaque; aasha_csrf=csrf' } })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: config.clientOrigin }, body: '{' })).status, 400);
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
  const db = createMemoryFirestore();
  db.seed('admins', 'adm-disabled', { name: 'Disabled', email: 'disabled@example.test', active: false });
  db.seed('adminSessions', 'sess-1', { adminId: 'adm-disabled', tokenHash: 'hash-1', csrfHash: 'csrf-hash', revokedAt: null, expiresAt: new Date(Date.now() + 60_000) });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const expired = await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: 'aasha_admin=unknown' } });
    assert.equal(expired.status, 401);
    const disabled = await fetch(`${base}/api/v1/admin/dashboard`, { headers: { cookie: 'aasha_admin=valid-looking; aasha_csrf=csrf', 'x-csrf-token': 'csrf' } });
    assert.equal(disabled.status, 401);
  });
});

test('admin login rate-limits brute-force attempts and rejects non-admin credentials', async () => {
  const db = createMemoryFirestore();
  const authRepo = createAdminAuthRepository({ getDb: () => db });
  await authRepo.createAdmin({ name: 'Admin', email: 'admin@example.test', passwordHash: await hashPassword('valid administrator password') });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    let last;
    for (let i = 0; i < 7; i += 1) {
      last = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: config.clientOrigin, cookie: 'aasha_csrf=csrf', 'x-csrf-token': 'csrf' },
        body: JSON.stringify({ email: i === 0 ? 'student@example.test' : 'admin@example.test', password: `wrong-${i}` }),
      });
      if (i < 6) assert.equal(last.status, 401);
    }
    assert.equal(last.status, 429);
    assert.equal(db.raw('adminSessions').size, 0);
    assert.equal(db.raw('auditLogs').size, 6);
  });
});

test('production login sets secure cookies, verifies session, and logout revokes session in Firestore', async () => {
  const db = createMemoryFirestore();
  const prodConfig = { ...config, nodeEnv: 'production', clientOrigin: 'https://study.example.test' };
  const password = 'this is a secure test passphrase';
  const authRepo = createAdminAuthRepository({ getDb: () => db });
  await authRepo.createAdmin({ name: 'Prod Admin', email: 'prod@example.test', passwordHash: await hashPassword(password) });

  await withServer(createApp({ env: prodConfig, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const login = await fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://study.example.test', cookie: 'aasha_csrf=csrf-value', 'x-csrf-token': 'csrf-value' },
      body: JSON.stringify({ email: 'prod@example.test', password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie') || '';
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /SameSite=Strict/i);
    const sessionToken = cookie.match(/aasha_admin=([^;]+)/)?.[1];
    assert.ok(sessionToken);

    const session = await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: `aasha_admin=${sessionToken}` } });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).admin.email, 'prod@example.test');

    const logout = await fetch(`${base}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://study.example.test', cookie: `aasha_admin=${sessionToken}; aasha_csrf=csrf-value`, 'x-csrf-token': 'csrf-value' },
      body: '{}',
    });
    assert.equal(logout.status, 204);
    assert.equal((await fetch(`${base}/api/v1/auth/session`, { headers: { cookie: `aasha_admin=${sessionToken}` } })).status, 401);
  });
});

test('CORS does not allow an unconfigured origin', async () => {
  await withServer(createApp({ env: config, getDatabaseState: () => 'not_configured' }), async (base) => {
    const response = await fetch(`${base}/api/v1/health`, { headers: { origin: 'https://untrusted.example' } });
    assert.notEqual(response.headers.get('access-control-allow-origin'), 'https://untrusted.example');
  });
});

test('admin CRUD creates draft in Firestore, enforces source verification, and supports publish/unpublish/dashboard', async () => {
  const db = createMemoryFirestore();
  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const { headers } = await createAdminAndCookie(base, db);
    const jsonHeaders = { ...headers, 'content-type': 'application/json' };

    const created = await fetch(`${base}/api/v1/admin/papers`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ exam: 'MPSC', stage: 'Prelims', year: 2026, paper: 'Paper I', language: 'English', paperUrl: 'https://mpsc.gov.in/paper', sourceUrl: 'https://mpsc.gov.in/source' }),
    });
    assert.equal(created.status, 201);
    const { item } = await created.json();
    assert.equal(item.status, 'draft');

    // Cannot publish directly from draft
    assert.equal((await fetch(`${base}/api/v1/admin/papers/${item._id}/publish`, { method: 'POST', headers: jsonHeaders, body: '{}' })).status, 409);

    // Move draft -> preview -> source_checked -> publish
    assert.equal((await fetch(`${base}/api/v1/admin/papers/${item._id}/preview`, { method: 'POST', headers: jsonHeaders, body: '{}' })).status, 200);
    assert.equal((await fetch(`${base}/api/v1/admin/papers/${item._id}/check-source`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ sourceUrl: 'https://mpsc.gov.in/source', verified: true }) })).status, 200);
    const pub = await fetch(`${base}/api/v1/admin/papers/${item._id}/publish`, { method: 'POST', headers: jsonHeaders, body: '{}' });
    assert.equal(pub.status, 200);
    assert.equal((await pub.json()).item.status, 'published');

    // Public list now returns it
    const pubList = await (await fetch(`${base}/api/v1/public/papers`)).json();
    assert.equal(pubList.total, 1);

    // Unpublish moves back to draft
    const unpub = await fetch(`${base}/api/v1/admin/papers/${item._id}/unpublish`, { method: 'POST', headers: jsonHeaders, body: '{}' });
    assert.equal(unpub.status, 200);
    assert.equal((await unpub.json()).item.status, 'draft');

    // Dashboard & audit logs reflect real Firestore records
    const dash = await (await fetch(`${base}/api/v1/admin/dashboard`, { headers })).json();
    assert.equal(dash.stats.papers, 1);
    assert.equal(dash.stats.drafts, 1);
    const audits = await (await fetch(`${base}/api/v1/admin/audit-logs`, { headers })).json();
    assert.ok(audits.total >= 5);
  });
});

test('PDF upload/preview/download/delete uses Firestore documents collection and private disk storage', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  const db = createMemoryFirestore();
  try {
    await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected', storageDir }), async (base) => {
      const { headers } = await createAdminAndCookie(base, db);

      // Unauthenticated upload rejected
      const unauthForm = new FormData();
      unauthForm.append('file', new Blob(['%PDF-1.4\nhello'], { type: 'application/pdf' }), 'paper.pdf');
      assert.equal((await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', body: unauthForm })).status, 401);

      // Invalid PDF signature rejected
      const badForm = new FormData();
      badForm.append('file', new Blob(['not a pdf'], { type: 'application/pdf' }), 'fake.pdf');
      const badRes = await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', headers, body: badForm });
      assert.equal(badRes.status, 415);
      assert.equal((await badRes.json()).error.code, 'INVALID_PDF');

      // Valid PDF upload persists in Firestore + disk
      const form = new FormData();
      form.append('file', new Blob(['%PDF-1.4\nvalid pdf bytes'], { type: 'application/pdf' }), 'paper.pdf');
      const res = await fetch(`${base}/api/v1/admin/documents`, { method: 'POST', headers, body: form });
      assert.equal(res.status, 201);
      const { document: docMeta } = await res.json();
      assert.equal('storageKey' in docMeta, false);

      // List documents returns it without storageKey
      const docList = await (await fetch(`${base}/api/v1/admin/documents`, { headers })).json();
      assert.equal(docList.total, 1);
      assert.equal('storageKey' in docList.items[0], false);

      // Preview works for admin, hidden for public while draft
      assert.equal((await fetch(`${base}/api/v1/admin/documents/${docMeta.id}/preview`, { headers })).status, 200);
      assert.equal((await fetch(`${base}/api/v1/public/documents/${docMeta.id}`)).status, 404);

      // Publish document metadata -> public download succeeds
      const cRepo = createContentRepository({ getDb: () => db });
      await cRepo.updateDocumentsStatus([docMeta.id], 'published');
      const dl = await fetch(`${base}/api/v1/public/documents/${docMeta.id}?download=1`);
      assert.equal(dl.status, 200);
      assert.match(dl.headers.get('content-disposition'), /^attachment;/);
      assert.match(await dl.text(), /^%PDF-/);

      // Delete removes disk file and Firestore metadata
      const del = await fetch(`${base}/api/v1/admin/documents/${docMeta.id}`, { method: 'DELETE', headers });
      assert.equal(del.status, 200);
      assert.deepEqual(await readdir(storageDir), []);
      if (process.platform !== 'win32') {
        assert.equal((await stat(storageDir)).mode & 0o777, 0o700);
      }
    });
  } finally {
    await rm(storageDir, { recursive: true, force: true });
  }
});

test('path traversal storageKey is blocked on public document download', async () => {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'aasha-docs-'));
  const db = createMemoryFirestore();
  await writeFile(path.join(storageDir, 'private.txt'), 'secret');
  db.seed('documents', 'doc-evil', {
    storageKey: '../../private.txt', originalName: 'evil.pdf', mimeType: 'application/pdf', size: 10, status: 'published',
  });
  try {
    await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected', storageDir }), async (base) => {
      assert.equal((await fetch(`${base}/api/v1/public/documents/doc-evil`)).status, 404);
    });
  } finally {
    await rm(storageDir, { recursive: true, force: true });
  }
});

test('exam lifecycle: start hides answers, autosave restores state, submit scores accurately and prevents duplicates', async () => {
  const db = createMemoryFirestore();
  const participantId = 'e8baf0de-7489-4707-999b-65ba715d5b1e';
  db.seed('mcqs', 'q-1', {
    question: 'Which answer is correct?', options: ['A', 'B', 'C', 'D'], correctAnswer: 1,
    explanation: 'B is supported by the stated rule.', reference: 'https://official.example/source',
    subject: 'Polity', topic: 'Rights', exam: 'UPSC', language: 'English', status: 'published', publishedAt: new Date(),
  });
  db.seed('mcqs', 'q-unpub', {
    question: 'Unpublished', options: ['A', 'B', 'C', 'D'], correctAnswer: 0,
    explanation: 'Draft', subject: 'Polity', exam: 'UPSC', language: 'English', status: 'draft',
  });
  db.seed('practiceSets', 'set-1', {
    title: 'Timed practice', exam: 'UPSC', stage: 'Prelims', subject: 'Polity', topic: 'Rights',
    language: 'English', questionCount: 1, durationMinutes: 30, marksPerQuestion: 2, negativeMarking: 0.5,
    randomizeQuestions: false, randomizeOptions: false, questions: ['q-1', 'q-unpub'], status: 'published', publishedAt: new Date(),
  });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    // Public practice-sets list hides correctAnswer/explanation
    const setsRes = await (await fetch(`${base}/api/v1/public/practice-sets`)).json();
    assert.equal(setsRes.items[0].questions.length, 1);
    assert.equal('correctAnswer' in setsRes.items[0].questions[0], false);
    assert.equal('explanation' in setsRes.items[0].questions[0], false);

    // Public MCQs list hides answer until checked server-side
    const mcqsRes = await (await fetch(`${base}/api/v1/public/mcqs`)).json();
    assert.equal(mcqsRes.items.length, 1);
    assert.equal('correctAnswer' in mcqsRes.items[0], false);
    const checkRes = await (await fetch(`${base}/api/v1/public/mcqs/q-1/check`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ selectedIndex: 1 }),
    })).json();
    assert.equal(checkRes.correct, true);
    assert.equal(checkRes.correctAnswer, 1);

    // Start exam
    const started = await fetch(`${base}/api/v1/public/exams/start`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ practiceSetId: 'set-1', participantId }),
    });
    assert.equal(started.status, 201);
    const { exam } = await started.json();
    assert.equal(exam.questions.length, 1);
    assert.equal('correctIndex' in exam.questions[0], false);

    // Autosave + resume
    const saved = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/answers`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 2 }], markedForReview: ['q-1'] }),
    });
    assert.equal(saved.status, 200);
    const resumed = await (await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}`)).json();
    assert.deepEqual(resumed.exam.answers, [{ questionId: 'q-1', selectedIndex: 2 }]);
    assert.deepEqual(resumed.exam.markedForReview, ['q-1']);

    // Invalid option rejected
    const invalid = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 8 }], markedForReview: [] }),
    });
    assert.equal(invalid.status, 400);

    // Valid wrong submission -> negative marking applied
    const submit = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: [{ questionId: 'q-1', selectedIndex: 0 }], markedForReview: [] }),
    });
    assert.equal(submit.status, 200);
    const subBody = await submit.json();
    assert.equal(subBody.result.marks, -0.5);

    // Duplicate submission rejected
    const dup = await fetch(`${base}/api/v1/public/exams/${exam.attemptToken}/submit`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: [], markedForReview: [] }),
    });
    assert.equal(dup.status, 409);

    // History and Progress isolated to owner
    const hist = await (await fetch(`${base}/api/v1/public/exams/history?participantId=${participantId}`)).json();
    assert.equal(hist.items.length, 1);
    const otherHist = await fetch(`${base}/api/v1/public/exams/history/${hist.items[0].id}?participantId=c8baf0de-7489-4707-999b-65ba715d5b1e`);
    assert.equal(otherHist.status, 404);
    const prog = await (await fetch(`${base}/api/v1/public/exams/progress?participantId=${participantId}`)).json();
    assert.equal(prog.summary.totalExams, 1);
  });
});

test('exam result calculation and progress aggregation handle negative marking and minimum data', () => {
  const questionSnapshot = [
    { question: 'q1', prompt: 'One', options: ['a', 'b', 'c', 'd'], correctIndex: 1, optionOrder: [1, 0, 2, 3], explanation: 'why', subject: 'Polity' },
    { question: 'q2', prompt: 'Two', options: ['a', 'b', 'c', 'd'], correctIndex: 0, optionOrder: [0, 1, 2, 3], explanation: 'why', subject: 'History' },
    { question: 'q3', prompt: 'Three', options: ['a', 'b', 'c', 'd'], correctIndex: 2, optionOrder: [0, 1, 2, 3], explanation: 'why', subject: 'Polity' },
  ];
  const result = calculateExamResult({
    questionSnapshot, answers: [{ question: 'q1', selectedIndex: 0 }, { question: 'q2', selectedIndex: 2 }],
    marksPerQuestion: 2, negativeMarking: 0.5, startedAt: new Date(0), expiresAt: new Date(120_000), now: new Date(60_000),
  });
  assert.equal(result.marks, 1.5);
  assert.equal(result.unanswered, 1);
  assert.equal(result.timeTakenSeconds, 60);

  const attempt = (id, marks, accuracy, subjects, review, seconds = 60) => ({
    _id: id, setTitle: id, exam: 'MPSC', stage: 'Prelims', submittedAt: new Date(`2026-01-0${id === 'a' ? 1 : 2}T00:00:00Z`),
    result: { marks, maxMarks: 10, accuracy, attempted: 4, correct: 3, incorrect: 1, unanswered: 1, timeTakenSeconds: seconds, subjectAnalysis: subjects, review },
  });
  const progress = buildProgressData([
    attempt('a', 5, 75, [{ subject: 'Polity', total: 3, attempted: 2, correct: 1, incorrect: 1, unanswered: 1, marks: 1 }], [{ subject: 'Polity', topic: 'Rights', attempted: true, correct: false }, { subject: 'Polity', topic: 'Rights', attempted: true, correct: true }]),
    attempt('b', 8, 50, [{ subject: 'Polity', total: 3, attempted: 2, correct: 1, incorrect: 1, unanswered: 1, marks: 1 }], [{ subject: 'Polity', topic: 'Rights', attempted: true, correct: false }], 120),
  ]);
  assert.equal(progress.summary.totalExams, 2);
  assert.equal(progress.subjects[0].performanceStatus, 'average');
  assert.equal(progress.topics[0].performanceStatus, 'needs_improvement');
});

test('search supports Marathi queries, subject/exam filters, relevance sorting, and pagination on Firestore', async () => {
  assert.equal(normalizeSearchQuery('  CIVIL—Services   '), 'civil—services');
  assert.deepEqual(searchTokens('  CIVIL—Services / संविधान  '), ['civil', 'services', 'संविधान']);

  const db = createMemoryFirestore();
  for (let i = 0; i < 25; i += 1) {
    db.seed('currentAffairs', `ca-${i}`, {
      title: i === 0 ? 'भारतीय' : `भारतीय संविधान संदर्भ ${i}`,
      text: 'मूळ संदर्भ माहिती',
      subjectTags: ['Polity'],
      exams: ['UPSC'],
      language: 'Marathi',
      sourceUrl: 'https://official.example/ca',
      status: 'published',
      publishedAt: new Date(2026, 0, i + 1),
    });
  }
  db.seed('currentAffairs', 'ca-draft', {
    title: 'भारतीय संविधान गुप्त मसुदा',
    text: 'Draft',
    subjectTags: ['Polity'],
    exams: ['UPSC'],
    language: 'Marathi',
    status: 'draft',
  });

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected' }), async (base) => {
    const p1 = await (await fetch(`${base}/api/v1/public/search?q=${encodeURIComponent('भारतीय')}&type=current-affairs&subject=Polity&exam=UPSC&limit=20&page=1`)).json();
    assert.equal(p1.items.length, 20);
    assert.equal(p1.total, 25);
    assert.equal(p1.hasMore, true);
    assert.equal(p1.items[0].item.title, 'भारतीय');
    assert.equal(p1.items.some((e) => e.item.title.includes('गुप्त मसुदा')), false);

    const p2 = await (await fetch(`${base}/api/v1/public/search?q=${encodeURIComponent('भारतीय संविधान')}&type=current-affairs&limit=20&page=2`)).json();
    assert.equal(p2.total, 24);
    assert.equal(p2.items.length, 4);
    assert.equal(p2.hasMore, false);

    assert.equal((await fetch(`${base}/api/v1/public/search?q=${'x'.repeat(101)}`)).status, 400);
  });
});

test('student profile, Firestore saved items, dashboard, and admin student management enforce role separation', async () => {
  const db = createMemoryFirestore();
  let claimsSet = null;
  const fakeServices = {
    auth: {
      async verifyIdToken(token) {
        if (token === 'student-token') return { uid: 'stu-1', email: 'student@example.test', name: 'Aasha Student', role: 'student', email_verified: true };
        if (token === 'admin-token') return { uid: 'adm-1', email: 'admin@example.test', role: 'admin' };
        throw new Error('bad token');
      },
      async setCustomUserClaims(uid, claims) {
        claimsSet = { uid, claims };
      },
    },
    db,
  };

  await withServer(createApp({ env: config, getDb: () => db, getDatabaseState: () => 'connected', getFirebaseServices: () => fakeServices }), async (base) => {
    assert.equal((await fetch(`${base}/api/v1/student/profile`)).status, 401);
    assert.equal((await fetch(`${base}/api/v1/student/profile`, { headers: { authorization: 'Bearer admin-token' } })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/admin/dashboard`, { headers: { authorization: 'Bearer student-token' } })).status, 401);

    const escalation = await fetch(`${base}/api/v1/student/profile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer student-token' },
      body: JSON.stringify({ fullName: 'Aasha Student', mobileNumber: '9876543210', role: 'admin' }),
    });
    assert.equal(escalation.status, 400);

    const created = await fetch(`${base}/api/v1/student/profile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer student-token' },
      body: JSON.stringify({ fullName: 'Aasha Student', mobileNumber: '9876543210', preparingFor: 'MPSC', preferredLanguage: 'Marathi' }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(claimsSet, { uid: 'stu-1', claims: { role: 'student' } });

    // Save item in Firestore
    const saveRes = await fetch(`${base}/api/v1/student/saved-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer student-token' },
      body: JSON.stringify({ id: 'page:/previous-papers', type: 'page', path: '/previous-papers', title: 'Previous Papers' }),
    });
    assert.equal(saveRes.status, 201);
    assert.equal((await saveRes.json()).items.length, 1);

    // Student dashboard reflects Firestore profile + saved count
    const dashRes = await fetch(`${base}/api/v1/student/dashboard`, { headers: { authorization: 'Bearer student-token' } });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.stats.savedCount, 1);
    assert.equal(dashBody.profile.status, 'active');

    // Admin can list and suspend student; suspended student cannot update profile
    const { headers: adminHeaders } = await createAdminAndCookie(base, db);
    const stuList = await (await fetch(`${base}/api/v1/admin/students`, { headers: adminHeaders })).json();
    assert.equal(stuList.total, 1);
    const suspend = await fetch(`${base}/api/v1/admin/students/stu-1`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    });
    assert.equal(suspend.status, 200);
    assert.equal((await suspend.json()).item.status, 'suspended');

    const suspendedEdit = await fetch(`${base}/api/v1/student/profile`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: 'Bearer student-token' },
      body: JSON.stringify({ preparingFor: 'UPSC' }),
    });
    assert.equal(suspendedEdit.status, 403);
  });
});
