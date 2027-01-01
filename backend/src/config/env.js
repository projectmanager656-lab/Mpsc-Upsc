import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { isAbsolute, resolve } from 'node:path';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const port = Number.parseInt(process.env.PORT || '5001', 10);
const nodeEnv = process.env.NODE_ENV || 'development';
const configuredOrigin = process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173';
const configuredStorageDir = process.env.DOCUMENT_STORAGE_DIR;
const backendDir = fileURLToPath(new URL('../../', import.meta.url));
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || '0');

if (!['development', 'test', 'production'].includes(nodeEnv)) {
  throw new Error('NODE_ENV must be development, test, or production.');
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port number.');
}

let parsedOrigin;
try {
  parsedOrigin = new URL(configuredOrigin);
} catch {
  throw new Error('CLIENT_ORIGIN must be a valid origin URL.');
}

if (
  !['http:', 'https:'].includes(parsedOrigin.protocol) ||
  ![parsedOrigin.origin, `${parsedOrigin.origin}/`].includes(configuredOrigin)
) {
  throw new Error('CLIENT_ORIGIN must contain only an HTTP or HTTPS origin, without a path.');
}

if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
}

const firebaseProjectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
const firebaseConfig = Object.freeze({
  projectId: firebaseProjectId,
  storageBucket: String(
    process.env.FIREBASE_STORAGE_BUCKET || (firebaseProjectId ? `${firebaseProjectId}.firebasestorage.app` : ''),
  ).trim(),
  clientEmail: String(process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
  privateKey: String(process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim(),
  serviceAccountPath: String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim(),
});

if (nodeEnv === 'production') {
  if (parsedOrigin.protocol !== 'https:') {
    throw new Error('CLIENT_ORIGIN must use HTTPS in production.');
  }
  const hasExplicitCert = Boolean(firebaseConfig.projectId && firebaseConfig.clientEmail && firebaseConfig.privateKey);
  const hasServiceAccountPath = Boolean(firebaseConfig.serviceAccountPath);
  if (!hasExplicitCert && !hasServiceAccountPath) {
    throw new Error(
      'Firebase Admin credentials (GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) must be configured in production.',
    );
  }
  if (!configuredStorageDir?.trim()) {
    throw new Error('DOCUMENT_STORAGE_DIR must point to persistent private storage in production.');
  }
}

export const env = Object.freeze({
  nodeEnv,
  port,
  clientOrigin: parsedOrigin.origin,
  documentStorageDir: configuredStorageDir
    ? (isAbsolute(configuredStorageDir) ? resolve(configuredStorageDir) : resolve(backendDir, configuredStorageDir))
    : resolve(backendDir, 'storage/documents'),
  trustProxyHops,
  firebase: firebaseConfig,
});
