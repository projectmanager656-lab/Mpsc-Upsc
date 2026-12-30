import { logEvent } from './security/log.js';

logEvent('info', 'api.starting');

const appPromise = import('./app.js').then(({ default: app }) => {
  logEvent('info', 'http.application.loaded');
  return app;
});
const envPromise = import('./config/env.js').then(({ env }) => env);
const databasePromise = import('./config/database.js').then((database) => database);

const [app, env, { connectDatabase, disconnectDatabase }] = await Promise.all([
  appPromise,
  envPromise,
  databasePromise,
]);

const server = app.listen(env.port, () => {
  logEvent('info', 'http.server.listening', { port: env.port, environment: env.nodeEnv });
});

server.on('error', (error) => {
  logEvent('error', 'http.server.start_failed', { errorName: error.name || 'Error', errorCode: error.code || '' });
  process.exitCode = 1;
});

void connectDatabase().catch((error) => {
  logEvent('error', 'database.connection.failed', { errorName: error.name || 'Error', errorCode: error.code || '' });
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logEvent('info', 'api.shutdown.started', { signal });

  server.close(async (error) => {
    if (error) {
      logEvent('error', 'http.server.shutdown_failed', { errorName: error.name || 'Error', errorCode: error.code || '' });
      process.exitCode = 1;
    }

    try {
      await disconnectDatabase();
      logEvent('info', 'database.connection.closed');
    } catch (disconnectError) {
      logEvent('error', 'database.shutdown.failed', { errorName: disconnectError.name || 'Error', errorCode: disconnectError.code || '' });
      process.exitCode = 1;
    }
  });
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

