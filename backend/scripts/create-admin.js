import readline from 'node:readline';
import { getFirestoreDb, isFirebaseConfigured } from '../src/config/firebase.js';
import { env } from '../src/config/env.js';
import { createAdminAuthRepository } from '../src/repositories/firestore/index.js';
import { hashPassword } from '../src/security/passwords.js';

if (!isFirebaseConfigured(env.firebase)) {
  throw new Error(
    'Firebase Admin credentials (GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) must be configured in backend/.env before creating an admin.',
  );
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function hidden(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    let value = '';
    const onData = (chunk) => {
      const key = chunk.toString();
      if (key === '\r' || key === '\n') {
        process.stdout.write('\n');
        process.stdin.off('data', onData);
        if (process.stdin.isTTY) process.stdin.setRawMode(false);
        resolve(value);
      } else if (key === '\u0003') {
        process.exit(130);
      } else if (key === '\u007f') {
        value = value.slice(0, -1);
      } else if (key.length === 1) {
        value += key;
      }
    };
    process.stdin.on('data', onData);
  });
}

try {
  const name = (await new Promise((resolve) => rl.question('Admin name: ', resolve))).trim();
  const email = (await new Promise((resolve) => rl.question('Admin email: ', resolve))).trim().toLowerCase();
  const password = await hidden('Password (12+ characters): ');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
    throw new Error('Name, valid email, and a password of at least 12 characters are required.');
  }

  const repo = createAdminAuthRepository({ getDb: () => getFirestoreDb(env.firebase) });
  const admin = await repo.createAdmin({ name, email, passwordHash: await hashPassword(password) });
  console.info(`Firestore admin account created: ${admin.email} (${admin._id})`);
} finally {
  rl.close();
}
