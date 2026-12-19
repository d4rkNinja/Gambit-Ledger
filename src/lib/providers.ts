import type { AgentColor } from '@/types';

/**
 * Provider capability layer. The prompt builder stays provider-agnostic;
 * this module decides, per connection, which API the app talks to, whether
 * an explicit cache hint is documented for it, and where usage comes from.
 * Resolution is per agent (White and Black are independent).
 */

export type ProviderApi = 'chat-completions' | 'responses';
export type CacheHintKind = 'none' | 'x-session-id' | 'prompt-cache-key';
export type CacheMode = 'auto' | 'hint' | 'off';
export type ProviderPreset = 'auto' | 'subq' | 'openai' | 'custom';

export interface ProviderAdapter {
  id: 'subq' | 'openai' | 'custom';
  label: string;
  /** API this app would use against the endpoint. */
  api: ProviderApi;
  /** Documented explicit cache hint, or none (managed / unsupported). */
  cacheHint: CacheHintKind;
  /** Provider caches the shared prefix automatically without a hint. */
  managedCaching: boolean;
  /** Where cached-token usage is read from, when documented. */
  usageSource: 'chat-completions' | 'responses' | 'unknown';
}

interface ResolveInput {
  baseUrl: string;
  preset?: ProviderPreset;
  cacheMode?: CacheMode;
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** Exact trusted hostnames. Nothing here is inferred from the model name. */
const SUBQ_HOSTS = new Set(['api.subq.ai']);
const OPENAI_HOSTS = new Set(['api.openai.com']);

export function resolveProvider(input: ResolveInput): ProviderAdapter {
  const preset: ProviderPreset = input.preset ?? 'auto';
  const cacheMode: CacheMode = input.cacheMode ?? 'auto';
  const host = hostOf(input.baseUrl);

  let id: ProviderAdapter['id'];
  if (preset === 'subq' || preset === 'openai') {
    id = preset;
  } else if (preset === 'custom') {
    id = 'custom';
  } else if (SUBQ_HOSTS.has(host)) {
    id = 'subq';
  } else if (OPENAI_HOSTS.has(host)) {
    id = 'openai';
  } else {
    id = 'custom';
  }

  if (id === 'subq') {
    return {
      id: 'subq',
      label: 'SubQ',
      api: 'chat-completions',
      cacheHint: cacheMode === 'off' ? 'none' : 'x-session-id',
      managedCaching: true,
      usageSource: 'chat-completions',
    };
  }
  if (id === 'openai') {
    return {
      id: 'openai',
      label: 'OpenAI',
      api: 'chat-completions',
      cacheHint: 'none',
      managedCaching: true,
      usageSource: 'chat-completions',
    };
  }
  return {
    id: 'custom',
    label: 'Custom endpoint',
    api: 'chat-completions',
    cacheHint: 'none',
    managedCaching: false,
    usageSource: 'unknown',
  };
}

/** FNV-1a: short, stable, non-cryptographic hash for cache keys. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Stable, non-secret cache key: one per game, side, prompt protocol and
 * provider/model configuration. Never contains credentials or labels.
 */
export function cacheKeyFor(input: {
  benchmarkId: string;
  color: AgentColor;
  baseUrl: string;
  model: string;
  promptVersion: string;
}): string {
  const scope = [
    input.benchmarkId,
    input.color,
    hostOf(input.baseUrl),
    input.model.trim(),
    input.promptVersion,
  ].join('|');
  return `gambit-${fnv1a(scope)}`;
}

/** Outbound headers for the resolved adapter. Empty when no hint applies. */
export function cacheHintHeaders(
  adapter: ProviderAdapter,
  cacheKey: string | null,
): Record<string, string> {
  if (!cacheKey || adapter.cacheHint !== 'x-session-id') return {};
  return { 'x-session-id': cacheKey };
}

/** Read cached input tokens from a raw provider usage payload. */
export function readCachedInputTokens(rawUsage: Record<string, unknown> | null): number | null {
  if (!rawUsage) return null;
  const details =
    rawUsage.prompt_tokens_details && typeof rawUsage.prompt_tokens_details === 'object'
      ? (rawUsage.prompt_tokens_details as Record<string, unknown>)
      : rawUsage.input_tokens_details && typeof rawUsage.input_tokens_details === 'object'
        ? (rawUsage.input_tokens_details as Record<string, unknown>)
        : null;
  if (!details) return null;
  for (const key of ['cached_tokens', 'cache_read_input_tokens']) {
    const value = details[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

/**
 * True only for a pre-inference rejection of the optional cache hint itself.
 * Auth, quota, timeout and network failures never qualify.
 */
export function isUnsupportedHintError(error: { status?: number | null; message: string }): boolean {
  if (error.status !== 400 && error.status !== 422) return false;
  const message = error.message.toLowerCase();
  const namesHint = message.includes('x-session-id') || message.includes('prompt_cache_key');
  const saysUnsupported = ['unsupported', 'unknown', 'unrecognized', 'not supported', 'unexpected', 'invalid'].some((word) => message.includes(word));
  return namesHint && saysUnsupported;
}
