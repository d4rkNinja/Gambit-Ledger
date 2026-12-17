import { describe, expect, it } from 'vitest';
import {
  AGENT_MAX_TURNS,
  isRetryableExecutionError,
  parseRetryAfterMs,
  resolveMaxRequestRetries,
  retryDelayMs,
} from '@/lib/agentRuntime';

describe('retry limits', () => {
  it('uses a 7-turn SDK budget so the model can recover before failing the attempt', () => {
    expect(AGENT_MAX_TURNS).toBe(7);
  });

  it('defaults to 7 request retries and clamps into [0, 7]', () => {
    expect(resolveMaxRequestRetries(undefined)).toBe(7);
    expect(resolveMaxRequestRetries(7)).toBe(7);
    expect(resolveMaxRequestRetries(0)).toBe(0);
    expect(resolveMaxRequestRetries(3)).toBe(3);
    expect(resolveMaxRequestRetries(99)).toBe(7);
    expect(resolveMaxRequestRetries(-4)).toBe(0);
    expect(resolveMaxRequestRetries(Number.NaN)).toBe(7);
  });
});

// Contract notes: the implementation uses kind 'network' (retryable) and
// kind 'api-error' + optional status (retryable only for the transient set);
// there is no 'api'/'context'/'auth' kind. The 'api' cases pin the original
// contract wording and are expected to fail against this implementation.

describe('isRetryableExecutionError', () => {
  it('treats network failures as retryable', () => {
    expect(isRetryableExecutionError({ kind: 'network' })).toBe(true);
  });

  it('treats api errors with transient statuses as retryable', () => {
    for (const status of [408, 409, 425, 429, 500, 502, 503, 504]) {
      expect(isRetryableExecutionError({ kind: 'api', status }), `api ${status}`).toBe(true);
    }
  });

  it('treats real api-error kind with transient statuses as retryable', () => {
    for (const status of [408, 409, 425, 429, 500, 502, 503, 504]) {
      expect(isRetryableExecutionError({ kind: 'api-error', status }), `api-error ${status}`).toBe(true);
    }
  });

  it('does not retry permanent api statuses', () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(isRetryableExecutionError({ kind: 'api', status }), `api ${status}`).toBe(false);
      expect(isRetryableExecutionError({ kind: 'api-error', status }), `api-error ${status}`).toBe(false);
    }
  });

  it('does not retry api errors without a status or with a null status', () => {
    expect(isRetryableExecutionError({ kind: 'api' })).toBe(false);
    expect(isRetryableExecutionError({ kind: 'api', status: null })).toBe(false);
    expect(isRetryableExecutionError({ kind: 'api-error' })).toBe(false);
    expect(isRetryableExecutionError({ kind: 'api-error', status: null })).toBe(false);
  });

  it('does not retry non-transient kinds regardless of status', () => {
    for (const kind of ['context', 'auth', 'aborted', 'timeout', 'context-overflow', 'illegal-move', 'missing-tool-call'] as const) {
      expect(isRetryableExecutionError({ kind, status: 429 }), kind).toBe(false);
      expect(isRetryableExecutionError({ kind }), kind).toBe(false);
    }
  });
});

describe('parseRetryAfterMs', () => {
  const now = Date.UTC(2025, 0, 1, 12, 0, 0);

  it('parses delta-seconds into milliseconds', () => {
    expect(parseRetryAfterMs('3', now)).toBe(3000);
    expect(parseRetryAfterMs('0', now)).toBe(0);
    expect(parseRetryAfterMs(' 2 ', now)).toBe(2000);
  });

  it('parses an HTTP-date into remaining milliseconds', () => {
    const future = new Date(now + 7000).toUTCString();
    expect(parseRetryAfterMs(future, now)).toBe(7000);
  });

  it('clamps a past HTTP-date to zero', () => {
    const past = new Date(now - 5000).toUTCString();
    expect(parseRetryAfterMs(past, now)).toBe(0);
  });

  it('returns null for null, empty, and invalid values', () => {
    expect(parseRetryAfterMs(null, now)).toBeNull();
    expect(parseRetryAfterMs('', now)).toBeNull();
    expect(parseRetryAfterMs('   ', now)).toBeNull();
    expect(parseRetryAfterMs('not-a-date', now)).toBeNull();
    // Contract says invalid -> null; current implementation clamps '-5' to 0
    // (negative delta-seconds falls through to Date.parse / Math.max(0, ...)).
    expect(parseRetryAfterMs('-5', now)).toBeNull();
  });

  it('defaults now to the current time', () => {
    const future = new Date(Date.now() + 60_000).toUTCString();
    const parsed = parseRetryAfterMs(future);
    expect(parsed).not.toBeNull();
    expect(parsed!).toBeGreaterThan(0);
    expect(parsed!).toBeLessThanOrEqual(60_000);
  });
});

describe('retryDelayMs', () => {
  const noJitter = () => 0;

  it('returns the Retry-After delay verbatim when present', () => {
    expect(retryDelayMs(1, 1234, 800, noJitter)).toBe(1234);
    expect(retryDelayMs(3, 0, 800, noJitter)).toBe(0);
  });

  it('caps Retry-After at 30000ms', () => {
    expect(retryDelayMs(1, 60_000, 800, noJitter)).toBe(30_000);
    expect(retryDelayMs(2, 30_001, 800, noJitter)).toBe(30_000);
    expect(retryDelayMs(1, 30_000, 800, noJitter)).toBe(30_000);
  });

  it('doubles the base delay exponentially from attempt 1', () => {
    expect(retryDelayMs(1, null, 800, noJitter)).toBe(800);
    expect(retryDelayMs(2, null, 800, noJitter)).toBe(1600);
    expect(retryDelayMs(3, null, 800, noJitter)).toBe(3200);
    expect(retryDelayMs(4, null, 800, noJitter)).toBe(6400);
  });

  it('caps the exponential delay at 8000ms before jitter', () => {
    expect(retryDelayMs(5, null, 800, noJitter)).toBe(8000);
    expect(retryDelayMs(10, null, 800, noJitter)).toBe(8000);
  });

  it('adds floor(random()*250) jitter deterministically', () => {
    expect(retryDelayMs(1, null, 800, () => 0)).toBe(800);
    expect(retryDelayMs(1, null, 800, () => 0.5)).toBe(925);
    expect(retryDelayMs(1, null, 800, () => 0.999)).toBe(1049);
    // Jitter applies on top of the capped exponential value.
    expect(retryDelayMs(6, null, 800, () => 0.5)).toBe(8125);
  });

  it('does not add jitter when Retry-After is present', () => {
    expect(retryDelayMs(1, 1000, 800, () => 0.999)).toBe(1000);
  });
});
