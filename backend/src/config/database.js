import { env } from './env.js';
import { getDatabaseState, setDatabaseState } from './databaseState.js';
import { logEvent } from '../security/log.js';

let mongoose;

export async function connectDatabase() {
  if (!env.mongoUri) {
    logEvent('error', 'database.configuration.missing_uri');
    setDatabaseState('disconnected');
    return false;
  }

  setDatabaseState('connecting');
  try {
    const mongooseModule = await import('mongoose');
    mongoose = mongooseModule.default;
    mongoose.connection.on('connected', () => { setDatabaseState('connected'); logEvent('info', 'database.connected'); });
    mongoose.connection.on('disconnected', () => { setDatabaseState('disconnected'); logEvent('warn', 'database.disconnected'); });
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 8000,
      autoIndex: env.nodeEnv !== 'production',
    });
    setDatabaseState('connected');
    return true;
  } catch (error) {
    setDatabaseState('disconnected');
    throw error;
  }
}

export { getDatabaseState };

export async function disconnectDatabase() {
  if (!mongoose) {
    setDatabaseState('disconnected');
    return;
  }
  setDatabaseState('disconnecting');
  try {
    await mongoose.disconnect();
  } finally {
    setDatabaseState('disconnected');
  }
}

export function getSafeDatabaseError(error) {
  const message = String(error?.message || 'Unknown MongoDB connection error.');
  const redacted = env.mongoUri
    ? message.replaceAll(env.mongoUri, '[redacted MongoDB URI]')
    : message;
  return redacted.replace(/(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/gi, '$1[redacted]@');
}

