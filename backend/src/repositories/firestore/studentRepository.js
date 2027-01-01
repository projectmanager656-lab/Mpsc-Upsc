import { createHash } from 'node:crypto';
import { COLLECTION_NAMES, docToObject, isValidFirestoreId, resolveDb, sortByDateDesc, stripUndefined } from './client.js';

const savedDocId = (itemId) => createHash('sha256').update(String(itemId || '')).digest('hex');

export function createStudentRepository({ getDb = () => resolveDb() } = {}) {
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
    async getProfile(uid) {
      const db = requireDb();
      const snap = await db.collection(COLLECTION_NAMES.students).doc(uid).get();
      return docToObject(snap);
    },

    async upsertProfile(uid, email, fields, emailVerified = false) {
      const db = requireDb();
      const docRef = db.collection(COLLECTION_NAMES.students).doc(uid);
      const existingSnap = await docRef.get();
      const existingData = docToObject(existingSnap);
      const now = new Date().toISOString();

      const nextRecord = {
        ...(existingData || {}),
        ...fields,
        uid,
        email,
        role: 'student',
        status: existingData?.status || 'active',
        emailVerified: Boolean(emailVerified || existingData?.emailVerified),
        createdAt: existingData?.createdAt || now,
        updatedAt: now,
      };

      await docRef.set(stripUndefined(nextRecord), { merge: true });
      return { existed: Boolean(existingData), profile: { ...nextRecord, _id: uid, id: uid } };
    },

    async listStudents({ page = 1, limit = 50, q = '', status = '' } = {}) {
      const db = requireDb();
      const snapshot = await db.collection(COLLECTION_NAMES.students).get();
      let items = snapshot.docs.map(docToObject).filter(Boolean);
      if (status) items = items.filter((item) => (item.status || 'active') === status);
      if (q) {
        const needle = String(q).trim().toLowerCase();
        items = items.filter((item) =>
          [item.fullName, item.email, item.mobileNumber, item.preparingFor]
            .filter(Boolean)
            .some((val) => String(val).toLowerCase().includes(needle)),
        );
      }
      items = sortByDateDesc(items, 'updatedAt', 'createdAt');
      const total = items.length;
      const start = (page - 1) * limit;
      return { items: items.slice(start, start + limit), page, limit, total };
    },

    async updateStudentStatus(uid, status) {
      if (!isValidFirestoreId(String(uid || ''))) return null;
      const db = requireDb();
      const docRef = db.collection(COLLECTION_NAMES.students).doc(String(uid));
      const snap = await docRef.get();
      if (!snap.exists) return null;
      const now = new Date().toISOString();
      await docRef.set({ status, updatedAt: now }, { merge: true });
      const updated = await docRef.get();
      return docToObject(updated);
    },

    async listSavedItems(uid) {
      const db = requireDb();
      const col = db.collection(COLLECTION_NAMES.students).doc(uid).collection('savedItems');
      const snapshot = await col.get();
      const items = snapshot.docs.map(docToObject).filter(Boolean);
      return items.sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));
    },

    async upsertSavedItem(uid, item) {
      const db = requireDb();
      const rawId = String(item.id || '').slice(0, 180);
      const safeDocId = savedDocId(rawId);
      const record = {
        id: rawId,
        type: String(item.type || 'page').slice(0, 40),
        path: String(item.path || '/').slice(0, 240),
        title: String(item.title || '').slice(0, 300),
        description: String(item.description || '').slice(0, 600),
        recordId: item.recordId ? String(item.recordId).slice(0, 128) : undefined,
        questionId: item.questionId ? String(item.questionId).slice(0, 128) : undefined,
        setId: item.setId ? String(item.setId).slice(0, 128) : undefined,
        savedAt: Number(item.savedAt) || Date.now(),
        updatedAt: new Date().toISOString(),
      };
      await db
        .collection(COLLECTION_NAMES.students)
        .doc(uid)
        .collection('savedItems')
        .doc(safeDocId)
        .set(stripUndefined(record), { merge: true });
      return record;
    },

    async removeSavedItem(uid, itemId) {
      const db = requireDb();
      const col = db.collection(COLLECTION_NAMES.students).doc(uid).collection('savedItems');
      const safeDocId = savedDocId(itemId);
      await col.doc(safeDocId).delete();
      return { removed: true };
    },

    async clearSavedItems(uid) {
      const db = requireDb();
      const col = db.collection(COLLECTION_NAMES.students).doc(uid).collection('savedItems');
      const snapshot = await col.get();
      await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
      return { cleared: snapshot.size };
    },
  };
}
