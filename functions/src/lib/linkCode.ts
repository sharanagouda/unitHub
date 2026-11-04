import { randomInt } from 'node:crypto';

// No 0/O, 1/I/L — short enough to type by hand, unambiguous enough to read
// off a shared WhatsApp message or a screen held up in person.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 6;

export function generateLinkCode(): string {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}
