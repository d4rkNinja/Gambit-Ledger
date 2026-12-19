import {
  Agent,
  OpenAIChatCompletionsModel,
  run,
  setTracingDisabled,
  tool,
  type ModelSettings,
} from '@openai/agents';
import OpenAI from 'openai';
import { z } from 'zod';
import {
  DEFAULT_MAX_REQUEST_RETRIES,
  MAX_REQUEST_RETRIES_LIMIT,
  modelRejectsTemperature,
} from '@/lib/agents';
import { addUsage, EMPTY_USAGE } from '@/lib/metrics';
import {
  cacheHintHeaders,
  cacheKeyFor,
  isUnsupportedHintError,
  readCachedInputTokens,
  resolveProvider,
} from '@/lib/providers';
import { redactSecrets } from '@/lib/utils';
import { PROMPT_VERSION } from '@/types';
import type {
  AgentConfig,
  AgentExecutionError,
  AgentExecutionRequest,
  AgentExecutionResult,
  AgentExecutor,
  ClassifiableError,
  ObservedToolCall,
  TokenUsage,
} from '@/types';

// This benchmark never uploads traces. The Agents SDK browser shim keeps all execution local.
setTracingDisabled(true);

const moveParameters = z
  .object({
    from: z
      .string()
      .min(2)
      .max(2)
      .describe('Source square in standard coordinates, for example e2.'),
    to: z
      .string()
      .min(2)
      .max(2)
      .describe('Destination square in standard coordinates, for example e4.'),
    promotion: z
      .enum(['q', 'r', 'b', 'n'])
      .optional()
      .describe('Required when a pawn reaches the final rank. Choose q, r, b or n.'),
  })
  .strict();

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed || 'https://api.openai.com/v1';
}

function detailNumber(details: unknown, keys: string[]): number | null {
  if (!details) return null;
  const entries = Array.isArray(details) ? details : [details];
  let found = false;
  let total = 0;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    for (const key of keys) {
      const value = (entry as Record<string, unknown>)[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        found = true;
        total += value;
        break;
      }
    }
  }
  return found ? total : null;
}

function numberField(source: Record<string, unknown> | null, keys: string[]): number | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function rawUsageFromResponses(
  rawResponses: Array<{ rawUsage?: Record<string, unknown>; providerData?: Record<string, unknown> }>,
): Record<string, unknown> | null {
  for (const response of rawResponses) {
    const providerUsage = response.providerData?.usage;
    if (providerUsage && typeof providerUsage === 'object') {
      return providerUsage as Record<string, unknown>;
    }
    if (response.rawUsage && typeof response.rawUsage === 'object') {
      return response.rawUsage;
    }
  }
  return null;
}

function usageFromSdk(
  usage: {
    requests?: number;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    inputTokensDetails?: unknown;
    outputTokensDetails?: unknown;
  },
  rawUsage: Record<string, unknown> | null,
): TokenUsage {
  const sdkInput = typeof usage.inputTokens === 'number' ? usage.inputTokens : 0;
  const sdkOutput = typeof usage.outputTokens === 'number' ? usage.outputTokens : 0;
  const sdkTotal = typeof usage.totalTokens === 'number' ? usage.totalTokens : sdkInput + sdkOutput;
  const hasSdkNumbers = sdkInput > 0 || sdkOutput > 0 || sdkTotal > 0;
  const rawInput = numberField(rawUsage, ['prompt_tokens', 'input_tokens']);
  const rawOutput = numberField(rawUsage, ['completion_tokens', 'output_tokens']);
  const rawTotal = numberField(rawUsage, ['total_tokens']);
  const input = rawInput ?? (hasSdkNumbers ? sdkInput : null);
  const output = rawOutput ?? (hasSdkNumbers ? sdkOutput : null);
  const total = rawTotal ?? (hasSdkNumbers ? sdkTotal : null);
  const reasoningFromDetails = detailNumber(usage.outputTokensDetails, ['reasoning_tokens']);
  const cachedFromDetails = detailNumber(usage.inputTokensDetails, [
    'cached_tokens',
    'cache_read_input_tokens',
  ]);
  const reasoningDetails =
    rawUsage?.completion_tokens_details && typeof rawUsage.completion_tokens_details === 'object'
      ? (rawUsage.completion_tokens_details as Record<string, unknown>)
      : rawUsage?.output_tokens_details && typeof rawUsage.output_tokens_details === 'object'
        ? (rawUsage.output_tokens_details as Record<string, unknown>)
        : null;

  const requests = typeof usage.requests === 'number' && usage.requests > 0 ? usage.requests : rawUsage ? 1 : null;
  if (requests == null && input == null && output == null) return { ...EMPTY_USAGE };
  return {
    inputTokens: input,
    outputTokens: output,
    // The Chat Completions adapter coerces absent detail fields to zero. Without
    // the provider's raw usage we cannot distinguish "unsupported" from a real zero.
    reasoningTokens:
      numberField(reasoningDetails, ['reasoning_tokens']) ??
      (reasoningFromDetails != null && reasoningFromDetails > 0 ? reasoningFromDetails : null),
    // Chat Completions reports prompt_tokens_details.cached_tokens; a documented
    // zero is a real zero, while an absent field stays null (unknown, not 0).
    cachedInputTokens:
      readCachedInputTokens(rawUsage) ??
      (cachedFromDetails != null && cachedFromDetails > 0 ? cachedFromDetails : null),
    totalTokens: total,
    requests,
  };
}

interface RawItem {
  type?: string;
  name?: string;
  arguments?: string;
  content?: Array<{ type?: string; text?: string }>;
}

function extractModelData(rawResponses: Array<{ output?: unknown[] }>): {
  modelText: string[];
  observedToolCalls: ObservedToolCall[];
} {
  const modelText: string[] = [];
  const observedToolCalls: ObservedToolCall[] = [];
  for (const response of rawResponses) {
    for (const value of response.output ?? []) {
      if (!value || typeof value !== 'object') continue;
      const item = value as RawItem;
      if (item.type === 'function_call' && item.name) {
        observedToolCalls.push({
          name: item.name,
          rawArguments: item.arguments ?? '',
        });
      }
      if (Array.isArray(item.content)) {
        for (const content of item.content) {
          if (content?.type === 'output_text' && typeof content.text === 'string') {
            modelText.push(content.text);
          }
        }
      }
    }
  }
  return { modelText, observedToolCalls };
}

const RETRYABLE_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

/**
 * Agents SDK turn budget for one attempt. The SDK fails the run with
 * "Max turns (N) exceeded" when the model loops (e.g. re-calls the tool or
 * keeps reasoning) instead of finishing. 7 gives the model up to 7 retries
 * to recover before the engine counts a failed attempt; the engine still
 * stops the turn after maxIllegalAttempts failed attempts.
 */
export const AGENT_MAX_TURNS = 7;

/** Clamp a configured request-retry count into [0, MAX_REQUEST_RETRIES_LIMIT]. */
export function resolveMaxRequestRetries(configured: number | undefined): number {
  const value = Math.trunc(configured ?? DEFAULT_MAX_REQUEST_RETRIES);
  if (!Number.isFinite(value)) return DEFAULT_MAX_REQUEST_RETRIES;
  return Math.max(0, Math.min(MAX_REQUEST_RETRIES_LIMIT, value));
}

/** True when a classified failure is transient and worth re-sending the same request. */
export function isRetryableExecutionError(error: ClassifiableError): boolean {
  if (error.kind === 'network') return true;
  // 'api' accepted as an alias for the classifier's 'api-error' kind.
  // 'output-truncated' is deliberately not retryable here: the engine retries
  // it with a larger max output budget instead of re-sending the same request.
  if (error.kind !== 'api-error' && error.kind !== 'api') return false;
  return error.status != null && RETRYABLE_STATUSES.has(error.status);
}

/** Parse a Retry-After header value (delay-seconds or HTTP-date) into ms; null when unusable. */
export function parseRetryAfterMs(value: string | null, now: number = Date.now()): number | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : null;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isNaN(dateMs)) return null;
  return Math.max(0, dateMs - now);
}

/**
 * Backoff before retry number `attempt` (1-based): Retry-After wins (capped 30s);
 * otherwise exponential from baseMs (capped 8s) plus up to 250ms of jitter.
 */
export function retryDelayMs(
  attempt: number,
  retryAfterMs: number | null,
  baseMs: number,
  random: () => number = Math.random,
): number {
  if (retryAfterMs != null) return Math.min(retryAfterMs, 30_000);
  const exponent = Math.max(0, attempt - 1);
  const exponential = Math.min(baseMs * 2 ** exponent, 8_000);
  const jitter = Math.floor(Math.max(0, Math.min(1, random())) * 250);
  return Math.round(exponential + jitter);
}

function httpStatusOf(error: unknown): number | null {
  if (error != null && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isFinite(status)) return status;
  }
  if (error instanceof Error) {
    const match = error.message.match(/\b(4\d\d|5\d\d)\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

function errorHeadersOf(error: unknown): Record<string, string> | null {
  if (error != null && typeof error === 'object' && 'headers' in error) {
    const headers = (error as { headers?: unknown }).headers;
    if (headers instanceof Headers) {
      const out: Record<string, string> = {};
      headers.forEach((value, key) => {
        out[key] = value;
      });
      return out;
    }
    if (headers != null && typeof headers === 'object') {
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
        if (typeof value === 'string') out[key.toLowerCase()] = value;
      }
      return out;
    }
  }
  if (error instanceof Response) {
    const out: Record<string, string> = {};
    error.headers.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  return null;
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof Error) {
    if (error.name === 'APIConnectionError') return true;
    if (/failed to fetch|networkerror|network error|load failed/i.test(error.message)) return true;
  }
  return false;
}

function classifyError(error: unknown, signal: AbortSignal, secrets: string[] = []): AgentExecutionError {
  if (signal.aborted) {
    const reason = signal.reason;
    if (reason === 'timeout') {
      return { kind: 'timeout', message: 'The model request exceeded the configured timeout.' };
    }
    return { kind: 'aborted', message: 'The model request was cancelled.' };
  }
  const message = error instanceof Error ? error.message : String(error);
  const safeMessage = redactSecrets(message, secrets);
  if (/abort/i.test(message) || (error instanceof Error && error.name === 'AbortError')) {
    return { kind: 'aborted', message: 'The model request was cancelled.' };
  }
  if (
    (error instanceof Error && error.name === 'APIConnectionTimeoutError') ||
    /timed out|timeout/i.test(message)
  ) {
    return { kind: 'timeout', message: 'The model request timed out.' };
  }
  if (message.toLowerCase().includes('max turns') && message.toLowerCase().includes('exceeded')) {
    return {
      // Dedicated kind so the engine can apply the retryOnMaxTurns option.
      kind: 'max-turns',
      message: `Model exceeded the turn limit (${AGENT_MAX_TURNS}) without submitting a move: ${safeMessage}`,
      status: null,
    };
  }
  if (/finish_reason\s*=\s*['"]?length/i.test(message) && /no assistant text|produced no assistant/i.test(message)) {
    // The model spent its entire output budget (reasoning tokens included)
    // without emitting text or a tool call. Re-sending the same request at the
    // same cap cannot help; the engine retries with a larger budget instead.
    return {
      kind: 'output-truncated',
      message:
        'The model exhausted its output token budget (finish_reason=length) before producing any text or a move. Raise max output tokens or lower reasoning effort.',
      status: null,
    };
  }
  if (/context_length_exceeded|maximum context length|context window|too many tokens/i.test(message)) {
    return {
      kind: 'context-overflow',
      message: `The model context window was exhausted: ${safeMessage}`,
    };
  }
  const status = httpStatusOf(error);
  if (isNetworkFailure(error)) {
    return {
      kind: 'network',
      message:
        'Network request failed. The API endpoint may be unreachable or may block browser requests with CORS. Verify the base URL and provider CORS policy.',
      status,
    };
  }
  if (/cors/i.test(message)) {
    return {
      kind: 'api-error',
      message:
        'Network request failed. The API endpoint may be unreachable or may block browser requests with CORS. Verify the base URL and provider CORS policy.',
      status,
    };
  }
  const statusNote = status != null ? ` (HTTP ${status})` : '';
  return { kind: 'api-error', message: `Model request failed${statusNote}: ${safeMessage}`, status };
}

function waitForRetry(ms: number, signal: AbortSignal): Promise<'waited' | 'aborted'> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve('aborted');
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve('waited');
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve('aborted');
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function finalOutputString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export interface ExecutorDeps {
  /** Injectable in tests to inspect what the SDK actually sends. */
  fetch?: typeof fetch;
}

// Remembered per connection+model for this session after a provider rejects
// the optional cache hint. Never shared across different configurations.
const hintFallbackScopes = new Set<string>();

function hintScope(baseUrl: string, model: string): string {
  return normalizeBaseUrl(baseUrl) + '|' + model.trim();
}

/** Test hook: forget session-level hint fallbacks. */
export function resetHintFallbacks(): void {
  hintFallbackScopes.clear();
}

export function hasHintFallback(baseUrl: string, model: string): boolean {
  return hintFallbackScopes.has(hintScope(baseUrl, model));
}

export class OpenAIAgentExecutor implements AgentExecutor {
  private readonly deps: ExecutorDeps;

  constructor(deps: ExecutorDeps = {}) {
    this.deps = deps;
  }

  async execute(request: AgentExecutionRequest): Promise<AgentExecutionResult> {
    const startedAt = performance.now();
    const observedToolCalls: ObservedToolCall[] = [];
    let toolHandlerInvocations = 0;
    const config: AgentConfig = request.config;

    if (!config.apiKey.trim()) {
      return {
        modelText: [],
        finalOutput: null,
        usage: { ...EMPTY_USAGE },
        durationMs: 0,
        observedToolCalls,
        error: { kind: 'api-error', message: 'No API key is configured for this agent.' },
      };
    }
    if (!config.model.trim()) {
      return {
        modelText: [],
        finalOutput: null,
        usage: { ...EMPTY_USAGE },
        durationMs: 0,
        observedToolCalls,
        error: { kind: 'api-error', message: 'No model name is configured for this agent.' },
      };
    }

    // Per-side provider capabilities: resolved independently for White and Black.
    const adapter = resolveProvider({
      baseUrl: config.baseUrl,
      preset: config.providerPreset,
      cacheMode: config.cacheMode,
    });
    // One stable key per game, side, prompt protocol and provider/model scope.
    const cacheKey = cacheKeyFor({
      benchmarkId: request.context.gameId,
      color: request.color,
      baseUrl: config.baseUrl,
      model: config.model,
      promptVersion: PROMPT_VERSION,
    });
    const scope = hintScope(config.baseUrl, config.model);
    let hintEnabled = adapter.cacheHint !== 'none' && !hintFallbackScopes.has(scope);
    let hintFallbackUsed = false;
    let cacheHintSent = false;

    const moveTool = tool({
      name: 'make_chess_move',
      description:
        'Submit exactly one chess move for the current turn. Use standard squares such as e2 to e4. Include promotion only when a pawn reaches the final rank. After a successful response, do not call this tool again.',
      parameters: moveParameters,
      strict: true,
      execute: async (input) => {
        toolHandlerInvocations += 1;
        const response = await request.toolHandler(input);
        return JSON.stringify(response);
      },
    });

    const modelSettings: ModelSettings = {
      maxTokens: config.maxOutputTokens,
      toolChoice: 'auto',
      parallelToolCalls: false,
    };
    // Temperature gives real sampling variety (blank = provider default,
    // often near-deterministic, so every run repeats the same opening).
    // Reasoning models reject the parameter, so skip it for them.
    if (config.temperature != null && !modelRejectsTemperature(config.model)) {
      modelSettings.temperature = config.temperature;
    }
    if (config.reasoningEffort !== 'provider-default') {
      modelSettings.reasoning = { effort: config.reasoningEffort };
    }

    // Built lazily so a rejected cache hint can be dropped and the request
    // rebuilt once without it (same conversation, same tools).
    const buildAgent = () => {
      const hintHeaders = hintEnabled ? cacheHintHeaders(adapter, cacheKey) : {};
      cacheHintSent = Object.keys(hintHeaders).length > 0;
      const client = new OpenAI({
        apiKey: config.apiKey,
        baseURL: normalizeBaseUrl(config.baseUrl),
        dangerouslyAllowBrowser: true,
        maxRetries: 0,
        // The engine owns cancellation and fires first, so timeout reasons stay unambiguous.
        timeout: config.requestTimeoutMs + 5_000,
        ...(Object.keys(hintHeaders).length ? { defaultHeaders: hintHeaders } : {}),
        ...(this.deps.fetch ? { fetch: this.deps.fetch } : {}),
      });
      const model = new OpenAIChatCompletionsModel(client, config.model);
      return new Agent({
        name: `${request.color === 'white' ? 'White' : 'Black'} chess agent`,
        instructions: request.systemPrompt,
        model,
        tools: [moveTool],
        toolUseBehavior: { stopAtToolNames: ['make_chess_move'] },
        modelSettings,
      });
    };
    let agent = buildAgent();

    // Retry loop: transient provider failures (rate limits, 5xx, network blips) re-send the
    // SAME conversation. Only safe before any tool call ran - once the tool handler executed,
    // the model may already hold a move decision, so failures surface to the engine instead.
    const maxRetries = resolveMaxRequestRetries(config.maxRequestRetries);
    const backoffBase = Math.max(0, config.retryBackoffMs ?? 800);
    let aggregatedUsage: TokenUsage = { ...EMPTY_USAGE };
    let lastModelText: string[] = [];

    let retryNumber = 0;
    for (;;) {
      try {
        const result = await run(agent, request.turnPrompt, {
          maxTurns: AGENT_MAX_TURNS,
          signal: request.signal,
        });
        const extracted = extractModelData(result.rawResponses);
        observedToolCalls.push(...extracted.observedToolCalls);
        lastModelText = extracted.modelText;
        const usage = usageFromSdk(result.state.usage, rawUsageFromResponses(result.rawResponses));
        aggregatedUsage = addUsage(aggregatedUsage, usage);
        const durationMs = performance.now() - startedAt;

        let error: AgentExecutionError | null = null;
        if (observedToolCalls.length > toolHandlerInvocations) {
          error = {
            kind: 'invalid-arguments',
            message: 'The model produced a tool call whose arguments could not be executed.',
          };
        } else if (observedToolCalls.length === 0) {
          error = {
            kind: 'missing-tool-call',
            message: 'The model finished without calling make_chess_move.',
          };
        }

        return {
          modelText: lastModelText,
          finalOutput: finalOutputString(result.finalOutput),
          usage: aggregatedUsage,
          durationMs,
          observedToolCalls,
          error,
          cacheHint: { sent: cacheHintSent, kind: adapter.cacheHint },
        };
      } catch (caught) {
        const classified = classifyError(caught, request.signal, [config.apiKey]);
        // A provider that explicitly rejects the optional cache hint gets ONE
        // retry without it; the fallback is remembered for this connection+model.
        // Auth, quota, timeout and network failures never take this path.
        if (hintEnabled && !hintFallbackUsed && isUnsupportedHintError(classified)) {
          hintFallbackUsed = true;
          hintEnabled = false;
          hintFallbackScopes.add(scope);
          agent = buildAgent();
          continue;
        }
        const mayRetry =
          retryNumber < maxRetries &&
          toolHandlerInvocations === 0 &&
          observedToolCalls.length === 0 &&
          isRetryableExecutionError(classified);
        if (!mayRetry) {
          return {
            modelText: lastModelText,
            finalOutput: null,
            usage: aggregatedUsage,
            durationMs: performance.now() - startedAt,
            observedToolCalls,
            error: classified,
            cacheHint: { sent: cacheHintSent, kind: adapter.cacheHint },
          };
        }
        const headers = errorHeadersOf(caught);
        const delayMs = retryDelayMs(
          retryNumber + 1,
          parseRetryAfterMs(headers?.['retry-after'] ?? null),
          backoffBase,
        );
        request.onRetry?.({
          retryNumber: retryNumber + 1,
          maxRetries,
          delayMs,
          status: classified.status ?? null,
          message: classified.message,
        });
        retryNumber += 1;
        const waited = await waitForRetry(delayMs, request.signal);
        if (waited === 'aborted') {
          return {
            modelText: lastModelText,
            finalOutput: null,
            usage: aggregatedUsage,
            durationMs: performance.now() - startedAt,
            observedToolCalls,
            error: classifyError(caught, request.signal, [config.apiKey]),
            cacheHint: { sent: cacheHintSent, kind: adapter.cacheHint },
          };
        }
      }
    }
  }
}

export interface ConnectionProbeResult {
  ok: boolean;
  message: string;
}

export async function probeApiConnection(config: AgentConfig): Promise<ConnectionProbeResult> {
  if (!config.apiKey.trim()) return { ok: false, message: 'Enter an API key first.' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.requestTimeoutMs, 15_000));
  try {
    const response = await fetch(`${normalizeBaseUrl(config.baseUrl)}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: `Endpoint reachable, but credentials were rejected (HTTP ${response.status}).` };
    }
    if (response.ok) {
      return { ok: true, message: 'Endpoint reachable and credentials accepted.' };
    }
    return {
      ok: true,
      message: `Endpoint reachable (HTTP ${response.status}). The provider may not expose /models; a chat request can still work.`,
    };
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, message: 'Connection probe timed out.' };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: `Browser request failed. Check the URL, network and CORS policy. ${redactSecrets(message, [config.apiKey])}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
