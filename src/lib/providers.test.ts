import { describe, expect, it } from 'vitest';
import {
  cacheHintHeaders,
  cacheKeyFor,
  fnv1a,
  isUnsupportedHintError,
  readCachedInputTokens,
  resolveProvider,
} from './providers';

const SUBQ = 'https://api.subq.ai/v1';
const OPENAI = 'https://api.openai.com/v1';
const PROXY = 'https://my-proxy.example.com/v1';

describe('resolveProvider', () => {
  it('recognizes exact trusted hostnames only', () => {
    expect(resolveProvider({ baseUrl: SUBQ }).cacheHint).toBe('x-session-id');
    expect(resolveProvider({ baseUrl: 'https://api.subq.ai.evil.example/v1' }).cacheHint).toBe('none');
    expect(resolveProvider({ baseUrl: OPENAI })).toMatchObject({
      id: 'openai',
      cacheHint: 'none',
      managedCaching: true,
      usageSource: 'chat-completions',
    });
    expect(resolveProvider({ baseUrl: PROXY })).toMatchObject({
      id: 'custom',
      cacheHint: 'none',
      managedCaching: false,
      usageSource: 'unknown',
    });
  });

  it('never infers capability from a model name', () => {
    const adapter = resolveProvider({ baseUrl: PROXY });
    expect(adapter.id).toBe('custom');
    expect(adapter.cacheHint).toBe('none');
  });

  it('honours an explicit preset for a proxy', () => {
    expect(resolveProvider({ baseUrl: PROXY, preset: 'subq' }).cacheHint).toBe('x-session-id');
    expect(resolveProvider({ baseUrl: PROXY, preset: 'custom' }).cacheHint).toBe('none');
    expect(resolveProvider({ baseUrl: SUBQ, preset: 'custom' }).cacheHint).toBe('none');
  });

  it('omits explicit hints in off mode but keeps managed-caching info', () => {
    const adapter = resolveProvider({ baseUrl: SUBQ, cacheMode: 'off' });
    expect(adapter.cacheHint).toBe('none');
    expect(adapter.managedCaching).toBe(true);
  });
});

describe('cacheKeyFor', () => {
  const base = {
    benchmarkId: 'game-1',
    color: 'white' as const,
    baseUrl: SUBQ,
    model: 'subq-savant-1.4',
    promptVersion: 'gambit-chess-agent-v3',
  };

  it('is stable for the same game, side and configuration', () => {
    expect(cacheKeyFor(base)).toBe(cacheKeyFor({ ...base }));
  });

  it('is scoped per game, side, model, provider host and prompt version', () => {
    const key = cacheKeyFor(base);
    expect(cacheKeyFor({ ...base, benchmarkId: 'game-2' })).not.toBe(key);
    expect(cacheKeyFor({ ...base, color: 'black' })).not.toBe(key);
    expect(cacheKeyFor({ ...base, model: 'other-model' })).not.toBe(key);
    expect(cacheKeyFor({ ...base, baseUrl: PROXY })).not.toBe(key);
    expect(cacheKeyFor({ ...base, promptVersion: 'v-next' })).not.toBe(key);
  });

  it('is a short opaque token without credentials or game details', () => {
    const key = cacheKeyFor(base);
    expect(key).toMatch(/^gambit-[0-9a-f]{8}$/);
    expect(key).not.toContain('sk-');
    expect(key).not.toContain('game-1');
    expect(key).not.toContain('subq');
  });

  it('uses a deterministic non-crypto hash', () => {
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('abc')).toBe(fnv1a('abc'));
    expect(fnv1a('abc')).not.toBe(fnv1a('abd'));
  });
});

describe('cacheHintHeaders', () => {
  it('sends the documented header only for SubQ', () => {
    expect(cacheHintHeaders(resolveProvider({ baseUrl: SUBQ }), 'gambit-abc')).toEqual({
      'x-session-id': 'gambit-abc',
    });
    expect(cacheHintHeaders(resolveProvider({ baseUrl: PROXY }), 'gambit-abc')).toEqual({});
    expect(cacheHintHeaders(resolveProvider({ baseUrl: OPENAI }), 'gambit-abc')).toEqual({});
    expect(cacheHintHeaders(resolveProvider({ baseUrl: SUBQ }), null)).toEqual({});
    expect(cacheHintHeaders(resolveProvider({ baseUrl: SUBQ, cacheMode: 'off' }), 'gambit-abc')).toEqual({});
  });

  it('keeps White and Black independent in a mixed game', () => {
    const white = resolveProvider({ baseUrl: SUBQ });
    const black = resolveProvider({ baseUrl: PROXY });
    const whiteKey = cacheKeyFor({ benchmarkId: 'g', color: 'white', baseUrl: SUBQ, model: 'subq-savant-1.4', promptVersion: 'v' });
    const blackKey = cacheKeyFor({ benchmarkId: 'g', color: 'black', baseUrl: PROXY, model: 'm', promptVersion: 'v' });
    expect(cacheHintHeaders(white, whiteKey)).toEqual({ 'x-session-id': whiteKey });
    expect(cacheHintHeaders(black, blackKey)).toEqual({});
    expect(whiteKey).not.toBe(blackKey);
  });
});

describe('readCachedInputTokens', () => {
  it('reads Chat Completions prompt_tokens_details.cached_tokens', () => {
    expect(readCachedInputTokens({ prompt_tokens_details: { cached_tokens: 0 } })).toBe(0);
    expect(readCachedInputTokens({ prompt_tokens_details: { cached_tokens: 128 } })).toBe(128);
    expect(readCachedInputTokens({ input_tokens_details: { cached_tokens: 64 } })).toBe(64);
  });

  it('returns null (unknown) instead of zero when the field is absent', () => {
    expect(readCachedInputTokens(null)).toBeNull();
    expect(readCachedInputTokens({})).toBeNull();
    expect(readCachedInputTokens({ prompt_tokens_details: {} })).toBeNull();
  });
});

describe('isUnsupportedHintError', () => {
  it('detects a pre-inference rejection of the hint only', () => {
    expect(isUnsupportedHintError({ status: 400, message: 'Unsupported parameter: x-session-id' })).toBe(true);
    expect(isUnsupportedHintError({ status: 422, message: 'unknown field prompt_cache_key' })).toBe(true);
    expect(isUnsupportedHintError({ status: 400, message: 'Invalid API key' })).toBe(false);
    expect(isUnsupportedHintError({ status: 401, message: 'x-session-id unsupported' })).toBe(false);
    expect(isUnsupportedHintError({ status: 429, message: 'x-session-id unsupported' })).toBe(false);
    expect(isUnsupportedHintError({ status: null, message: 'network failed x-session-id unsupported' })).toBe(false);
    expect(isUnsupportedHintError({ status: 400, message: 'temperature unsupported' })).toBe(false);
  });
});
