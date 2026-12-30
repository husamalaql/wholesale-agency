import { createHash, randomBytes } from 'node:crypto';

export function createDeviceToken() {
  return randomBytes(32).toString('base64url');
}

export function hashDeviceToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
