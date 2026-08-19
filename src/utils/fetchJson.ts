import { logger } from './logger.js';

export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  /** Label used in log lines. */
  label?: string;
}

/** Sentinel returned for 404 so callers can skip a board without treating it as an error. */
export const NOT_FOUND = Symbol('not-found');

/**
 * JSON fetch with a timeout and bounded retries on transient failures.
 *
 * Every source previously did a single `fetch` with a 12s timeout and no
 * retry, so one slow response silently zeroed an entire company board — a live
 * run lost Coinbase, Meesho and Porter that way. Retries cover timeouts,
 * network errors and 429/5xx; 404 is returned as NOT_FOUND (a dead slug is not
 * worth retrying), and other 4xx fail immediately.
 */
export async function fetchJson<T>(
  url: string,
  opts: FetchJsonOptions = {},
): Promise<T | typeof NOT_FOUND> {
  const { timeoutMs = 15_000, retries = 2, headers, label = url } = opts;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        ...(headers ? { headers } : {}),
      });

      if (res.status === 404) return NOT_FOUND;

      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        // A non-retryable client error — fail now rather than burning retries.
        throw Object.assign(new Error(`HTTP ${res.status}`), { fatal: true });
      }

      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if ((err as { fatal?: boolean }).fatal === true) break;
      if (attempt === retries) break;
      // Exponential backoff with a little jitter to avoid lockstep retries.
      const delay = 500 * 2 ** attempt + Math.floor(Math.random() * 250);
      logger.debug('[fetch] %s attempt %d failed, retrying in %dms', label, attempt + 1, delay);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`${label}: ${msg}`);
}
