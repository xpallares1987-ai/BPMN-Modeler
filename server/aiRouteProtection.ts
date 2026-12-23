/**
 * @fileoverview Per-IP rate limiting, strict JSON payload size enforcement, and
 * Zod input validation middlewares for server-side AI endpoints.
 */

import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  routeLabel: string;
  maxTrackedIps?: number;
}

function getClientIp(req: Request): string {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(raw).trim().slice(0, 96) || 'unknown';
}

/**
 * Lightweight bounded in-memory per-IP rate limiter middleware.
 * Protects AI endpoints against bursts while bounding memory via periodic pruning.
 */
export function createIpRateLimiter(options: RateLimiterOptions) {
  const { windowMs, maxRequests, routeLabel, maxTrackedIps = 2000 } = options;
  const buckets = new Map<string, RateLimitBucket>();
  let lastPruneAt = Date.now();

  const pruneExpired = (now: number) => {
    for (const [ip, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(ip);
      }
    }
    lastPruneAt = now;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - lastPruneAt > windowMs || buckets.size >= maxTrackedIps) {
      pruneExpired(now);
    }

    const ip = getClientIp(req);
    let bucket = buckets.get(ip);

    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= maxTrackedIps) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(ip, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      return res.status(429).json({
        error: `Too many requests to ${routeLabel}. Please wait ${resetSeconds} second${resetSeconds === 1 ? '' : 's'} before trying again.`,
        retryAfterSeconds: resetSeconds,
      });
    }

    return next();
  };
}

/**
 * Enforces a strict byte ceiling on JSON payloads for a specific route before
 * buffering large request bodies, returning clean JSON 413 / 400 responses.
 */
export function createStrictJsonPayloadLimit(maxBytes: number, routeLabel: string) {
  const parser = express.json({ limit: maxBytes, strict: true });
  const maxKb = Math.round(maxBytes / 1024);

  return (req: Request, res: Response, next: NextFunction) => {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
        return res.status(413).json({
          error: `Request payload for ${routeLabel} exceeds the ${maxKb} KB size limit.`,
          maxBytes,
        });
      }
    }

    parser(req, res, (err: any) => {
      if (!err) return next();
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        return res.status(413).json({
          error: `Request payload for ${routeLabel} exceeds the ${maxKb} KB size limit.`,
          maxBytes,
        });
      }
      if (err?.type === 'entity.parse.failed' || err?.status === 400) {
        return res.status(400).json({
          error: `Malformed JSON payload for ${routeLabel}.`,
        });
      }
      return next(err);
    });
  };
}

// Strict input schemas for AI endpoints
export const chatRequestSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'model']),
          text: z.string().trim().min(1, 'Message text cannot be empty.').max(8000, 'Single message exceeds 8,000 character cap.'),
        })
      )
      .min(1, 'At least one message is required.')
      .max(36, 'Conversation history exceeds the 36-message limit.'),
    mode: z.enum(['standard', 'fast']).optional().default('standard'),
    useSearchGrounding: z.boolean().optional().default(false),
    workspaceContext: z
      .object({
        activeTab: z.string().max(40).optional(),
        projectName: z.string().max(140).optional(),
        models: z
          .object({
            bpmnTitle: z.string().max(140).optional(),
            dmnTitle: z.string().max(140).optional(),
            formTitle: z.string().max(140).optional(),
          })
          .optional(),
        snapshotCounts: z
          .object({
            bpmn: z.number().int().min(0).max(10000),
            dmn: z.number().int().min(0).max(10000),
            form: z.number().int().min(0).max(10000),
          })
          .optional(),
        resourceCount: z.number().int().min(0).max(10000).optional(),
        assignedTaskCount: z.number().int().min(0).max(10000).optional(),
      })
      .optional(),
    attachedModel: z
      .object({
        type: z.enum(['bpmn', 'dmn', 'form']),
        title: z.string().max(160).optional(),
        content: z.string().min(1).max(50000, 'Attached model payload exceeds the 50,000 character cap.'),
        truncated: z.boolean().optional(),
      })
      .optional(),
  })
  .superRefine((val, ctx) => {
    const totalChars = val.messages.reduce((sum, m) => sum + m.text.length, 0);
    if (totalChars > 80000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['messages'],
        message: 'Combined conversation text exceeds the 80,000 character cap.',
      });
    }
    if (val.messages[val.messages.length - 1]?.role !== 'user') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['messages'],
        message: 'The last message in the conversation must come from the user.',
      });
    }
  });

const columnDefSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  type: z.enum(['input', 'output']).optional(),
  typeRef: z.string().max(60).optional(),
  allowedValues: z.array(z.string().max(120)).max(50).optional(),
});

export const dmnRuleRequestSchema = z.object({
  policyPrompt: z
    .string()
    .trim()
    .min(1, 'policyPrompt is required and must be non-empty.')
    .max(2000, 'policyPrompt exceeds the 2,000 character cap.'),
  decisionName: z.string().max(160).optional(),
  hitPolicy: z.string().max(40).optional(),
  inputs: z.array(columnDefSchema).min(1, 'At least one input column is required.').max(40, 'Too many input columns (max 40).'),
  outputs: z.array(columnDefSchema).min(1, 'At least one output column is required.').max(20, 'Too many output columns (max 20).'),
  existingRules: z
    .array(
      z.object({
        id: z.string().max(120),
        cells: z.record(z.string().max(120), z.string().max(400)),
      })
    )
    .max(100, 'Too many existing rules provided (max 100).')
    .optional(),
});

/**
 * Validates `req.body` against a Zod schema, stripping unknown fields and returning
 * a concise HTTP 400 error if validation fails.
 */
export function validateBodySchema<T>(schema: z.ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const pathStr = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
      return res.status(400).json({
        error: `${pathStr}${firstIssue?.message || 'Invalid request payload.'}`,
        details: parsed.error.issues.slice(0, 5).map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    req.body = parsed.data;
    return next();
  };
}
