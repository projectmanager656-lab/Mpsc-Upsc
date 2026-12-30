import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import * as models from '../src/models/index.js';
import { logEvent } from '../src/security/log.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI must be configured in backend/.env before creating indexes.');

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000, autoIndex: false });
  for (const model of Object.values(models)) await model.createIndexes();
  logEvent('info', 'database.indexes.created', { modelCount: Object.keys(models).length });
} catch (error) {
  logEvent('error', 'database.indexes.failed', { errorName: error.name || 'Error', errorCode: error.code || '' });
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
