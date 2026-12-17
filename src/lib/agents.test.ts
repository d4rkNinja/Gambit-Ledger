import { describe, expect, it } from 'vitest';
import { makeAgentConfig } from '@/test/fixtures';
import {
  CONTEXT_WINDOW_PRESETS,
  createDefaultAgentConfig,
  DEFAULT_MAX_ILLEGAL_ATTEMPTS,
  DEFAULT_MAX_REQUEST_RETRIES,
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_TEMPERATURE,
  MAX_CONTEXT_WINDOW_TOKENS,
  MAX_OUTPUT_TOKENS_LIMIT,
  MAX_REQUEST_RETRIES_LIMIT,
  MAX_REQUEST_TIMEOUT_MS,
  MIN_REQUEST_TIMEOUT_MS,
  modelRejectsTemperature,
  resolveRetryOptions,
  validateAgentConfig,
} from './agents';

describe('createDefaultAgentConfig', () => {
  it('defaults temperature so runs vary instead of repeating one line', () => {
    expect(createDefaultAgentConfig('white').temperature).toBe(DEFAULT_TEMPERATURE);
    expect(createDefaultAgentConfig('black').temperature).toBe(DEFAULT_TEMPERATURE);
  });

  it('defaults every retry limit to 7', () => {
    expect(createDefaultAgentConfig('white').maxRequestRetries).toBe(7);
    expect(createDefaultAgentConfig('black').maxRequestRetries).toBe(7);
    expect(createDefaultAgentConfig('white').maxIllegalAttempts).toBe(7);
    expect(DEFAULT_MAX_REQUEST_RETRIES).toBe(7);
    expect(DEFAULT_MAX_ILLEGAL_ATTEMPTS).toBe(7);
    expect(MAX_REQUEST_RETRIES_LIMIT).toBe(7);
  });
});

describe('validateAgentConfig retry limits', () => {
  it('accepts 7 request retries and 7 illegal attempts', () => {
    const config = makeAgentConfig({ maxRequestRetries: 7, maxIllegalAttempts: 7 });
    expect(validateAgentConfig(config)).not.toContain(
      expect.stringContaining('Request retries'),
    );
    expect(validateAgentConfig(config)).not.toContain(
      expect.stringContaining('Max illegal attempts'),
    );
  });

  it('rejects request retries above the limit of 7', () => {
    const config = makeAgentConfig({ maxRequestRetries: 8 });
    expect(validateAgentConfig(config)).toContain(
      'Request retries must be a whole number between 0 and 7.',
    );
  });
});

describe('timeout and token limits', () => {
  it('defaults the request timeout to 10 minutes', () => {
    expect(DEFAULT_REQUEST_TIMEOUT_MS).toBe(600_000);
    expect(createDefaultAgentConfig('white').requestTimeoutMs).toBe(600_000);
    expect(createDefaultAgentConfig('black').requestTimeoutMs).toBe(600_000);
  });

  it('allows timeouts from 10 minutes up to 60 minutes and rejects outside', () => {
    expect(MIN_REQUEST_TIMEOUT_MS).toBe(600_000);
    expect(MAX_REQUEST_TIMEOUT_MS).toBe(3_600_000);
    const base = { ...createDefaultAgentConfig('white'), apiKey: 'sk-test' };
    expect(validateAgentConfig({ ...base, requestTimeoutMs: 600_000 })).toEqual([]);
    expect(validateAgentConfig({ ...base, requestTimeoutMs: 3_600_000 })).toEqual([]);
    const below = validateAgentConfig({ ...base, requestTimeoutMs: 599_999 });
    expect(below.some((error) => error.includes('Request timeout'))).toBe(true);
    expect(below.some((error) => error.includes('600,000'))).toBe(true);
    const over = validateAgentConfig({ ...base, requestTimeoutMs: 3_600_001 });
    expect(over.some((error) => error.includes('Request timeout'))).toBe(true);
    expect(over.some((error) => error.includes('3,600,000'))).toBe(true);
  });

  it('allows max output tokens up to 1,000,000', () => {
    expect(MAX_OUTPUT_TOKENS_LIMIT).toBe(1_000_000);
    const base = { ...createDefaultAgentConfig('white'), apiKey: 'sk-test' };
    expect(validateAgentConfig({ ...base, maxOutputTokens: 1_000_000 })).toEqual([]);
    const errors = validateAgentConfig({ ...base, maxOutputTokens: 1_000_001 });
    expect(errors.some((error) => error.includes('Max output tokens'))).toBe(true);
  });
});

describe('context window', () => {
  it('defaults to unknown and offers presets up to 4M', () => {
    expect(createDefaultAgentConfig('white').contextWindowTokens).toBeNull();
    expect(MAX_CONTEXT_WINDOW_TOKENS).toBe(4_000_000);
    expect(CONTEXT_WINDOW_PRESETS.map((preset) => preset.tokens)).toEqual([
      128_000, 256_000, 512_000, 1_000_000, 2_000_000, 4_000_000,
    ]);
  });

  it('accepts 4M and rejects larger or fractional windows', () => {
    const base = { ...createDefaultAgentConfig('white'), apiKey: 'sk-test' };
    expect(validateAgentConfig({ ...base, contextWindowTokens: 4_000_000 })).toEqual([]);
    const over = validateAgentConfig({ ...base, contextWindowTokens: 4_000_001 });
    expect(over.some((error) => error.includes('Context window'))).toBe(true);
    const fractional = validateAgentConfig({ ...base, contextWindowTokens: 1_500.5 });
    expect(fractional.some((error) => error.includes('Context window'))).toBe(true);
  });
});

describe('resolveRetryOptions', () => {
  it('defaults every retry option on', () => {
    expect(resolveRetryOptions(makeAgentConfig({}))).toEqual({
      retryOnApiError: true,
      retryOnTimeout: true,
      retryOnMaxTurns: true,
    });
    expect(createDefaultAgentConfig('white').retryOnApiError).toBe(true);
    expect(createDefaultAgentConfig('white').retryOnTimeout).toBe(true);
    expect(createDefaultAgentConfig('white').retryOnMaxTurns).toBe(true);
  });

  it('respects explicit off values', () => {
    expect(
      resolveRetryOptions(
        makeAgentConfig({ retryOnApiError: false, retryOnTimeout: false, retryOnMaxTurns: false }),
      ),
    ).toEqual({ retryOnApiError: false, retryOnTimeout: false, retryOnMaxTurns: false });
  });
});

describe('modelRejectsTemperature', () => {
  it('detects OpenAI reasoning models that reject temperature', () => {
    expect(modelRejectsTemperature('o3-mini')).toBe(true);
    expect(modelRejectsTemperature('o4-mini')).toBe(true);
    expect(modelRejectsTemperature('gpt-5.1')).toBe(true);
    expect(modelRejectsTemperature('openai/gpt-5-mini')).toBe(true);
  });

  it('leaves chat models alone', () => {
    expect(modelRejectsTemperature('gpt-4o-mini')).toBe(false);
    expect(modelRejectsTemperature('claude-sonnet-4-5')).toBe(false);
    expect(modelRejectsTemperature('llama-3.3-70b-instruct')).toBe(false);
  });
});
