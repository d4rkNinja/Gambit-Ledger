import type {
  AgentConfig,
  AgentExecutionError,
  AgentExecutionRequest,
  AgentExecutionResult,
  AgentExecutor,
  AttemptFailureKind,
  MoveToolResponse,
  ObservedToolCall,
} from '@/types';
import { makeUsage } from './fixtures';

export interface RetryEvent {
  retryNumber: number;
  maxRetries: number;
  delayMs: number;
  status: number | null;
  message: string;
}

export type ScriptStep =
  | { kind: 'tool'; input: unknown }
  | { kind: 'tools'; inputs: unknown[] }
  | { kind: 'retry-tool'; input: unknown; retries?: RetryEvent[] }
  | { kind: 'error'; error: AttemptFailureKind; message?: string; input?: unknown }
  | { kind: 'missing-tool-call' }
  | { kind: 'hang' }
  | { kind: 'await-abort' };

export interface ExecutorEntry {
  request: AgentExecutionRequest;
  step: ScriptStep;
  responses: MoveToolResponse[];
  retriesCalled: RetryEvent[];
}

/**
 * Deterministic stand-in for the model runtime: each execute() call consumes the
 * next scripted step and drives the engine's real tool handler.
 */
export function createScriptedExecutorFactory(steps: ScriptStep[]): {
  factory: (config: AgentConfig) => AgentExecutor;
  entries: ExecutorEntry[];
} {
  let index = 0;
  const entries: ExecutorEntry[] = [];
  const factory = (_config: AgentConfig): AgentExecutor => ({
    async execute(request: AgentExecutionRequest): Promise<AgentExecutionResult> {
      const step = steps[index] ?? { kind: 'missing-tool-call' as const };
      index += 1;
      const entry: ExecutorEntry = { request, step, responses: [], retriesCalled: [] };
      entries.push(entry);

      const base = (): AgentExecutionResult => ({
        modelText: ['scripted model text'],
        finalOutput: null,
        usage: makeUsage({ inputTokens: 10, outputTokens: 5, totalTokens: 15, requests: 1 }),
        durationMs: 1,
        observedToolCalls: [] as ObservedToolCall[],
        error: null as AgentExecutionError | null,
      });

      const observe = (inputs: unknown[], result: AgentExecutionResult): AgentExecutionResult => {
        for (const input of inputs) {
          result.observedToolCalls.push({ name: 'make_chess_move', rawArguments: JSON.stringify(input) });
        }
        return result;
      };

      switch (step.kind) {
        case 'tool': {
          const result = base();
          entry.responses.push(await request.toolHandler(step.input));
          return observe([step.input], result);
        }
        case 'tools': {
          const result = base();
          for (const input of step.inputs) entry.responses.push(await request.toolHandler(input));
          return observe(step.inputs, result);
        }
        case 'retry-tool': {
          const events = step.retries ?? [
            { retryNumber: 1, maxRetries: 3, delayMs: 5, status: 429, message: 'rate limited' },
          ];
          for (const event of events) {
            entry.retriesCalled.push(event);
            request.onRetry?.(event);
          }
          const result = base();
          entry.responses.push(await request.toolHandler(step.input));
          return observe([step.input], result);
        }
        case 'error': {
          const result = base();
          if (step.input !== undefined) {
            entry.responses.push(await request.toolHandler(step.input));
            observe([step.input], result);
          }
          result.error = { kind: step.error, message: step.message ?? `scripted ${step.error}` };
          return result;
        }
        case 'hang':
          return new Promise<AgentExecutionResult>(() => {});
        case 'await-abort':
          return new Promise<AgentExecutionResult>((resolve) => {
            const finish = () =>
              resolve({ ...base(), error: { kind: 'aborted', message: 'The request was aborted.' } });
            if (request.signal.aborted) finish();
            else request.signal.addEventListener('abort', finish, { once: true });
          });
        case 'missing-tool-call':
        default: {
          const result = base();
          result.error = { kind: 'missing-tool-call', message: 'No move was submitted.' };
          return result;
        }
      }
    },
  });
  return { factory, entries };
}
