import { MAX_OUTPUT_TOKENS_LIMIT, resolveRetryOptions } from '@/lib/agents';
import { ChessSession, humanReadableBoard, parseFen } from '@/lib/chess';
import { addUsage, computeAgentMetrics, EMPTY_USAGE, normalizeUsage } from '@/lib/metrics';
import { buildSystemPrompt, buildTurnPrompt, moveFeedback } from '@/lib/prompt';
import { redactSecrets } from '@/lib/utils';
import {
  PROMPT_VERSION,
  PROTOCOL_VERSION,
  type AgentColor,
  type AgentConfig,
  type AgentExecutionRequest,
  type AgentExecutionResult,
  type AgentExecutor,
  type AgentMetrics,
  type AgentTurnContext,
  type BenchmarkOutcome,
  type BenchmarkRecord,
  type BenchmarkSnapshot,
  type EngineConfig,
  type ExecutionLog,
  type LogKind,
  type MoveRecord,
  type MoveToolFailure,
  type MoveToolInput,
  type MoveToolResponse,
  type MoveToolState,
  type RejectedMoveSummary,
  type TerminationReason,
  type TurnAttempt,
  type TurnRecord,
} from '@/types';

export type ExecutorFactory = (config: AgentConfig) => AgentExecutor;

export interface BenchmarkEngineOptions extends EngineConfig {
  executorFactory: ExecutorFactory;
  onSnapshot?: (snapshot: BenchmarkSnapshot) => void;
}

const GENERIC_REJECTION: MoveToolResponse = { valid: false, message: 'Illegal move. Try again.' };

function now(): number {
  return Date.now();
}

function uid(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}-${random}`;
}

function opposite(color: AgentColor): AgentColor {
  return color === 'white' ? 'black' : 'white';
}

function safeArgs(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { value: input };
  return { ...(input as Record<string, unknown>) };
}

function fingerprint(input: MoveToolInput | null, raw: unknown): string {
  if (input) return `${input.from}${input.to}${input.promotion ?? ''}`;
  try {
    return JSON.stringify(raw);
  } catch {
    return String(raw);
  }
}

export function parseMoveInput(input: unknown): MoveToolInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.some((key) => !['from', 'to', 'promotion'].includes(key))) return null;
  if (typeof record.from !== 'string' || typeof record.to !== 'string') return null;
  if (!/^[a-h][1-8]$/.test(record.from) || !/^[a-h][1-8]$/.test(record.to)) return null;
  if (record.promotion != null) {
    if (typeof record.promotion !== 'string' || !['q', 'r', 'b', 'n'].includes(record.promotion)) {
      return null;
    }
  }
  return {
    from: record.from,
    to: record.to,
    ...(record.promotion ? { promotion: record.promotion as MoveToolInput['promotion'] } : {}),
  };
}

function agentSnapshot(config: AgentConfig) {
  const { apiKey: _apiKey, ...snapshot } = config;
  return snapshot;
}

/**
 * Rough token estimate (~4 chars/token). Estimation only needs to be
 * conservative enough to keep prompts inside the configured window.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Explain a context-window overflow instead of silently changing the game.
 * The prompt is never truncated: when the window cannot fit the rendered
 * prompt plus the reply budget, the caller surfaces this warning and still
 * sends the prompt unchanged. SubQ's window counts input AND output, hence
 * maxOutput.
 */
export function contextBudgetWarning(
  promptText: string,
  contextWindowTokens: number | null | undefined,
  maxOutputTokens: number,
): string | null {
  if (contextWindowTokens == null || contextWindowTokens <= 0) return null;
  const estimated = estimateTokens(promptText);
  const budget = contextWindowTokens - Math.max(0, maxOutputTokens);
  if (estimated <= budget) return null;
  return `the prompt (~${estimated} tokens) plus max output (${maxOutputTokens}) exceeds the configured ${contextWindowTokens}-token context window. The prompt is still sent unchanged; the provider may reject this request.`;
}

function settleWithTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

function abortResult(kind: 'timeout' | 'aborted'): AgentExecutionResult {
  return {
    modelText: [],
    finalOutput: null,
    usage: { ...EMPTY_USAGE },
    durationMs: 0,
    observedToolCalls: [],
    error: {
      kind,
      message: kind === 'timeout' ? 'The model request timed out.' : 'The model request was cancelled.',
    },
  };
}

export class BenchmarkEngine {
  private readonly config: BenchmarkEngineOptions;
  private readonly executorFactory: ExecutorFactory;
  private readonly onSnapshot?: (snapshot: BenchmarkSnapshot) => void;
  private readonly sensitiveValues: string[];
  private session: ChessSession;
  private status: BenchmarkSnapshot['status'] = 'idle';
  private pauseRequested = false;
  private stepMode = false;
  private loopActive = false;
  private stopRequested = false;
  private turnInFlight = false;
  private abortController: AbortController | null = null;
  private resumeWaiters: Array<() => void> = [];
  private completionWaiters: Array<() => void> = [];
  private turns: TurnRecord[] = [];
  private logs: ExecutionLog[] = [];
  private outcome: BenchmarkOutcome | null = null;
  private record: BenchmarkRecord | null = null;
  private startedAt: number | null = null;
  private endedAt: number | null = null;
  private error: string | null = null;
  private currentTurnId: string | null = null;
  private rejectedFingerprints = new Map<string, Set<string>>();
  // Minted once per run so every game gets a distinct prompt signature.
  private readonly runSignature: string = uid('run');

  constructor(options: BenchmarkEngineOptions) {
    this.config = options;
    this.executorFactory = options.executorFactory;
    this.onSnapshot = options.onSnapshot;
    this.sensitiveValues = [options.agents.white.apiKey, options.agents.black.apiKey].filter(Boolean);
    this.session = new ChessSession(options.initialFen);
    this.emit();
  }

  getSnapshot(): BenchmarkSnapshot {
    return {
      benchmarkId: this.config.benchmarkId,
      status: this.status,
      pauseRequested: this.pauseRequested,
      mode: this.config.mode,
      initialFen: this.session.initialFen,
      agents: {
        white: agentSnapshot(this.config.agents.white),
        black: agentSnapshot(this.config.agents.black),
      },
      currentState: this.session.state,
      stateHistory: [...this.session.stateHistory],
      moves: [...this.session.moves],
      turns: this.turns.map((turn) => ({
        ...turn,
        attempts: turn.attempts.map((attempt) => ({
          ...attempt,
          toolCallOutcomes: [...(attempt.toolCallOutcomes ?? [])],
        })),
      })),
      logs: [...this.logs],
      outcome: this.outcome,
      currentTurnId: this.currentTurnId,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      error: this.error,
      record: this.record,
    };
  }

  waitForCompletion(): Promise<void> {
    if (this.outcome) return Promise.resolve();
    return new Promise((resolve) => this.completionWaiters.push(resolve));
  }

  start(): void {
    if (this.outcome || this.loopActive) return;
    if (this.status === 'paused') {
      this.resume();
      return;
    }
    this.startedAt ??= now();
    this.abortController ??= new AbortController();
    this.status = 'running';
    this.addLog(null, 'system', 'Benchmark started', `${this.config.mode} · ${this.session.initialFen}`);
    this.ensureLoop();
    this.emit();
  }

  pause(): void {
    if (this.outcome || this.status !== 'running') return;
    this.pauseRequested = true;
    this.stepMode = false;
    this.addLog(null, 'system', 'Pause requested', 'The in-flight turn will finish before the loop pauses.');
    this.emit();
  }

  resume(): void {
    if (this.outcome) return;
    this.pauseRequested = false;
    this.stepMode = false;
    this.status = 'running';
    this.wake();
    this.ensureLoop();
    this.emit();
  }

  step(): void {
    if (this.outcome) return;
    if (this.status === 'paused') {
      this.pauseRequested = false;
      this.stepMode = true;
      this.status = 'running';
      this.addLog(null, 'system', 'Single turn requested', undefined);
      this.wake();
      this.ensureLoop();
      this.emit();
      return;
    }
    if (this.status === 'idle') {
      this.startedAt ??= now();
      this.abortController ??= new AbortController();
      this.pauseRequested = false;
      this.stepMode = true;
      this.status = 'running';
      this.addLog(null, 'system', 'Single turn requested', undefined);
      this.ensureLoop();
      this.emit();
    }
  }

  stop(): void {
    if (this.outcome) return;
    this.stopRequested = true;
    this.pauseRequested = false;
    this.stepMode = false;
    this.abortController?.abort('stopped');
    this.wake();
    if (!this.turnInFlight) {
      this.finalize({
        kind: 'aborted',
        result: 'aborted',
        winner: null,
        reason: 'user-stopped',
        detail: 'The benchmark was stopped by the user.',
      });
    }
    this.emit();
  }

  private ensureLoop(): void {
    if (this.loopActive || this.outcome) return;
    this.loopActive = true;
    void this.loop().finally(() => {
      this.loopActive = false;
      if (!this.outcome && !this.stopRequested && !this.pauseRequested && this.status === 'running') {
        this.ensureLoop();
      }
    });
  }

  private async loop(): Promise<void> {
    while (!this.outcome) {
      if (this.stopRequested) {
        if (!this.turnInFlight) {
          this.finalize({
            kind: 'aborted',
            result: 'aborted',
            winner: null,
            reason: 'user-stopped',
            detail: 'The benchmark was stopped by the user.',
          });
        }
        break;
      }
      if (this.pauseRequested) {
        this.status = 'paused';
        this.emit();
        await this.waitForResume();
        continue;
      }
      this.status = 'running';
      this.emit();
      if (this.checkPositionLimits()) break;
      await this.playTurn();
      if (this.outcome) break;
      if (this.stepMode) {
        this.stepMode = false;
        this.pauseRequested = true;
      }
    }
    if (!this.outcome) {
      this.status = this.pauseRequested ? 'paused' : this.status;
      this.emit();
    }
  }

  private waitForResume(): Promise<void> {
    if (!this.pauseRequested) return Promise.resolve();
    return new Promise((resolve) => this.resumeWaiters.push(resolve));
  }

  private wake(): void {
    const waiters = this.resumeWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  private checkPositionLimits(): boolean {
    const chessOutcome = this.session.detectOutcome();
    if (chessOutcome) {
      this.finalize(chessOutcome);
      return true;
    }
    if (this.session.ply >= this.config.settings.maxPly) {
      this.finalize({
        kind: 'benchmark',
        result: 'unfinished',
        winner: null,
        reason: 'max-ply',
        detail: `The configured maximum of ${this.config.settings.maxPly} plies was reached.`,
      });
      return true;
    }
    return false;
  }

  private async playTurn(): Promise<void> {
    const color = this.session.turn;
    const config = this.config.agents[color];
    // Per-turn copy: an output-length truncation raises the cap on retry
    // without mutating the configured agent for the rest of the game.
    let attemptConfig = config;
    const turnId = uid('turn');
    const context: AgentTurnContext = {
      gameId: this.config.benchmarkId,
      turnId,
      runSignature: this.runSignature,
      assignedColor: color,
      currentState: this.session.state,
      stateHistory: [...this.session.stateHistory],
      moveHistory: [...this.session.moveHistory],
      contextWarning: null,
    };
    const systemPrompt = buildSystemPrompt(color);
    const contextWarning = contextBudgetWarning(
      `${systemPrompt}\n\n${buildTurnPrompt(color, context)}`,
      config.contextWindowTokens,
      config.maxOutputTokens,
    );
    context.contextWarning = contextWarning;
    if (contextWarning) {
      this.addLog(color, 'system', 'Context window warning', contextWarning, null, null, turnId);
    }
    const turn: TurnRecord = {
      id: turnId,
      benchmarkId: this.config.benchmarkId,
      plyAtStart: this.session.ply,
      turnNumber: parseFen(context.currentState.fen).fullmoveNumber,
      color,
      status: 'pending',
      startedAt: now(),
      finishedAt: null,
      latencyMs: null,
      timeToFirstToolCallMs: null,
      systemPrompt,
      turnPrompt: buildTurnPrompt(color, context),
      context,
      attempts: [],
      usage: { ...EMPTY_USAGE },
      acceptedMove: null,
      failureKind: null,
      error: null,
    };
    this.turns.push(turn);
    this.currentTurnId = turnId;
    this.rejectedFingerprints.set(turnId, new Set());
    this.emit();

    let feedback = undefined as ReturnType<typeof moveFeedback> | undefined;
    let lastFailure: TurnAttempt['failureKind'] = null;

    for (let attemptNumber = 1; attemptNumber <= config.maxIllegalAttempts; attemptNumber += 1) {
      if (this.stopRequested || this.outcome) break;
      const turnPrompt = buildTurnPrompt(color, context, feedback);
      const attempt: TurnAttempt = {
        id: uid('attempt'),
        attemptNumber,
        startedAt: now(),
        toolCallAt: null,
        finishedAt: null,
        durationMs: null,
        turnPrompt,
        toolCallCount: 0,
        toolCallOutcomes: [],
        rawArguments: null,
        parsedArguments: null,
        response: null,
        failureKind: null,
        internalReason: null,
        modelText: [],
        usage: { ...EMPTY_USAGE },
        error: null,
        retryCount: 0,
        retryDelaysMs: [],
      };
      turn.attempts.push(attempt);
      turn.turnPrompt = turnPrompt;
      this.addLog(color, 'request', `${color === 'white' ? 'White' : 'Black'} request`, `${attemptConfig.model} · attempt ${attemptNumber}/${config.maxIllegalAttempts}`, null, null, turnId, attemptNumber);
      this.emit();

      const attemptController = new AbortController();
      let timedOut = false;
      const onParentAbort = () =>
        attemptController.abort(this.abortController?.signal.reason ?? 'stopped');
      if (this.abortController?.signal.aborted) {
        attemptController.abort(this.abortController.signal.reason);
      } else {
        this.abortController?.signal.addEventListener('abort', onParentAbort, { once: true });
      }
      const timer = setTimeout(() => {
        timedOut = true;
        attemptController.abort('timeout');
      }, config.requestTimeoutMs);

      const request: AgentExecutionRequest = {
        turnId,
        color,
        config: attemptConfig,
        systemPrompt,
        turnPrompt,
        context,
        signal: attemptController.signal,
        toolHandler: async (input) =>
          this.handleToolCall(turn, attempt, input, attemptController.signal),
        onRetry: (event) => {
          attempt.retryCount = (attempt.retryCount ?? 0) + 1;
          attempt.retryDelaysMs = [...(attempt.retryDelaysMs ?? []), event.delayMs];
          this.addLog(
            color,
            'retry',
            `Request retry ${event.retryNumber}/${event.maxRetries}`,
            `${event.status != null ? `HTTP ${event.status} · ` : ''}${event.message} Waiting ${event.delayMs} ms before re-sending.`,
            null,
            null,
            turnId,
            attemptNumber,
          );
          this.emit();
        },
      };

      this.turnInFlight = true;
      const executor = this.executorFactory(attemptConfig);
      const execution = executor.execute(request).catch(
        (error: unknown): AgentExecutionResult => ({
          modelText: [],
          finalOutput: null,
          usage: { ...EMPTY_USAGE },
          durationMs: now() - attempt.startedAt,
          observedToolCalls: [],
          error: {
            kind: 'api-error',
            message: redactSecrets(error instanceof Error ? error.message : String(error), this.sensitiveValues),
          },
        }),
      );
      const abortFallback = new Promise<AgentExecutionResult>((resolve) => {
        if (attemptController.signal.aborted) {
          resolve(abortResult(timedOut ? 'timeout' : 'aborted'));
          return;
        }
        attemptController.signal.addEventListener(
          'abort',
          () => resolve(abortResult(timedOut ? 'timeout' : 'aborted')),
          { once: true },
        );
      });
      let result = await Promise.race([execution, abortFallback]);
      clearTimeout(timer);
      if (timedOut && !turn.acceptedMove && !this.stopRequested) {
        const late = await settleWithTimeout(execution, 1_000);
        if (late) {
          result = {
            ...result,
            usage: late.usage,
            modelText: late.modelText,
            observedToolCalls: late.observedToolCalls,
          };
        }
      }
      this.turnInFlight = false;
      this.abortController?.signal.removeEventListener('abort', onParentAbort);

      attempt.finishedAt = now();
      attempt.durationMs = result.durationMs || attempt.finishedAt - attempt.startedAt;
      attempt.modelText = result.modelText;
      attempt.cacheHint = result.cacheHint ?? null;
      attempt.usage = normalizeUsage(result.usage);
      attempt.toolCallCount = Math.max(attempt.toolCallCount, result.observedToolCalls.length);
      turn.usage = addUsage(turn.usage, attempt.usage);
      if (!attempt.rawArguments && result.observedToolCalls[0]) {
        try {
          attempt.rawArguments = JSON.parse(result.observedToolCalls[0].rawArguments) as Record<string, unknown>;
        } catch {
          attempt.rawArguments = { raw: result.observedToolCalls[0].rawArguments };
        }
      }
      if (result.error && !attempt.response) {
        attempt.failureKind = result.error.kind;
        attempt.error = redactSecrets(result.error.message, this.sensitiveValues);
      }
      if (!attempt.toolCallOutcomes?.length && result.observedToolCalls.length > 0 && !attempt.response) {
        attempt.toolCallOutcomes = [
          {
            arguments: attempt.rawArguments,
            parsedArguments: attempt.parsedArguments,
            response: { ...GENERIC_REJECTION, state: this.stateView() },
            failureKind: attempt.failureKind ?? 'invalid-arguments',
          },
        ];
      }
      lastFailure = attempt.failureKind;
      this.addLog(
        color,
        'response',
        `${color === 'white' ? 'White' : 'Black'} response`,
        `${attempt.durationMs} ms · ${attempt.usage.totalTokens ?? 'usage unavailable'} tokens`,
        attempt.durationMs,
        attempt.usage.totalTokens,
        turnId,
        attemptNumber,
      );
      this.emit();

      if (turn.acceptedMove) {
        turn.status = 'accepted';
        turn.finishedAt = now();
        turn.latencyMs = turn.finishedAt - turn.startedAt;
        this.currentTurnId = null;
        this.rejectedFingerprints.delete(turn.id);
        this.addLog(color, 'accepted', `Move accepted · ${turn.acceptedMove.san}`, turn.acceptedMove.uci, turn.latencyMs, attempt.usage.totalTokens, turnId, attemptNumber);
        this.emit();
        if (this.checkPositionLimits()) return;
        return;
      }

      if (this.stopRequested) {
        turn.status = 'aborted';
        turn.finishedAt = now();
        turn.latencyMs = turn.finishedAt - turn.startedAt;
        turn.failureKind = 'aborted';
        turn.error = 'Stopped by user.';
        this.currentTurnId = null;
        this.rejectedFingerprints.delete(turn.id);
        this.finalize({
          kind: 'aborted',
          result: 'aborted',
          winner: null,
          reason: 'user-stopped',
          detail: 'The benchmark was stopped by the user.',
        });
        return;
      }

      const failure = attempt.failureKind ?? 'unknown';
      lastFailure = failure;
      const retryOptions = resolveRetryOptions(config);
      const retryFailure = (
        detail: string,
        enabled: boolean,
        disabledReason: TerminationReason,
        disabledDetail: string,
      ): 'retry' | 'forfeit' => {
        if (enabled) {
          turn.error = detail;
          this.addLog(
            color,
            'error',
            `Attempt ${attemptNumber} failed`,
            `${detail} Retrying (${attemptNumber}/${config.maxIllegalAttempts}).`,
            attempt.durationMs,
            attempt.usage.totalTokens,
            turnId,
            attemptNumber,
          );
          feedback = moveFeedback(attemptNumber, attempt.parsedArguments, {
            valid: false,
            message: detail,
          });
          this.emit();
          return 'retry';
        }
        this.failTurn(turn, failure as TurnAttempt['failureKind'], detail);
        this.finalize(this.forfeit(color, disabledReason, disabledDetail));
        return 'forfeit';
      };

      if (failure === 'timeout') {
        const detail = 'The model request exceeded the configured timeout.';
        const verdict = retryFailure(detail, retryOptions.retryOnTimeout, 'model-timeout', detail);
        if (verdict === 'retry') continue;
        return;
      }
      if (failure === 'max-turns') {
        const detail =
          attempt.error ?? 'The model exceeded the turn limit without submitting a move.';
        const verdict = retryFailure(detail, retryOptions.retryOnMaxTurns, 'api-failure', detail);
        if (verdict === 'retry') continue;
        return;
      }
      if (failure === 'output-truncated') {
        const detail =
          attempt.error ?? 'The model exhausted its output token budget before producing a move.';
        const nextMaxOutputTokens = Math.min(
          MAX_OUTPUT_TOKENS_LIMIT,
          attemptConfig.maxOutputTokens * 2,
        );
        // Reasoning tokens count against the output budget, so a retry at the
        // same cap truncates again. Grow the budget on every retry instead.
        if (retryOptions.retryOnApiError && nextMaxOutputTokens > attemptConfig.maxOutputTokens) {
          turn.error = detail;
          this.addLog(
            color,
            'error',
            `Attempt ${attemptNumber} failed`,
            `${detail} Retrying (${attemptNumber}/${config.maxIllegalAttempts}) with max output raised from ${attemptConfig.maxOutputTokens} to ${nextMaxOutputTokens} tokens.`,
            attempt.durationMs,
            attempt.usage.totalTokens,
            turnId,
            attemptNumber,
          );
          attemptConfig = { ...attemptConfig, maxOutputTokens: nextMaxOutputTokens };
          feedback = moveFeedback(attemptNumber, attempt.parsedArguments, {
            valid: false,
            message: `${detail} Keep reasoning brief and call make_chess_move as soon as the move is clear.`,
          });
          this.emit();
          continue;
        }
        this.failTurn(turn, 'output-truncated', detail);
        this.finalize(this.forfeit(color, 'api-failure', detail));
        return;
      }
      if (failure === 'context-overflow') {
        this.failTurn(turn, 'context-overflow', attempt.error ?? 'The model context window was exhausted.');
        this.finalize(
          this.forfeit(color, 'context-window-exhausted', 'The complete game history no longer fit in the model context window.'),
        );
        return;
      }
      if (failure === 'api-error' || failure === 'network') {
        // Transient provider failure: (optionally) retry the turn as a
        // fresh attempt instead of forfeiting on the first failure. The
        // runtime already re-sends the same request up to
        // maxRequestRetries times inside one attempt; the engine adds up
        // to maxIllegalAttempts fresh attempts on top.
        const detail =
          attempt.error ??
          (failure === 'network'
            ? 'Network request to the model provider failed after retries.'
            : 'The model API request failed.');
        const verdict = retryFailure(detail, retryOptions.retryOnApiError, 'api-failure', detail);
        if (verdict === 'retry') continue;
        return;
      }

      const response: MoveToolResponse =
        attempt.response ??
        ({
          valid: false,
          message:
            failure === 'missing-tool-call'
              ? 'No move was submitted.'
              : attempt.error ?? 'The move could not be executed.',
          state: this.stateView(),
        } satisfies MoveToolResponse);
      this.addLog(color, 'rejected', `Attempt ${attemptNumber} rejected`, response.message, attempt.durationMs, attempt.usage.totalTokens, turnId, attemptNumber);
      feedback = moveFeedback(attemptNumber, attempt.parsedArguments, response);
      this.emit();
    }

    if (this.outcome) return;
    const reason: TerminationReason =
      lastFailure === 'missing-tool-call'
        ? 'missing-tool-call'
        : lastFailure === 'timeout'
          ? 'model-timeout'
          : lastFailure === 'context-overflow'
            ? 'context-window-exhausted'
            : lastFailure === 'api-error' ||
                lastFailure === 'network' ||
                lastFailure === 'max-turns' ||
                lastFailure === 'output-truncated'
              ? 'api-failure'
              : 'illegal-attempt-limit';
    this.failTurn(turn, lastFailure ?? 'unknown', 'Maximum attempts exhausted.');
    this.finalize(
      this.forfeit(
        color,
        reason,
        reason === 'illegal-attempt-limit'
          ? `The agent exhausted ${config.maxIllegalAttempts} attempts without a valid move.`
          : reason === 'missing-tool-call'
            ? 'The agent repeatedly finished without producing a usable tool call.'
            : 'The agent could not complete its turn.',
      ),
    );
  }

  /** Compact board view attached to tool responses so the model can re-anchor. */
  private stateView(): MoveToolState {
    const lastAccepted = this.session.moves.at(-1);
    return {
      fen: this.session.state.fen,
      turn: this.session.turn,
      isCheck: this.session.state.isCheck,
      board: humanReadableBoard(this.session.state.board),
      lastMove: lastAccepted ? lastAccepted.san : null,
    };
  }

  private failTurn(turn: TurnRecord, failureKind: TurnAttempt['failureKind'], message: string): void {
    turn.status = 'failed';
    turn.finishedAt = now();
    turn.latencyMs = turn.finishedAt - turn.startedAt;
    turn.failureKind = failureKind;
    turn.error = message;
    this.currentTurnId = null;
    this.rejectedFingerprints.delete(turn.id);
    this.addLog(turn.color, 'error', 'Turn failed', message, turn.latencyMs, null, turn.id);
    this.emit();
  }

  private async handleToolCall(
    turn: TurnRecord,
    attempt: TurnAttempt,
    input: unknown,
    signal: AbortSignal,
  ): Promise<MoveToolResponse> {
    const callTime = now();
    attempt.toolCallAt ??= callTime;
    attempt.toolCallCount += 1;
    turn.timeToFirstToolCallMs ??= callTime - turn.startedAt;
    if (!attempt.rawArguments) attempt.rawArguments = safeArgs(input);
    const parsed = parseMoveInput(input);
    if (parsed && !attempt.parsedArguments) attempt.parsedArguments = parsed;
    const recordOutcome = (response: MoveToolResponse, failureKind: TurnAttempt['failureKind']) => {
      attempt.toolCallOutcomes ??= [];
      attempt.toolCallOutcomes.push({
        arguments: safeArgs(input),
        parsedArguments: parsed,
        response,
        failureKind,
      });
      return response;
    };
    const rejectedSoFar = (): RejectedMoveSummary[] => {
      const history: RejectedMoveSummary[] = [];
      for (const entry of turn.attempts) {
        if (!entry.response || entry.response.valid) continue;
        history.push({
          attempt: entry.attemptNumber,
          move: entry.parsedArguments
            ? [entry.parsedArguments.from, entry.parsedArguments.to, entry.parsedArguments.promotion ?? ''].join('')
            : 'malformed',
          reason: entry.response.message,
        });
      }
      return history;
    };
    // Failure responses re-anchor the model: the unchanged state plus every
    // rejected attempt this turn, so it can restore its plan without repeating.
    const rejection = (message: string): MoveToolFailure => {
      const attempted = parsed ? [parsed.from, parsed.to, parsed.promotion ?? ''].join('') : null;
      const rejectedThisTurn = rejectedSoFar();
      if (attempted) {
        rejectedThisTurn.push({ attempt: attempt.attemptNumber, move: attempted, reason: message });
      }
      return {
        valid: false,
        message,
        state: this.stateView(),
        ...(attempted ? { attempted } : {}),
        rejectedThisTurn,
      };
    };
    this.addLog(
      turn.color,
      'tool-call',
      `make_chess_move · attempt ${attempt.attemptNumber}`,
      JSON.stringify(safeArgs(input)),
      null,
      null,
      turn.id,
      attempt.attemptNumber,
    );

    if (turn.acceptedMove) {
      this.addLog(turn.color, 'rejected', 'Duplicate tool call ignored', 'A move was already accepted for this turn.', null, null, turn.id, attempt.attemptNumber);
      this.emit();
      return recordOutcome(rejection('A move was already accepted for this turn.'), 'duplicate-tool-call');
    }
    if (attempt.finishedAt != null || turn.attempts.at(-1) !== attempt) {
      this.addLog(turn.color, 'rejected', 'Stale tool call ignored', 'The attempt is no longer active.', null, null, turn.id, attempt.attemptNumber);
      return recordOutcome(rejection('The attempt is no longer active.'), 'aborted');
    }
    if (this.outcome || this.stopRequested || signal.aborted) {
      attempt.failureKind ??= 'aborted';
      const abortedRejection = rejection('Turn is no longer active.');
      attempt.response ??= abortedRejection;
      attempt.internalReason ??= 'Turn is no longer active.';
      this.emit();
      return recordOutcome(abortedRejection, 'aborted');
    }
    if (this.session.detectOutcome()) {
      attempt.failureKind = 'illegal-move';
      const inactiveRejection = rejection('The game is no longer active.');
      attempt.response = inactiveRejection;
      attempt.internalReason = 'The game is no longer active.';
      this.emit();
      return recordOutcome(inactiveRejection, 'illegal-move');
    }
    if (this.session.turn !== turn.color) {
      attempt.failureKind = 'illegal-move';
      const wrongTurnRejection = rejection('It is not this agent\'s turn.');
      attempt.response = wrongTurnRejection;
      attempt.internalReason = 'It is not this agent\'s turn.';
      this.emit();
      return recordOutcome(wrongTurnRejection, 'illegal-move');
    }
    if (!parsed) {
      attempt.failureKind = 'invalid-arguments';
      const malformedRejection = rejection('Tool arguments do not match the make_chess_move schema.');
      attempt.response = malformedRejection;
      attempt.internalReason = 'Tool arguments do not match the make_chess_move schema.';
      this.emit();
      return recordOutcome(malformedRejection, 'invalid-arguments');
    }

    const rejected = this.rejectedFingerprints.get(turn.id) ?? new Set<string>();
    const key = fingerprint(parsed, input);
    if (rejected.has(key)) {
      attempt.failureKind = 'duplicate-tool-call';
      const repeatedRejection = rejection('This move was already rejected in the same position.');
      attempt.response = repeatedRejection;
      attempt.internalReason = 'This move was already rejected in the same position.';
      this.addLog(turn.color, 'rejected', 'Repeated rejected move', 'The agent repeated a move already rejected in this position.', null, null, turn.id, attempt.attemptNumber);
      this.emit();
      return recordOutcome(repeatedRejection, 'duplicate-tool-call');
    }

    const committed = this.session.validateAndApply(parsed, turn.id);
    if (!committed.ok) {
      rejected.add(key);
      this.rejectedFingerprints.set(turn.id, rejected);
      attempt.failureKind = 'illegal-move';
      const illegalRejection = rejection(committed.reason);
      attempt.response = illegalRejection;
      attempt.internalReason = committed.reason;
      this.emit();
      return recordOutcome(illegalRejection, 'illegal-move');
    }

    const success: MoveToolResponse = {
      valid: true,
      move: {
        from: committed.move.from,
        to: committed.move.to,
        san: committed.move.san,
        uci: committed.move.uci,
      },
      message: 'Move accepted.',
      state: this.stateView(),
    };
    attempt.response = success;
    attempt.failureKind = null;
    attempt.internalReason = null;
    recordOutcome(success, null);
    turn.acceptedMove = committed.move;
    this.addLog(turn.color, 'accepted', `Tool move accepted · ${committed.move.san}`, committed.move.uci, callTime - turn.startedAt, null, turn.id, attempt.attemptNumber);
    this.emit();
    return success;
  }

  private forfeit(color: AgentColor, reason: TerminationReason, detail: string): BenchmarkOutcome {
    return {
      kind: 'benchmark',
      result: 'forfeit',
      winner: opposite(color),
      forfeitColor: color,
      reason,
      detail: `${color === 'white' ? 'White' : 'Black'} forfeited. ${detail} This is a benchmark failure, not a chess checkmate.`,
    };
  }

  private finalize(outcome: BenchmarkOutcome): void {
    if (this.outcome) return;
    this.outcome = outcome;
    this.endedAt = now();
    this.status = outcome.kind === 'aborted' ? 'aborted' : 'completed';
    this.currentTurnId = null;
    this.abortController?.abort('finished');
    this.abortController = null;
    this.record = this.buildRecord(outcome);
    this.addLog(
      null,
      outcome.kind === 'chess' ? 'outcome' : 'error',
      outcome.kind === 'chess' ? 'Game complete' : 'Benchmark ended',
      `${outcome.reason}: ${outcome.detail}`,
    );
    this.wake();
    const waiters = this.completionWaiters.splice(0);
    for (const resolve of waiters) resolve();
    this.emit();
  }

  private buildRecord(outcome: BenchmarkOutcome): BenchmarkRecord {
    const settings: BenchmarkRecord['settings'] = {
      ...this.config.settings,
      startFen: this.session.initialFen,
      autoAdjudicateClaimableDraws: true,
    };
    const metrics: Record<AgentColor, AgentMetrics> = {
      white: computeAgentMetrics('white', this.turns, this.session.moves, this.config.agents.white, outcome),
      black: computeAgentMetrics('black', this.turns, this.session.moves, this.config.agents.black, outcome),
    };
    return {
      id: this.config.benchmarkId,
      timestamp: this.startedAt ?? now(),
      completedAt: this.endedAt,
      protocolVersion: PROTOCOL_VERSION,
      promptVersion: PROMPT_VERSION,
      mode: this.config.mode,
      initialFen: this.session.initialFen,
      finalFen: this.session.fen,
      agents: {
        white: agentSnapshot(this.config.agents.white),
        black: agentSnapshot(this.config.agents.black),
      },
      settings,
      moves: JSON.parse(JSON.stringify(this.session.moves)) as MoveRecord[],
      stateHistory: JSON.parse(JSON.stringify(this.session.stateHistory)),
      turns: JSON.parse(JSON.stringify(this.turns)) as TurnRecord[],
      outcome,
      metrics,
      durationMs: (this.endedAt ?? now()) - (this.startedAt ?? now()),
    };
  }

  private addLog(
    color: AgentColor | null,
    kind: LogKind,
    title: string,
    detail?: string,
    durationMs?: number | null,
    tokens?: number | null,
    turnId?: string,
    attemptNumber?: number,
  ): void {
    this.logs.push({
      id: uid('log'),
      timestamp: now(),
      color,
      kind,
      title,
      detail: detail ? redactSecrets(detail, this.sensitiveValues) : undefined,
      durationMs: durationMs ?? null,
      tokens: tokens ?? null,
      turnId,
      attemptNumber,
    });
  }

  private emit(): void {
    this.onSnapshot?.(this.getSnapshot());
  }
}
