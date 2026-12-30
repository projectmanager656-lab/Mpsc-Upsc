import readline from 'node:readline';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import Admin from '../src/models/Admin.js';
import { hashPassword } from '../src/security/passwords.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI must be configured in backend/.env before creating an admin.');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function hidden(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    let value = '';
    const onData = (chunk) => {
      const key = chunk.toString();
      if (key === '\r' || key === '\n') { process.stdout.write('\n'); process.stdin.off('data', onData); if (process.stdin.isTTY) process.stdin.setRawMode(false); resolve(value); }
      else if (key === '\u0003') process.exit(130);
      else if (key === '\u007f') value = value.slice(0, -1);
      else if (key.length === 1) value += key;
    };
    process.stdin.on('data', onData);
  });
}
try {
  const name = (await new Promise((resolve) => rl.question('Admin name: ', resolve))).trim();
  const email = (await new Promise((resolve) => rl.question('Admin email: ', resolve))).trim().toLowerCase();
  const password = await hidden('Password (12+ characters): ');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) throw new Error('Name, valid email, and a password of at least 12 characters are required.');
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  await Admin.create({ name, email, passwordHash: await hashPassword(password) });
  console.info('Admin account created.');
} finally {
  rl.close();
  await mongoose.disconnect().catch(() => {});
}
