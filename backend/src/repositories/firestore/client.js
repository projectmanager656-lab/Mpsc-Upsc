import { getFirestoreDb } from '../../config/firebase.js';

export const COLLECTION_NAMES = Object.freeze({
  examinations: 'examinations',
  papers: 'papers',
  syllabus: 'syllabus',
  mcqs: 'mcqs',
  'practice-sets': 'practiceSets',
  'current-affairs': 'currentAffairs',
  resources: 'resources',
  categories: 'categories',
  settings: 'settings',
  documents: 'documents',
  students: 'students',
  admins: 'admins',
  adminSessions: 'adminSessions',
  examAttempts: 'examAttempts',
  auditLogs: 'auditLogs',
});

export function isValidFirestoreId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function resolveDb(explicitDb) {
  return explicitDb || getFirestoreDb();
}

export function toIsoOrNull(value) {
  if (!value) return null;
  if (typeof value?.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

export function serializeValue(value) {
  if (value === null || value === undefined) return value;
  if (typeof value?.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(serializeValue);
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) {
        out[key] = serializeValue(entry);
      }
    }
    return out;
  }
  return value;
}

export function docToObject(snapshot) {
  if (!snapshot || !snapshot.exists) return null;
  const raw = typeof snapshot.data === 'function' ? snapshot.data() : snapshot.data;
  const data = serializeValue(raw || {});
  const id = snapshot.id || data._id || data.id;
  return { ...data, _id: id, id };
}

export function stripUndefined(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (typeof value?.toDate === 'function') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)).filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) {
        result[key] = stripUndefined(entry);
      }
    }
    return result;
  }
  return value;
}

export async function getDocumentsByIds(db, collectionName, ids = []) {
  const uniqueIds = [...new Set((ids || []).map((id) => String(id || '')).filter(isValidFirestoreId))];
  if (!uniqueIds.length) return [];
  const col = db.collection(collectionName);
  const snapshots = await Promise.all(uniqueIds.map((id) => col.doc(id).get()));
  return snapshots.map(docToObject).filter(Boolean);
}

export function sortByDateDesc(items, primaryField = 'updatedAt', secondaryField = 'createdAt') {
  return [...items].sort((a, b) => {
    const aTime = new Date(a[primaryField] || a[secondaryField] || 0).getTime() || 0;
    const bTime = new Date(b[primaryField] || b[secondaryField] || 0).getTime() || 0;
    if (bTime !== aTime) return bTime - aTime;
    return String(b._id || b.id || '').localeCompare(String(a._id || a.id || ''));
  });
}
