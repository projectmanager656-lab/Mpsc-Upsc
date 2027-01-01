import { randomUUID } from 'node:crypto';
import { COLLECTION_NAMES, docToObject, isValidFirestoreId, resolveDb, stripUndefined } from './client.js';

export function createExamRepository({ getDb = () => resolveDb() } = {}) {
  const requireDb = () => {
    const db = getDb();
    if (!db) {
      const error = new Error('Firestore is not configured.');
      error.code = 'FIREBASE_NOT_CONFIGURED';
      throw error;
    }
    return db;
  };

  const findAttemptByTokenHash = async (db, tokenHash) => {
    const snap = await db
      .collection(COLLECTION_NAMES.examAttempts)
      .where('tokenHash', '==', tokenHash)
      .limit(1)
      .get();
    if (snap.empty) return { docRef: null, attempt: null };
    return { docRef: snap.docs[0].ref, attempt: docToObject(snap.docs[0]) };
  };

  const fetchOwnerAttempts = async (db, { uid = '', participantHash = '' }) => {
    const col = db.collection(COLLECTION_NAMES.examAttempts);
    const seen = new Map();

    if (uid) {
      const snap = await col.where('uid', '==', String(uid)).get();
      for (const d of snap.docs) {
        const obj = docToObject(d);
        if (obj) seen.set(obj._id, obj);
      }
    }
    if (participantHash) {
      const snap = await col.where('participantHash', '==', String(participantHash)).get();
      for (const d of snap.docs) {
        const obj = docToObject(d);
        if (obj && (!obj.uid || obj.uid === uid)) {
          seen.set(obj._id, obj);
        }
      }
    }

    return [...seen.values()];
  };

  return {
    async createAttempt(payload) {
      const db = requireDb();
      const id = randomUUID();
      const now = new Date();
      const record = { ...payload, createdAt: now, updatedAt: now };
      await db.collection(COLLECTION_NAMES.examAttempts).doc(id).set(stripUndefined(record));
      return { ...record, _id: id, id };
    },

    async getByTokenHash(tokenHash) {
      const db = requireDb();
      const { attempt } = await findAttemptByTokenHash(db, tokenHash);
      return attempt;
    },

    async saveProgress(tokenHash, normalized) {
      const db = requireDb();
      const { docRef, attempt } = await findAttemptByTokenHash(db, tokenHash);
      if (!attempt || !docRef) return { status: 'not_found' };

      const executeUpdate = async (readCurrent, writeUpdate) => {
        const current = await readCurrent();
        if (!current) return { status: 'not_found' };
        if (current.status !== 'in_progress' || new Date(current.expiresAt) <= new Date()) {
          return { status: 'expired' };
        }
        await writeUpdate({ ...normalized, updatedAt: new Date() });
        return { status: 'saved' };
      };

      if (typeof db.runTransaction === 'function') {
        return db.runTransaction(async (tx) =>
          executeUpdate(
            async () => docToObject(await tx.get(docRef)),
            async (patch) => tx.set(docRef, stripUndefined(patch), { merge: true }),
          ),
        );
      }

      return executeUpdate(
        async () => docToObject(await docRef.get()),
        async (patch) => docRef.set(stripUndefined(patch), { merge: true }),
      );
    },

    async submitAttempt(tokenHash, computeOutcome) {
      const db = requireDb();
      const { docRef, attempt } = await findAttemptByTokenHash(db, tokenHash);
      if (!attempt || !docRef) return { status: 'not_found' };

      const executeSubmit = async (readCurrent, writeUpdate) => {
        const current = await readCurrent();
        if (!current) return { status: 'not_found' };
        if (current.status !== 'in_progress') {
          return { status: 'already_submitted', attempt: current };
        }
        const computed = computeOutcome(current);
        if (computed.error) return computed;
        await writeUpdate(computed.update);
        return { status: 'ok', resultStatus: computed.update.status, result: computed.update.result };
      };

      if (typeof db.runTransaction === 'function') {
        return db.runTransaction(async (tx) =>
          executeSubmit(
            async () => docToObject(await tx.get(docRef)),
            async (patch) => tx.set(docRef, stripUndefined({ ...patch, updatedAt: new Date() }), { merge: true }),
          ),
        );
      }

      return executeSubmit(
        async () => docToObject(await docRef.get()),
        async (patch) => docRef.set(stripUndefined({ ...patch, updatedAt: new Date() }), { merge: true }),
      );
    },

    async listHistory({ uid = '', participantHash = '', limit = 50 } = {}) {
      const db = requireDb();
      const attempts = await fetchOwnerAttempts(db, { uid, participantHash });
      return attempts
        .filter((a) => ['submitted', 'expired'].includes(a.status))
        .sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0))
        .slice(0, limit);
    },

    async listSubmittedForProgress({ uid = '', participantHash = '' } = {}) {
      const db = requireDb();
      const attempts = await fetchOwnerAttempts(db, { uid, participantHash });
      return attempts
        .filter((a) => a.status === 'submitted')
        .sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
    },

    async getHistoryDetail({ attemptId, uid = '', participantHash = '' } = {}) {
      if (!isValidFirestoreId(String(attemptId || ''))) return null;
      const db = requireDb();
      const snap = await db.collection(COLLECTION_NAMES.examAttempts).doc(String(attemptId)).get();
      const attempt = docToObject(snap);
      if (!attempt || !['submitted', 'expired'].includes(attempt.status)) return null;
      const ownsByUid = Boolean(uid && attempt.uid === uid);
      const ownsByParticipant = Boolean(participantHash && attempt.participantHash === participantHash && (!attempt.uid || attempt.uid === uid));
      if (!ownsByUid && !ownsByParticipant) return null;
      return attempt;
    },
  };
}
