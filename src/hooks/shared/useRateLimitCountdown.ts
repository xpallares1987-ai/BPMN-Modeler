/**
 * @fileoverview Reusable rate-limit detection and live countdown timer hook
 * for AI endpoints returning HTTP 429 with Retry-After or retryAfterSeconds.
 */

import { useCallback, useEffect, useState } from 'react';

export interface ParsedRateLimit {
  isRateLimited: boolean;
  retryAfterSeconds: number;
  message: string;
}

/**
 * Inspects a fetch Response and parsed JSON body to detect HTTP 429 rate-limit
 * responses and extract a reliable retry delay in seconds.
 */
export function parseRateLimitResponse(
  response: Response,
  data?: Record<string, any> | null
): ParsedRateLimit {
  if (response.status !== 429) {
    return { isRateLimited: false, retryAfterSeconds: 0, message: '' };
  }

  let seconds = 0;

  if (typeof data?.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)) {
    seconds = Math.ceil(data.retryAfterSeconds);
  }

  if (seconds <= 0) {
    const retryAfterHeader = response.headers.get('Retry-After');
    if (retryAfterHeader) {
      const numeric = Number(retryAfterHeader);
      if (Number.isFinite(numeric) && numeric > 0) {
        seconds = Math.ceil(numeric);
      } else {
        const targetMs = Date.parse(retryAfterHeader);
        if (!Number.isNaN(targetMs)) {
          seconds = Math.ceil((targetMs - Date.now()) / 1000);
        }
      }
    }
  }

  if (seconds <= 0) {
    const resetHeader = response.headers.get('X-RateLimit-Reset');
    if (resetHeader) {
      const resetUnixSec = Number(resetHeader);
      if (Number.isFinite(resetUnixSec) && resetUnixSec > 0) {
        seconds = Math.ceil(resetUnixSec - Date.now() / 1000);
      }
    }
  }

  const clampedSeconds = Math.min(300, Math.max(1, seconds || 30));
  const message =
    typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : 'Request limit reached for this AI endpoint.';

  return {
    isRateLimited: true,
    retryAfterSeconds: clampedSeconds,
    message,
  };
}

/**
 * Maintains a 1-second live countdown whenever an AI endpoint returns HTTP 429.
 */
export function useRateLimitCountdown() {
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number>(0);
  const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);

  useEffect(() => {
    if (retryAfterSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setRetryAfterSeconds((prev) => {
        if (prev <= 1) {
          setRateLimitMessage(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [retryAfterSeconds > 0]);

  const startCountdown = useCallback((seconds: number, message?: string) => {
    const safeSeconds = Math.min(300, Math.max(1, Math.ceil(seconds || 30)));
    setRetryAfterSeconds(safeSeconds);
    setRateLimitMessage(message || 'Too many requests. Please wait for the cooldown timer.');
  }, []);

  const clearCountdown = useCallback(() => {
    setRetryAfterSeconds(0);
    setRateLimitMessage(null);
  }, []);

  const formattedCountdown =
    retryAfterSeconds >= 60
      ? `${Math.floor(retryAfterSeconds / 60)}m ${String(retryAfterSeconds % 60).padStart(2, '0')}s`
      : `${retryAfterSeconds}s`;

  return {
    retryAfterSeconds,
    isRateLimited: retryAfterSeconds > 0,
    rateLimitMessage,
    formattedCountdown,
    startCountdown,
    clearCountdown,
  };
}
