import { randomUUID } from 'node:crypto';
import { COLLECTION_NAMES, docToObject, isValidFirestoreId, resolveDb, sortByDateDesc, stripUndefined } from './client.js';

export function createAdminAuthRepository({ getDb = () => resolveDb() } = {}) {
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
    async findAdminByEmail(email) {
      const db = requireDb();
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized) return null;
      const snapshot = await db
        .collection(COLLECTION_NAMES.admins)
        .where('email', '==', normalized)
        .limit(1)
        .get();
      if (snapshot.empty) return null;
      const admin = docToObject(snapshot.docs[0]);
      return admin?.active ? admin : null;
    },

    async findAdminById(id) {
      if (!isValidFirestoreId(String(id || ''))) return null;
      const db = requireDb();
      const snap = await db.collection(COLLECTION_NAMES.admins).doc(String(id)).get();
      const admin = docToObject(snap);
      return admin?.active ? admin : null;
    },

    async createAdmin({ name, email, passwordHash, active = true }) {
      const db = requireDb();
      const normalized = String(email || '').trim().toLowerCase();
      const existing = await db.collection(COLLECTION_NAMES.admins).where('email', '==', normalized).limit(1).get();
      if (!existing.empty) {
        const error = new Error('An administrator with this email already exists.');
        error.code = 'DUPLICATE_EMAIL';
        throw error;
      }
      const now = new Date();
      const id = randomUUID();
      const record = {
        name: String(name || '').trim(),
        email: normalized,
        passwordHash,
        active: Boolean(active),
        role: 'admin',
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.collection(COLLECTION_NAMES.admins).doc(id).set(stripUndefined(record));
      return { ...record, _id: id, id };
    },

    async touchAdminLastLogin(id) {
      if (!isValidFirestoreId(String(id || ''))) return;
      const db = requireDb();
      const now = new Date();
      await db.collection(COLLECTION_NAMES.admins).doc(String(id)).set(
        { lastLoginAt: now, updatedAt: now },
        { merge: true },
      );
    },

    async createSession({ adminId, tokenHash, csrfHash, expiresAt }) {
      const db = requireDb();
      const id = randomUUID();
      const now = new Date();
      const record = {
        adminId: String(adminId),
        tokenHash,
        csrfHash,
        expiresAt,
        revokedAt: null,
        lastUsedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      await db.collection(COLLECTION_NAMES.adminSessions).doc(id).set(stripUndefined(record));
      return { ...record, _id: id, id };
    },

    async findActiveSession({ tokenHash, csrfHash }) {
      const db = requireDb();
      const snapshot = await db
        .collection(COLLECTION_NAMES.adminSessions)
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();
      if (snapshot.empty) return null;
      const session = docToObject(snapshot.docs[0]);
      if (!session) return null;
      if (session.revokedAt) return null;
      if (!session.expiresAt || new Date(session.expiresAt) <= new Date()) return null;
      if (csrfHash && session.csrfHash !== csrfHash) return null;
      return session;
    },

    async revokeSessionByTokenHash(tokenHash) {
      const db = requireDb();
      const snapshot = await db
        .collection(COLLECTION_NAMES.adminSessions)
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();
      if (snapshot.empty) return null;
      const docRef = snapshot.docs[0].ref;
      const session = docToObject(snapshot.docs[0]);
      if (session.revokedAt) return null;
      const now = new Date();
      await docRef.set({ revokedAt: now, updatedAt: now }, { merge: true });
      return session;
    },

    async recordAudit({ actor = null, action, targetType = '', targetId = '', outcome, requestId = '', details = '' }) {
      const db = requireDb();
      const id = randomUUID();
      const now = new Date();
      const record = {
        actor: actor ? String(actor) : null,
        action: String(action || '').slice(0, 80),
        targetType: String(targetType || '').slice(0, 80),
        targetId: String(targetId || '').slice(0, 80),
        outcome: outcome === 'failure' ? 'failure' : 'success',
        details: String(details || '').slice(0, 400),
        requestId: String(requestId || '').slice(0, 80),
        createdAt: now,
      };
      await db.collection(COLLECTION_NAMES.auditLogs).doc(id).set(stripUndefined(record));
      return { ...record, _id: id, id };
    },

    async listAuditLogs({ page = 1, limit = 50, action = '', outcome = '' } = {}) {
      const db = requireDb();
      const snapshot = await db.collection(COLLECTION_NAMES.auditLogs).get();
      let items = snapshot.docs.map(docToObject).filter(Boolean);
      if (action) items = items.filter((item) => item.action === action);
      if (outcome) items = items.filter((item) => item.outcome === outcome);
      items = sortByDateDesc(items, 'createdAt', 'createdAt');
      const total = items.length;
      const start = (page - 1) * limit;
      return { items: items.slice(start, start + limit), page, limit, total };
    },

    async countFailedLinkChecks() {
      const db = requireDb();
      const snapshot = await db
        .collection(COLLECTION_NAMES.auditLogs)
        .where('action', '==', 'link.check')
        .get();
      return snapshot.docs.map(docToObject).filter((entry) => entry?.outcome === 'failure').length;
    },
  };
}
