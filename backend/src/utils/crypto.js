import crypto from 'node:crypto';
import { env } from '../config/env.js';

const SCRYPT_KEYLEN = 64;
const EPHEMERAL_DEV_KEY = crypto.randomBytes(32);

function getAesKey() {
  if (env.encryptionKey) {
    if (/^[0-9a-fA-F]{64}$/.test(env.encryptionKey)) {
      return Buffer.from(env.encryptionKey, 'hex');
    }
    return crypto.createHash('sha256').update(env.encryptionKey).digest();
  }
  return EPHEMERAL_DEV_KEY;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password, expectedHash, salt) {
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashContent(text) {
  return crypto.createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
}

export function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encryptedApiKey: encrypted.toString('base64'),
    apiKeyIv: iv.toString('base64'),
    apiKeyTag: tag.toString('base64'),
    apiKeyLastFour: plaintext.slice(-4),
  };
}

export function decryptSecret(encryptedBase64, ivBase64, tagBase64) {
  if (!encryptedBase64 || !ivBase64 || !tagBase64) return '';
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getAesKey(),
      Buffer.from(ivBase64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagBase64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedBase64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}
