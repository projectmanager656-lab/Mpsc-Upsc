import { existsSync } from 'node:fs';
import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { env } from './env.js';
import { logEvent } from '../security/log.js';

export function isFirebaseConfigured(firebaseConfig = env.firebase) {
  if (getApps().length > 0) return true;
  if (!firebaseConfig) return false;
  const hasServiceAccountFile = Boolean(firebaseConfig.serviceAccountPath && existsSync(firebaseConfig.serviceAccountPath));
  return Boolean(
    hasServiceAccountFile ||
    (firebaseConfig.projectId && firebaseConfig.clientEmail && firebaseConfig.privateKey),
  );
}

export function getFirebaseState(firebaseConfig = env.firebase) {
  return isFirebaseConfigured(firebaseConfig) ? 'configured' : 'not_configured';
}

export function initializeFirebase(firebaseConfig = env.firebase) {
  if (getApps().length > 0) {
    return getApp();
  }
  if (!isFirebaseConfigured(firebaseConfig)) {
    return null;
  }

  const hasServiceAccountFile = Boolean(firebaseConfig.serviceAccountPath && existsSync(firebaseConfig.serviceAccountPath));
  const options = hasServiceAccountFile
    ? {
        credential: applicationDefault(),
        ...(firebaseConfig.projectId ? { projectId: firebaseConfig.projectId } : {}),
        ...(firebaseConfig.storageBucket ? { storageBucket: firebaseConfig.storageBucket } : {}),
      }
    : {
        credential: cert({
          projectId: firebaseConfig.projectId,
          clientEmail: firebaseConfig.clientEmail,
          privateKey: firebaseConfig.privateKey,
        }),
        projectId: firebaseConfig.projectId,
        ...(firebaseConfig.storageBucket ? { storageBucket: firebaseConfig.storageBucket } : {}),
      };

  const app = initializeApp(options);
  try {
    getFirestore(app).settings({ ignoreUndefinedProperties: true });
  } catch {
    // ignoreUndefinedProperties can only be set before the first Firestore operation.
  }
  logEvent('info', 'firebase.admin.initialized', {
    projectId: firebaseConfig.projectId || 'service_account',
    storageBucket: firebaseConfig.storageBucket || '',
  });
  return app;
}

export function getFirebaseApp(firebaseConfig = env.firebase) {
  return initializeFirebase(firebaseConfig);
}

export function getFirebaseAuth(firebaseConfig = env.firebase) {
  const app = initializeFirebase(firebaseConfig);
  return app ? getAuth(app) : null;
}

export function getFirestoreDb(firebaseConfig = env.firebase) {
  const app = initializeFirebase(firebaseConfig);
  return app ? getFirestore(app) : null;
}

export function getFirebaseBucket(firebaseConfig = env.firebase) {
  const app = initializeFirebase(firebaseConfig);
  if (!app || !firebaseConfig?.storageBucket) return null;
  return getStorage(app).bucket(firebaseConfig.storageBucket);
}

export function getFirebaseServices(firebaseConfig = env.firebase) {
  const app = initializeFirebase(firebaseConfig);
  if (!app) return null;
  return {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
    bucket: firebaseConfig?.storageBucket ? getStorage(app).bucket(firebaseConfig.storageBucket) : null,
    FieldValue,
  };
}

export { FieldValue };
