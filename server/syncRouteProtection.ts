/**
 * @fileoverview Structured Zod validation schemas and memory safety limits
 * for workspace sync (`/api/sync`) and SCM compliance (`/api/scm/*`) routes.
 */

import { z } from 'zod';

/** Maximum number of records retained in the in-memory fallback sync store. */
export const MAX_MEMORY_SYNC_RECORDS = 500;

/** Strict payload byte caps for non-AI backend routes. */
export const SYNC_PAYLOAD_MAX_BYTES = 10 * 1024 * 1024; // 10 MB for multi-model sync bundles
export const SCM_ROUTE_PAYLOAD_MAX_BYTES = 64 * 1024; // 64 KB for compliance & hazmat checks

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

const safeClientIdSchema = z
  .string()
  .trim()
  .min(1, 'clientId must not be empty.')
  .max(128, 'clientId exceeds the 128 character cap.')
  .refine((val) => !FORBIDDEN_OBJECT_KEYS.has(val), {
    message: 'clientId uses a reserved identifier.',
  })
  .refine((val) => /^[a-zA-Z0-9._:@/-]+$/.test(val), {
    message: 'clientId contains unsupported characters.',
  });

const vectorClockSchema = z
  .record(
    z.string().trim().min(1).max(64),
    z.number().int().min(0).max(1_000_000_000)
  )
  .superRefine((clock, ctx) => {
    const keys = Object.keys(clock);
    if (keys.length > 50) {
      ctx.addIssue({
        code: 'custom',
        message: 'vectorClock cannot contain more than 50 client entries.',
      });
    }
    for (const key of keys) {
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'vectorClock contains a reserved key.',
        });
      }
    }
  });

const syncItemSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Sync item id is required.')
    .max(160, 'Sync item id exceeds the 160 character cap.')
    .refine((val) => !CONTROL_CHAR_REGEX.test(val), {
      message: 'Sync item id contains invalid control characters.',
    }),
  data: z
    .string()
    .max(2_000_000, 'Single sync item data exceeds the 2,000,000 character cap.'),
  vectorClock: vectorClockSchema.optional().default({}),
  updatedAt: z
    .string()
    .trim()
    .max(64, 'updatedAt timestamp exceeds 64 characters.')
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: 'updatedAt must be a valid RFC 3339 / ISO 8601 timestamp.',
    })
    .optional(),
  author: z
    .string()
    .trim()
    .min(1)
    .max(120, 'author exceeds the 120 character cap.')
    .optional()
    .default('Client'),
});

export const syncRequestSchema = z.object({
  clientId: safeClientIdSchema.optional().default('client'),
  items: z
    .array(syncItemSchema)
    .min(1, "At least one sync item is required in 'items'.")
    .max(100, 'A single sync batch cannot exceed 100 items.'),
});

export const scmComplianceAuditSchema = z.object({
  gsid: z.string().trim().max(120).optional(),
  forwardingReferences: z
    .array(
      z.object({
        gsid: z.string().trim().max(120),
        forwardingRef: z.string().trim().max(120),
      })
    )
    .max(200, 'forwardingReferences exceeds the 200 entry limit.')
    .optional(),
  hasUnpaidInvoices: z.boolean().optional(),
  requestedAction: z.string().trim().max(120).optional(),
});

/**
 * Returns a clean plain object copy of a vector clock excluding reserved prototype keys.
 */
export function sanitizeVectorClock(
  clock: Record<string, number> | undefined | null
): Record<string, number> {
  const clean: Record<string, number> = {};
  if (!clock || typeof clock !== 'object') return clean;
  for (const [key, value] of Object.entries(clock)) {
    if (
      !FORBIDDEN_OBJECT_KEYS.has(key) &&
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0
    ) {
      clean[key] = value;
    }
  }
  return clean;
}
