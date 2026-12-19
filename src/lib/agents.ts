import type { AgentColor, AgentConfig, AgentSnapshot } from '@/types';

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export const DEFAULT_MAX_REQUEST_RETRIES = 7;
export const DEFAULT_RETRY_BACKOFF_MS = 800;

/** Tool/illegal-move attempts per turn for fresh agent configs. */
export const DEFAULT_MAX_ILLEGAL_ATTEMPTS = 7;

/** Hard ceilings enforced in validation and at runtime. */
export const MAX_REQUEST_RETRIES_LIMIT = 7;
export const MAX_ILLEGAL_ATTEMPTS_LIMIT = 20;

/** Per-request timeout: minimum and default 10 minutes, 60-minute ceiling. */
export const MIN_REQUEST_TIMEOUT_MS = 600_000;
export const DEFAULT_REQUEST_TIMEOUT_MS = MIN_REQUEST_TIMEOUT_MS;
export const MAX_REQUEST_TIMEOUT_MS = 3_600_000;

/** Max output tokens ceiling (per request). */
export const MAX_OUTPUT_TOKENS_LIMIT = 1_000_000;

/**
 * Context-window presets (tokens) offered in the config dialogs, up to 4M
 * for very large-window models. Custom values are also accepted up to
 * MAX_CONTEXT_WINDOW_TOKENS. The engine uses the window to trim old
 * positions out of the prompt so long games fit.
 */
export const CONTEXT_WINDOW_PRESETS = [
  { label: '128K', tokens: 128_000 },
  { label: '256K', tokens: 256_000 },
  { label: '512K', tokens: 512_000 },
  { label: '1M', tokens: 1_000_000 },
  { label: '2M', tokens: 2_000_000 },
  { label: '4M', tokens: 4_000_000 },
] as const;
export const MAX_CONTEXT_WINDOW_TOKENS = 4_000_000;
/** Fraction of the window reserved for instructions + the model's reply. */
export const CONTEXT_RESERVE_FRACTION = 0.15;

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
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    maxIllegalAttempts: DEFAULT_MAX_ILLEGAL_ATTEMPTS,
    temperature: DEFAULT_TEMPERATURE,
    contextWindowTokens: null,
    providerPreset: 'auto',
    cacheMode: 'auto',
    maxRequestRetries: DEFAULT_MAX_REQUEST_RETRIES,
    retryBackoffMs: DEFAULT_RETRY_BACKOFF_MS,
    retryOnApiError: true,
    retryOnTimeout: true,
    retryOnMaxTurns: true,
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
    contextWindowTokens: config.contextWindowTokens ?? null,
    providerPreset: config.providerPreset ?? 'auto',
    cacheMode: config.cacheMode ?? 'auto',
    maxRequestRetries: config.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES,
    retryBackoffMs: config.retryBackoffMs ?? DEFAULT_RETRY_BACKOFF_MS,
    retryOnApiError: config.retryOnApiError ?? true,
    retryOnTimeout: config.retryOnTimeout ?? true,
    retryOnMaxTurns: config.retryOnMaxTurns ?? true,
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
  if (config.maxOutputTokens < 64 || config.maxOutputTokens > MAX_OUTPUT_TOKENS_LIMIT) {
    errors.push(`Max output tokens must be between 64 and ${MAX_OUTPUT_TOKENS_LIMIT.toLocaleString('en-US')}.`);
  }
  if (config.requestTimeoutMs < MIN_REQUEST_TIMEOUT_MS || config.requestTimeoutMs > MAX_REQUEST_TIMEOUT_MS) {
    errors.push(
      `Request timeout must be between ${MIN_REQUEST_TIMEOUT_MS.toLocaleString('en-US')} ms (10 minutes) and ${MAX_REQUEST_TIMEOUT_MS.toLocaleString('en-US')} ms (60 minutes).`,
    );
  }
  if (config.contextWindowTokens != null) {
    const window = config.contextWindowTokens;
    if (!Number.isInteger(window) || window < 1_000 || window > MAX_CONTEXT_WINDOW_TOKENS) {
      errors.push(
        `Context window must be a whole number between 1,000 and ${MAX_CONTEXT_WINDOW_TOKENS.toLocaleString('en-US')} tokens, or blank.`,
      );
    }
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
 * Plain substring checks on the lowercased, separator-normalised name.
 */
export function modelRejectsTemperature(model: string): boolean {
  const name = model.toLowerCase().replace(/[^a-z0-9]/g, '/');
  if (name.includes('gpt/5') || name.includes('gpt5')) return true;
  // o-series: a standalone "o1"/"o3"/"o4" token (path segment or the whole
  // name), e.g. "o3mini", "openai/o4mini", "o1preview".
  const segments = name.split('/');
  return segments.some(
    (segment) =>
      segment === 'o1' ||
      segment === 'o3' ||
      segment === 'o4' ||
      segment.startsWith('o1') ||
      segment.startsWith('o3') ||
      segment.startsWith('o4'),
  );
}

/** Retry toggles resolved with their defaults (all on). */
export function resolveRetryOptions(config: AgentConfig): {
  retryOnApiError: boolean;
  retryOnTimeout: boolean;
  retryOnMaxTurns: boolean;
} {
  return {
    retryOnApiError: config.retryOnApiError ?? true,
    retryOnTimeout: config.retryOnTimeout ?? true,
    retryOnMaxTurns: config.retryOnMaxTurns ?? true,
  };
}

export function selfPlayAgent(base: AgentConfig, color: AgentColor): AgentConfig {
  return {
    ...base,
    id: `${color}-self-play-agent`,
    label: `${base.label} (${color === 'white' ? 'White' : 'Black'})`,
  };
}
