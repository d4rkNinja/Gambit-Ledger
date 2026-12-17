import { describe, expect, it } from 'vitest';
import { makeAgentConfig } from '@/test/fixtures';
import {
  createDefaultAgentConfig,
  DEFAULT_MAX_ILLEGAL_ATTEMPTS,
  DEFAULT_MAX_REQUEST_RETRIES,
  DEFAULT_TEMPERATURE,
  MAX_REQUEST_RETRIES_LIMIT,
  modelRejectsTemperature,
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
