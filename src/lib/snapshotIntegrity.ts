/**
 * @fileoverview Offline Snapshot Integrity Check utilities.
 *
 * Computes fast, synchronous, deterministic 64-bit dual-seed FNV-1a checksums
 * for model snapshots persisted in IndexedDB, enabling automatic detection and
 * safe skipping of corrupted or truncated offline payloads during hydration.
 */

import { ModelType } from './storage';

const CHECKSUM_PREFIX = 'fnv64:';

/**
 * Computes a deterministic 64-bit (two 32-bit FNV-1a lanes) hex checksum
 * over an uncompressed snapshot payload string.
 */
export function computePayloadChecksum(data: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  for (let i = 0; i < data.length; i++) {
    const code = data.charCodeAt(i);
    h1 ^= code & 0xff;
    h1 = Math.imul(h1, 0x01000193);

    h2 ^= (code >>> 8) ^ (code & 0xff) ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  // Final avalanche mix
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;

  h2 ^= h2 >>> 16;
  h2 = Math.imul(h2, 0xc2b2ae35);
  h2 ^= h2 >>> 16;

  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${CHECKSUM_PREFIX}${part1}${part2}`;
}

export interface PayloadIntegrityResult {
  valid: boolean;
  verifiedByChecksum: boolean;
  reason?: string;
}

/**
 * Basic structural sanity check to catch severely truncated XML/JSON payloads
 * even for legacy snapshots saved before checksums were introduced.
 */
function hasPlausibleStructure(data: string, expectedType?: ModelType): boolean {
  const trimmed = data.trim();
  if (!trimmed) return false;

  if (expectedType === 'form') {
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
    try {
      const parsed = JSON.parse(trimmed);
      return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
    } catch {
      return false;
    }
  }

  if (expectedType === 'bpmn' || expectedType === 'dmn') {
    if (!trimmed.startsWith('<') || !trimmed.endsWith('>')) return false;
    if (!/definitions\b/i.test(trimmed)) return false;
    return true;
  }

  return true;
}

/**
 * Verifies a hydrated snapshot payload against its expected checksum, byte/char length,
 * and basic structural completeness.
 */
export function verifyPayloadIntegrity(
  data: string | undefined | null,
  options?: {
    expectedChecksum?: string;
    expectedLength?: number;
    expectedType?: ModelType;
  }
): PayloadIntegrityResult {
  if (typeof data !== 'string' || data.trim().length === 0) {
    return {
      valid: false,
      verifiedByChecksum: false,
      reason: 'Snapshot payload is missing or empty.',
    };
  }

  const expectedLength = options?.expectedLength;
  if (typeof expectedLength === 'number' && expectedLength > 0 && data.length !== expectedLength) {
    return {
      valid: false,
      verifiedByChecksum: false,
      reason: `Snapshot length mismatch (expected ${expectedLength}, got ${data.length}).`,
    };
  }

  const expectedChecksum = options?.expectedChecksum;
  if (expectedChecksum && expectedChecksum.startsWith(CHECKSUM_PREFIX)) {
    const actualChecksum = computePayloadChecksum(data);
    if (actualChecksum !== expectedChecksum) {
      return {
        valid: false,
        verifiedByChecksum: true,
        reason: `Checksum mismatch (expected ${expectedChecksum}, computed ${actualChecksum}).`,
      };
    }
    if (!hasPlausibleStructure(data, options?.expectedType)) {
      return {
        valid: false,
        verifiedByChecksum: true,
        reason: 'Payload failed structural completeness check.',
      };
    }
    return { valid: true, verifiedByChecksum: true };
  }

  // Legacy snapshot without stored checksum: enforce structural sanity
  if (!hasPlausibleStructure(data, options?.expectedType)) {
    return {
      valid: false,
      verifiedByChecksum: false,
      reason: 'Legacy snapshot appears truncated or structurally invalid.',
    };
  }

  return { valid: true, verifiedByChecksum: false };
}
