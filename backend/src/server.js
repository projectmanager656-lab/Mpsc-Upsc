import { logEvent } from './security/log.js';

logEvent('info', 'api.starting');

const [appModule, envModule, firebaseModule] = await Promise.all([
  import('./app.js'),
  import('./config/env.js'),
  import('./config/firebase.js'),
]);

const app = appModule.default;
const { env } = envModule;
const { initializeFirebase, isFirebaseConfigured } = firebaseModule;

if (isFirebaseConfigured(env.firebase)) {
  try {
    initializeFirebase(env.firebase);
  } catch (error) {
    logEvent('error', 'firebase.admin.init_failed', {
      errorName: error.name || 'Error',
      errorCode: error.code || '',
    });
  }
} else {
  logEvent('warn', 'firebase.admin.not_configured', {
    message: 'Set GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in backend/.env.',
  });
}

const server = app.listen(env.port, () => {
  logEvent('info', 'http.server.listening', {
    port: env.port,
    environment: env.nodeEnv,
    database: 'firestore',
  });
});

server.on('error', (error) => {
  logEvent('error', 'http.server.start_failed', {
    errorName: error.name || 'Error',
    errorCode: error.code || '',
  });
  process.exitCode = 1;
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logEvent('info', 'api.shutdown.started', { signal });
  server.close((error) => {
    if (error) {
      logEvent('error', 'http.server.shutdown_failed', {
        errorName: error.name || 'Error',
        errorCode: error.code || '',
      });
      process.exitCode = 1;
    }
    logEvent('info', 'api.shutdown.complete');
  });
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
