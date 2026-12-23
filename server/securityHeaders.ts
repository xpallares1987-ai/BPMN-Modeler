/**
 * @fileoverview Standard HTTP security headers middleware for the Express server.
 * Configured to remain compatible with embedded preview iframes (intentionally
 * omitting X-Frame-Options) while hardening content sniffing, referrer leakage,
 * browser feature permissions, and API response caching.
 */

import { Express, NextFunction, Request, Response } from 'express';

/**
 * Applies standard HTTP security headers across all Express routes and prevents
 * intermediary caching on dynamic `/api/*` endpoints.
 */
export function applySecurityHeaders(app: Express): void {
  // Suppress Express framework fingerprinting
  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }

    next();
  });
}
