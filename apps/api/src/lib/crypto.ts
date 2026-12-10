import crypto from 'node:crypto';
import argon2 from 'argon2';

const BOOKING_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Hashes a plaintext password using Argon2id. */
export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

/** Verifies a plaintext password against an Argon2id hash. */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/** Computes a lowercase hex SHA-256 digest of a string. */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Generates a URL-safe cryptographically random token. */
export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Generates a random HL-XXXXXX uppercase alphanumeric booking code. */
export function generateBookingCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += BOOKING_CODE_ALPHABET[crypto.randomInt(0, BOOKING_CODE_ALPHABET.length)];
  }
  return `HL-${code}`;
}
