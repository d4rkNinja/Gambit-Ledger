import { START_FEN } from '@/lib/chess';
import { EMPTY_USAGE } from '@/lib/metrics';
import { PROMPT_VERSION } from '@/types';
import type {
  AgentConfig,
  AgentMetrics,
  AgentSnapshot,
  AgentTurnContext,
  BenchmarkOutcome,
  BenchmarkRecord,
  ChessState,
  MoveRecord,
  MoveToolResponse,
  TokenUsage,
  TurnAttempt,
  TurnRecord,
} from '@/types';

export function makeUsage(overrides: Partial<TokenUsage> = {}): TokenUsage {
  return { ...EMPTY_USAGE, ...overrides };
}

export function makeAgentConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    id: 'agent-white',
    label: 'White Agent',
    model: 'test-model',
    baseUrl: 'https://example.invalid/v1',
    apiKey: 'sk-test-api-key-12345678',
    reasoningEffort: 'medium',
    maxOutputTokens: 4096,
    // 500ms keeps timeout tests fast; production minimum is 600,000 (10 min).
    requestTimeoutMs: 500,
    maxIllegalAttempts: 3,
    // Small backoff keeps engine tests fast; production defaults live in agents.ts.
    maxRequestRetries: 3,
    retryBackoffMs: 5,
    temperature: null,
    contextWindowTokens: null,
    providerPreset: 'auto',
    cacheMode: 'auto',
    retryOnApiError: true,
    retryOnTimeout: true,
    retryOnMaxTurns: true,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    cachedInputPricePerMillion: null,
    ...overrides,
  };
}

export function makeAgentSnapshot(overrides: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    id: 'agent-white',
    label: 'White Agent',
    model: 'test-model',
    baseUrl: 'https://example.invalid/v1',
    reasoningEffort: 'medium',
    maxOutputTokens: 4096,
    requestTimeoutMs: 500,
    maxIllegalAttempts: 3,
    temperature: null,
    contextWindowTokens: null,
    providerPreset: 'auto',
    cacheMode: 'auto',
    retryOnApiError: true,
    retryOnTimeout: true,
    retryOnMaxTurns: true,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    cachedInputPricePerMillion: null,
    ...overrides,
  };
}

export function makeChessState(overrides: Partial<ChessState> = {}): ChessState {
  return {
    ply: 0,
    fen: START_FEN,
    turn: 'white',
    board: [],
    lastMove: null,
    isCheck: false,
    ...overrides,
  };
}

export function makeTurnContext(overrides: Partial<AgentTurnContext> = {}): AgentTurnContext {
  return {
    gameId: 'benchmark-test',
    turnId: 'turn-1',
    runSignature: 'test-run-signature',
    assignedColor: 'white',
    currentState: makeChessState(),
    stateHistory: [makeChessState()],
    moveHistory: [],
    ...overrides,
  };
}

export function makeAttempt(overrides: Partial<TurnAttempt> = {}): TurnAttempt {
  return {
    retryCount: 0,
    retryDelaysMs: [],
    cacheHint: null,
    id: 'attempt-1',
    attemptNumber: 1,
    startedAt: 1000,
    toolCallAt: 1005,
    finishedAt: 1010,
    durationMs: 10,
    turnPrompt: 'turn prompt',
    toolCallCount: 1,
    rawArguments: null,
    parsedArguments: null,
    response: null,
    failureKind: null,
    internalReason: null,
    modelText: [],
    usage: makeUsage(),
    error: null,
    ...overrides,
  };
}

export function makeTurn(overrides: Partial<TurnRecord> = {}): TurnRecord {
  return {
    id: 'turn-1',
    benchmarkId: 'benchmark-test',
    plyAtStart: 0,
    turnNumber: 1,
    color: 'white',
    status: 'accepted',
    startedAt: 1000,
    finishedAt: 1100,
    latencyMs: 100,
    timeToFirstToolCallMs: 10,
    systemPrompt: 'system prompt',
    turnPrompt: 'turn prompt',
    context: makeTurnContext(),
    attempts: [makeAttempt()],
    usage: makeUsage(),
    acceptedMove: null,
    failureKind: null,
    error: null,
    ...overrides,
  };
}

export function makeMoveRecord(overrides: Partial<MoveRecord> = {}): MoveRecord {
  return {
    id: 'turn-1-move',
    ply: 1,
    moveNumber: 1,
    color: 'white',
    from: 'e2',
    to: 'e4',
    san: 'e4',
    uci: 'e2e4',
    piece: 'p',
    fenBefore: START_FEN,
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    isCheck: false,
    isCheckmate: false,
    isCastle: false,
    isEnPassant: false,
    isPromotion: false,
    materialWhite: 39,
    materialBlack: 39,
    timestamp: 1000,
    turnId: 'turn-1',
    ...overrides,
  };
}

export function makeAgentMetrics(overrides: Partial<AgentMetrics> = {}): AgentMetrics {
  return {
    attemptedToolCalls: 0,
    attemptedMoves: 0,
    acceptedMoves: 0,
    illegalMoves: 0,
    firstAttemptValid: 0,
    firstAttemptOpportunities: 0,
    firstAttemptValidityRate: null,
    overallMoveValidityRate: null,
    averageAttemptsPerSuccessfulMove: null,
    repeatedIllegalMoves: 0,
    failedToolCalls: 0,
    turnsCompleted: 0,
    averageTimeToFirstToolCallMs: null,
    averageMoveLatencyMs: null,
    medianMoveLatencyMs: null,
    p95MoveLatencyMs: null,
    longestTurnMs: null,
    totalExecutionMs: 0,
    totalInputTokens: null,
    totalOutputTokens: null,
    reasoningTokens: null,
    cachedInputTokens: null,
    estimatedCostUsd: null,
    costPerSuccessfulMoveUsd: null,
    tokensPerTurn: null,
    piecesCaptured: 0,
    checksDelivered: 0,
    castlingEvents: 0,
    promotions: 0,
    enPassantCaptures: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    forfeits: 0,
    requestRetries: 0,
    totalRetryBackoffMs: 0,
    ...overrides,
  };
}

export function makeOutcome(overrides: Partial<BenchmarkOutcome> = {}): BenchmarkOutcome {
  return {
    kind: 'chess',
    result: 'draw',
    winner: null,
    reason: 'stalemate',
    detail: 'Test outcome.',
    ...overrides,
  };
}

export function makeBenchmarkRecord(overrides: Partial<BenchmarkRecord> = {}): BenchmarkRecord {
  const initialState = makeChessState();
  return {
    id: 'benchmark-1234abcd',
    timestamp: 1_700_000_000_000,
    completedAt: 1_700_000_010_000,
    protocolVersion: '1.0.0',
    promptVersion: PROMPT_VERSION,
    mode: 'single',
    initialFen: START_FEN,
    finalFen: START_FEN,
    agents: { white: makeAgentSnapshot(), black: makeAgentSnapshot({ id: 'agent-black', label: 'Black Agent' }) },
    settings: { mode: 'single', startFen: START_FEN, maxPly: 40, gamesPerMatchup: 1, autoAdjudicateClaimableDraws: true },
    moves: [],
    stateHistory: [initialState],
    turns: [],
    outcome: makeOutcome(),
    metrics: { white: makeAgentMetrics(), black: makeAgentMetrics() },
    durationMs: 10_000,
    ...overrides,
  };
}

export function successResponse(from: string, to: string, san: string): MoveToolResponse {
  return { valid: true, move: { from, to, san, uci: `${from}${to}` }, message: 'Move accepted.' };
}

export function failureResponse(message = 'Illegal move. Try again.'): MoveToolResponse {
  return { valid: false, message };
}

export async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
