import type { AgentColor, AgentConfig, AgentSnapshot } from '@/types';

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export const DEFAULT_MAX_REQUEST_RETRIES = 7;
export const DEFAULT_RETRY_BACKOFF_MS = 800;

/** Tool/illegal-move attempts per turn for fresh agent configs. */
export const DEFAULT_MAX_ILLEGAL_ATTEMPTS = 7;

/** Hard ceilings enforced in validation and at runtime. */
export const MAX_REQUEST_RETRIES_LIMIT = 7;
export const MAX_ILLEGAL_ATTEMPTS_LIMIT = 20;

/**
 * Sampling temperature for fresh agent configs. Blank (null) lets the
 * provider pick, which for many chat models is near-deterministic — every
 * run repeats the same opening line. 0.7 gives real move variety while
 * staying coherent. OpenAI reasoning models (o-series / gpt-5) reject
 * temperature entirely; the runtime skips it for those automatically.
 */
export const DEFAULT_TEMPERATURE = 0.7;

export function createDefaultAgentConfig(color: AgentColor): AgentConfig {
  return {
    id: `${color}-agent`,
    label: color === 'white' ? 'White agent' : 'Black agent',
    model: 'gpt-5.1',
    baseUrl: DEFAULT_BASE_URL,
    apiKey: '',
    reasoningEffort: 'provider-default',
    maxOutputTokens: 4096,
    requestTimeoutMs: 120_000,
    maxIllegalAttempts: DEFAULT_MAX_ILLEGAL_ATTEMPTS,
    temperature: DEFAULT_TEMPERATURE,
    maxRequestRetries: DEFAULT_MAX_REQUEST_RETRIES,
    retryBackoffMs: DEFAULT_RETRY_BACKOFF_MS,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    cachedInputPricePerMillion: null,
  };
}

export function toAgentSnapshot(config: AgentConfig): AgentSnapshot {
  return {
    id: config.id,
    label: config.label,
    model: config.model,
    baseUrl: config.baseUrl,
    reasoningEffort: config.reasoningEffort,
    maxOutputTokens: config.maxOutputTokens,
    requestTimeoutMs: config.requestTimeoutMs,
    maxIllegalAttempts: config.maxIllegalAttempts,
    temperature: config.temperature,
    maxRequestRetries: config.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES,
    retryBackoffMs: config.retryBackoffMs ?? DEFAULT_RETRY_BACKOFF_MS,
    inputPricePerMillion: config.inputPricePerMillion,
    outputPricePerMillion: config.outputPricePerMillion,
    cachedInputPricePerMillion: config.cachedInputPricePerMillion,
  };
}

export function validateAgentConfig(config: AgentConfig): string[] {
  const errors: string[] = [];
  if (!config.label.trim()) errors.push('Agent label is required.');
  if (!config.model.trim()) errors.push('Model name is required.');
  try {
    const url = new URL(config.baseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) errors.push('Base URL must use http or https.');
  } catch {
    errors.push('Base URL must be a valid absolute URL.');
  }
  if (!config.apiKey.trim()) errors.push('API key is required to start.');
  if (config.maxOutputTokens < 64 || config.maxOutputTokens > 200_000) {
    errors.push('Max output tokens must be between 64 and 200,000.');
  }
  if (config.requestTimeoutMs < 1_000 || config.requestTimeoutMs > 600_000) {
    errors.push('Request timeout must be between 1,000 and 600,000 ms.');
  }
  if (config.maxIllegalAttempts < 1 || config.maxIllegalAttempts > MAX_ILLEGAL_ATTEMPTS_LIMIT) {
    errors.push(`Max illegal attempts must be between 1 and ${MAX_ILLEGAL_ATTEMPTS_LIMIT}.`);
  }
  if (config.temperature != null && (config.temperature < 0 || config.temperature > 2)) {
    errors.push('Temperature must be between 0 and 2, or blank for provider default.');
  }
  const retries = config.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES;
  if (!Number.isInteger(retries) || retries < 0 || retries > MAX_REQUEST_RETRIES_LIMIT) {
    errors.push(`Request retries must be a whole number between 0 and ${MAX_REQUEST_RETRIES_LIMIT}.`);
  }
  const backoff = config.retryBackoffMs ?? DEFAULT_RETRY_BACKOFF_MS;
  if (!Number.isFinite(backoff) || backoff < 0 || backoff > 30_000) {
    errors.push('Retry backoff base must be between 0 and 30,000 ms.');
  }
  for (const [label, value] of [
    ['Input price', config.inputPricePerMillion],
    ['Output price', config.outputPricePerMillion],
    ['Cached input price', config.cachedInputPricePerMillion],
  ] as const) {
    if (value != null && (value < 0 || !Number.isFinite(value))) errors.push(`${label} must be zero or greater.`);
  }
  return errors;
}

/**
 * OpenAI reasoning models (o1/o3/o4 class and the gpt-5 family) reject a
 * temperature parameter at the API level. Detected by model name so a
 * configured temperature is skipped instead of failing every request.
 */
export function modelRejectsTemperature(model: string): boolean {
  return /(^|[/._-])(o[134])($|[/._-])|gpt-5/i.test(model);
}

export function selfPlayAgent(base: AgentConfig, color: AgentColor): AgentConfig {
  return {
    ...base,
    id: `${color}-self-play-agent`,
    label: `${base.label} (${color === 'white' ? 'White' : 'Black'})`,
  };
}
