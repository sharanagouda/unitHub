import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;

/** Salted, memory-hard hash of a recovery PIN — never store the PIN itself. */
export function hashPin(pin: string): { hash: string; salt: string } {
  const salt = randomBytes(16).toString('hex');
  return { hash: scryptSync(pin, salt, KEY_LENGTH).toString('hex'), salt };
}

/** Constant-time comparison against a stored hash/salt pair. */
export function verifyPin(pin: string, hash: string, salt: string): boolean {
  const candidate = scryptSync(pin, salt, KEY_LENGTH);
  const stored = Buffer.from(hash, 'hex');
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}
