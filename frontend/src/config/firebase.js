import { getApp, getApps, initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID }
    : {}),
};

export function isFirebaseClientConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
  );
}

export function getStudentFirebaseApp() {
  if (!isFirebaseClientConfigured()) return null;
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

function resolveAuth(firebaseApp) {
  if (!firebaseApp) return null;
  try {
    return initializeAuth(firebaseApp, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    // Hot reload or already-initialized Auth instance reuses existing singleton.
    return getAuth(firebaseApp);
  }
}

export function getStudentFirebaseAuth() {
  return resolveAuth(getStudentFirebaseApp());
}

export function getStudentFirestoreDb() {
  const firebaseApp = getStudentFirebaseApp();
  return firebaseApp ? getFirestore(firebaseApp) : null;
}

export function getStudentFirebaseStorage() {
  const firebaseApp = getStudentFirebaseApp();
  return firebaseApp ? getStorage(firebaseApp) : null;
}

export const app = getStudentFirebaseApp();
export const auth = resolveAuth(app);
export const db = app ? getFirestore(app) : null;
export const storage = app ? getStorage(app) : null;
