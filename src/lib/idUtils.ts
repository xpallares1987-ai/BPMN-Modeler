/**
 * @fileoverview Cryptographically secure ID and reference code generator utilities.
 * Replaces predictable Math.random() identifiers across UI, sync, and persistence layers.
 */

const ALPHANUMERIC = 'abcdefghijklmnopqrstuvwxyz0123456789';

function fillSecureBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Cryptographically secure random generator (crypto.getRandomValues) is unavailable.');
}

/**
 * Returns a short URL-safe lowercase alphanumeric token of the requested length.
 */
export function createSecureToken(length = 8): string {
  const safeLen = Math.max(1, Math.min(64, Math.floor(length)));
  const bytes = fillSecureBytes(safeLen);
  let out = '';
  for (let i = 0; i < safeLen; i++) {
    out += ALPHANUMERIC[bytes[i] % ALPHANUMERIC.length];
  }
  return out;
}

/**
 * Returns a prefixed unique identifier (e.g. `sim-1735200000000-k4m9x2`).
 */
export function createSecureId(prefix = 'id', tokenLength = 7): string {
  const cleanPrefix = prefix.trim() || 'id';
  return `${cleanPrefix}-${Date.now()}-${createSecureToken(tokenLength)}`;
}

/**
 * Returns a fixed-width numeric code string using unbiased rejection sampling
 * (e.g. `createSecureNumericCode(5)` -> `"48291"`).
 */
export function createSecureNumericCode(digits = 5): string {
  const safeDigits = Math.max(1, Math.min(12, Math.floor(digits)));
  const min = Math.pow(10, safeDigits - 1);
  const max = Math.pow(10, safeDigits) - 1;
  const range = max - min + 1;
  const limit = Math.floor(0xffffffff / range) * range;

  const buf = new Uint32Array(1);
  let value: number;
  do {
    globalThis.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);

  return String(min + (value % range));
}

/**
 * Returns a UUID v4 string via native crypto.randomUUID when available,
 * falling back to RFC 4122 v4 bytes from crypto.getRandomValues.
 */
export function createSecureUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const b = fillSecureBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
