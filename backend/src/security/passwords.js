import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
export async function verifyPassword(password, encoded) {
  try {
    if (typeof encoded !== 'string' || !encoded.startsWith('scrypt$')) {
      await scrypt(password, Buffer.alloc(16), 64);
      return false;
    }
    const [scheme, saltHex, keyHex] = encoded.split('$');
    if (scheme !== 'scrypt' || !/^[a-f\d]{32}$/i.test(saltHex) || !/^[a-f\d]{128}$/i.test(keyHex)) return false;
    const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
    return timingSafeEqual(actual, Buffer.from(keyHex, 'hex'));
  } catch { return false; }
}
export const randomToken = () => randomBytes(32).toString('base64url');
