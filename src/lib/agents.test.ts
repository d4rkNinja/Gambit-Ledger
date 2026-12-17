import { describe, expect, it } from 'vitest';
import {
  createDefaultAgentConfig,
  DEFAULT_TEMPERATURE,
  modelRejectsTemperature,
} from './agents';

describe('createDefaultAgentConfig', () => {
  it('defaults temperature so runs vary instead of repeating one line', () => {
    expect(createDefaultAgentConfig('white').temperature).toBe(DEFAULT_TEMPERATURE);
    expect(createDefaultAgentConfig('black').temperature).toBe(DEFAULT_TEMPERATURE);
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
