export const PROTOCOL_VERSION = '1.0.0';
export const PROMPT_VERSION = 'gambit-chess-agent-v3';
export const BENCHMARK_FORMAT_VERSION = 1;

export type AgentColor = 'white' | 'black';
export type GameTurn = AgentColor;

export type BenchmarkMode =
  | 'single'
  | 'self-play'
  | 'head-to-head'
  | 'tournament'
  | 'custom';

export type RunStatus =
  | 'idle'
  | 'preparing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'aborted';

export type TurnStatus = 'pending' | 'accepted' | 'failed' | 'aborted';

export type AttemptFailureKind =
  | 'illegal-move'
  | 'invalid-arguments'
  | 'duplicate-tool-call'
  | 'missing-tool-call'
  | 'timeout'
  | 'max-turns'
  | 'output-truncated'
  | 'api-error'
  | 'network'
  | 'context-overflow'
  | 'aborted'
  | 'unknown';

export type TerminationReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient-material'
  | 'threefold-repetition'
  | 'fivefold-repetition'
  | 'fifty-move-rule'
  | 'seventy-five-move-rule'
  | 'max-ply'
  | 'illegal-attempt-limit'
  | 'model-timeout'
  | 'api-failure'
  | 'context-window-exhausted'
  | 'missing-tool-call'
  | 'user-stopped';

export type OutcomeKind = 'chess' | 'benchmark' | 'aborted';
export type OutcomeResult = 'white' | 'black' | 'draw' | 'forfeit' | 'unfinished' | 'aborted';

export type ReasoningEffort =
  | 'provider-default'
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh';

export interface AgentConfig {
  id: string;
  label: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  reasoningEffort: ReasoningEffort;
  maxOutputTokens: number;
  /** Per-request timeout in ms. Default 600,000 (10 minutes). */
  requestTimeoutMs: number;
  maxIllegalAttempts: number;
  temperature: number | null;
  /** Model context window in tokens; blank/null = unknown. Only used to warn. */
  contextWindowTokens?: number | null;
  /** Explicit provider preset; 'auto' trusts exact known hostnames only. */
  providerPreset?: 'auto' | 'subq' | 'openai' | 'custom';
  /** 'auto' (default) sends documented cache hints; 'off' omits explicit hints. */
  cacheMode?: 'auto' | 'hint' | 'off';
  maxRequestRetries?: number;
  retryBackoffMs?: number;
  /** Retry the turn (fresh attempt) after an api-error/network failure. Default on. */
  retryOnApiError?: boolean;
  /** Retry the turn after a request timeout. Default on. */
  retryOnTimeout?: boolean;
  /** Retry the turn when the model exceeds the SDK turn limit. Default on. */
  retryOnMaxTurns?: boolean;
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  cachedInputPricePerMillion: number | null;
}

export interface AgentSnapshot {
  id: string;
  label: string;
  model: string;
  baseUrl: string;
  reasoningEffort: ReasoningEffort;
  maxOutputTokens: number;
  requestTimeoutMs: number;
  maxIllegalAttempts: number;
  temperature: number | null;
  contextWindowTokens?: number | null;
  providerPreset?: 'auto' | 'subq' | 'openai' | 'custom';
  cacheMode?: 'auto' | 'hint' | 'off';
  maxRequestRetries?: number;
  retryBackoffMs?: number;
  retryOnApiError?: boolean;
  retryOnTimeout?: boolean;
  retryOnMaxTurns?: boolean;
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  cachedInputPricePerMillion: number | null;
}

/** Emitted by an executor when it retries a transient provider failure inside one attempt. */
export interface RetryEvent {
  /** 1-based retry number within this attempt. */
  retryNumber: number;
  maxRetries: number;
  /** How long the executor will wait before the next try, in ms. */
  delayMs: number;
  /** HTTP status of the failed request, when known. */
  status: number | null;
  message: string;
}

export interface BenchmarkSettings {
  mode: BenchmarkMode;
  startFen: string;
  maxPly: number;
  gamesPerMatchup: number;
}

export interface PublicBenchmarkSettings extends BenchmarkSettings {
  autoAdjudicateClaimableDraws: true;
}

export interface LastMove {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
}

export interface ChessState {
  ply: number;
  fen: string;
  turn: GameTurn;
  board: (string | null)[][];
  lastMove: LastMove | null;
  isCheck: boolean;
}

export interface AgentTurnContext {
  gameId: string;
  turnId: string;
  /**
   * Unique per-run signature (random, minted once per engine run). Stamped
   * into every turn prompt so runs are fresh independent games instead of
   * byte-identical replays of the same conversation.
   */
  runSignature: string;
  assignedColor: AgentColor;
  currentState: ChessState;
  /** Full accepted-position history kept for the audit record; never re-sent in prompts. */
  stateHistory: ChessState[];
  /** Full accepted SAN move history kept for the audit record; never re-sent in prompts. */
  moveHistory: string[];
  /**
   * Set when the configured context window cannot fit the rendered prompt
   * plus the reply budget: surfaced in the turn prompt and the log. The
   * prompt is still sent unchanged - it is never truncated or summarised.
   */
  contextWarning?: string | null;
}

export interface MoveToolInput {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

/** Board state returned with a tool response so the model can re-anchor. */
export interface MoveToolState {
  fen: string;
  turn: AgentColor;
  isCheck: boolean;
  /** Human-readable board, rank 8 at top. */
  board: string;
  /** SAN of the last accepted move, or null before the first move. */
  lastMove: string | null;
}

/** One rejected move attempt, kept so the model does not repeat it. */
export interface RejectedMoveSummary {
  attempt: number;
  /** Attempted move as coordinates (e2e4, e7e8q), or "malformed". */
  move: string;
  reason: string;
}

export interface MoveToolSuccess {
  valid: true;
  move: {
    from: string;
    to: string;
    san: string;
    uci: string;
  };
  message: 'Move accepted.';
  /** Board after the accepted move. */
  state?: MoveToolState;
}

export interface MoveToolFailure {
  valid: false;
  message: string;
  /** Unchanged board at the time of rejection. */
  state?: MoveToolState;
  /** The move that was attempted (e2e4), when it parsed. */
  attempted?: string;
  /** Every rejected attempt in this turn, oldest first, including this one. */
  rejectedThisTurn?: RejectedMoveSummary[];
}

export type MoveToolResponse = MoveToolSuccess | MoveToolFailure;

export interface MoveRecord {
  id: string;
  ply: number;
  moveNumber: number;
  color: AgentColor;
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
  piece: string;
  captured?: string;
  fenBefore: string;
  fenAfter: string;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isEnPassant: boolean;
  isPromotion: boolean;
  materialWhite: number;
  materialBlack: number;
  timestamp: number;
  turnId: string;
}

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  cachedInputTokens: number | null;
  totalTokens: number | null;
  requests: number | null;
}

export interface ToolCallOutcome {
  arguments: Record<string, unknown> | null;
  parsedArguments: MoveToolInput | null;
  response: MoveToolResponse;
  failureKind: AttemptFailureKind | null;
}

export interface TurnAttempt {
  id: string;
  attemptNumber: number;
  startedAt: number;
  toolCallAt: number | null;
  finishedAt: number | null;
  durationMs: number | null;
  turnPrompt: string;
  toolCallCount: number;
  toolCallOutcomes?: ToolCallOutcome[];
  rawArguments: Record<string, unknown> | null;
  parsedArguments: MoveToolInput | null;
  response: MoveToolResponse | null;
  failureKind: AttemptFailureKind | null;
  internalReason: string | null;
  modelText: string[];
  usage: TokenUsage;
  error: string | null;
  /** Transient provider failures retried inside this attempt (re-sends of the same request). */
  retryCount?: number;
  /** Wait before each retry, in ms, in order. */
  retryDelaysMs?: number[];
  /** Explicit cache hint state for this attempt (sent or not, and which). */
  cacheHint?: { sent: boolean; kind: string } | null;
}

export interface TurnRecord {
  id: string;
  benchmarkId: string;
  plyAtStart: number;
  turnNumber: number;
  color: AgentColor;
  status: TurnStatus;
  startedAt: number;
  finishedAt: number | null;
  latencyMs: number | null;
  timeToFirstToolCallMs: number | null;
  systemPrompt: string;
  turnPrompt: string;
  context: AgentTurnContext;
  attempts: TurnAttempt[];
  usage: TokenUsage;
  acceptedMove: MoveRecord | null;
  failureKind: AttemptFailureKind | null;
  error: string | null;
}

export interface BenchmarkOutcome {
  kind: OutcomeKind;
  result: OutcomeResult;
  winner: AgentColor | null;
  forfeitColor?: AgentColor;
  reason: TerminationReason;
  detail: string;
}

export interface AgentMetrics {
  attemptedToolCalls: number;
  attemptedMoves: number;
  acceptedMoves: number;
  illegalMoves: number;
  firstAttemptValid: number;
  firstAttemptOpportunities: number;
  firstAttemptValidityRate: number | null;
  overallMoveValidityRate: number | null;
  averageAttemptsPerSuccessfulMove: number | null;
  repeatedIllegalMoves: number;
  failedToolCalls: number;
  turnsCompleted: number;
  averageTimeToFirstToolCallMs: number | null;
  averageMoveLatencyMs: number | null;
  medianMoveLatencyMs: number | null;
  p95MoveLatencyMs: number | null;
  longestTurnMs: number | null;
  totalExecutionMs: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
  reasoningTokens: number | null;
  cachedInputTokens: number | null;
  estimatedCostUsd: number | null;
  costPerSuccessfulMoveUsd: number | null;
  tokensPerTurn: number | null;
  piecesCaptured: number;
  checksDelivered: number;
  castlingEvents: number;
  promotions: number;
  enPassantCaptures: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  /** Transient provider failures retried inside attempts (same-request re-sends). */
  requestRetries: number;
  /** Total backoff time spent waiting between retries, in ms. */
  totalRetryBackoffMs: number;
}

export interface BenchmarkRecord {
  id: string;
  timestamp: number;
  completedAt: number | null;
  protocolVersion: string;
  promptVersion: string;
  mode: BenchmarkMode;
  initialFen: string;
  finalFen: string;
  agents: Record<AgentColor, AgentSnapshot>;
  settings: PublicBenchmarkSettings;
  moves: MoveRecord[];
  stateHistory: ChessState[];
  turns: TurnRecord[];
  outcome: BenchmarkOutcome;
  metrics: Record<AgentColor, AgentMetrics>;
  durationMs: number;
}

export interface BenchmarkExport {
  format: 'gambit-ledger-benchmark';
  version: number;
  exportedAt: number;
  benchmark: BenchmarkRecord;
}

export type LogKind =
  | 'system'
  | 'request'
  | 'response'
  | 'tool-call'
  | 'accepted'
  | 'rejected'
  | 'error'
  | 'retry'
  | 'outcome';

export interface ExecutionLog {
  id: string;
  timestamp: number;
  color: AgentColor | null;
  kind: LogKind;
  title: string;
  detail?: string;
  durationMs?: number | null;
  tokens?: number | null;
  turnId?: string;
  attemptNumber?: number;
}

export interface EngineConfig {
  benchmarkId: string;
  mode: BenchmarkMode;
  initialFen: string;
  settings: BenchmarkSettings;
  agents: Record<AgentColor, AgentConfig>;
}

export interface BenchmarkSnapshot {
  benchmarkId: string;
  status: RunStatus;
  pauseRequested: boolean;
  mode: BenchmarkMode;
  initialFen: string;
  agents: Record<AgentColor, AgentSnapshot>;
  currentState: ChessState;
  stateHistory: ChessState[];
  moves: MoveRecord[];
  turns: TurnRecord[];
  logs: ExecutionLog[];
  outcome: BenchmarkOutcome | null;
  currentTurnId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  error: string | null;
  record: BenchmarkRecord | null;
}

export interface AgentExecutionRequest {
  turnId: string;
  color: AgentColor;
  config: AgentConfig;
  systemPrompt: string;
  turnPrompt: string;
  context: AgentTurnContext;
  signal: AbortSignal;
  toolHandler: (input: unknown) => Promise<MoveToolResponse>;
  /** Optional: called when the executor retries a transient provider failure inside this attempt. */
  onRetry?: (event: RetryEvent) => void;
}

export interface AgentExecutionError {
  kind: AttemptFailureKind;
  message: string;
  /** HTTP status code when the failure came from a provider HTTP response. */
  status?: number | null;
}

export interface ClassifiableError {
  kind: string;
  status?: number | null;
}

export interface ObservedToolCall {
  name: string;
  rawArguments: string;
}

export interface AgentExecutionResult {
  modelText: string[];
  finalOutput: string | null;
  usage: TokenUsage;
  durationMs: number;
  observedToolCalls: ObservedToolCall[];
  error: AgentExecutionError | null;
  /** Whether an explicit provider cache hint was sent on the outbound request. */
  cacheHint?: { sent: boolean; kind: string } | null;
}

export interface AgentExecutor {
  execute(request: AgentExecutionRequest): Promise<AgentExecutionResult>;
}

export interface TournamentGameResult {
  index: number;
  benchmarkId: string;
  whiteEntrantId: string;
  blackEntrantId: string;
  whiteLabel: string;
  blackLabel: string;
  outcome: BenchmarkOutcome;
  metrics: Record<AgentColor, AgentMetrics>;
  durationMs: number;
  completedAt: number;
}

export interface TournamentLeaderboardRow {
  entrantId: string;
  label: string;
  model: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  forfeitWins: number;
  points: number;
  winRate: number | null;
  moveValidity: number | null;
  averageLatencyMs: number | null;
  tokenEfficiency: number | null;
  totalCostUsd: number | null;
}

export interface TournamentSnapshot {
  id: string;
  status: RunStatus;
  entrants: AgentSnapshot[];
  games: TournamentGameResult[];
  schedule: Array<{ whiteEntrantId: string; blackEntrantId: string }>;
  currentGameIndex: number;
  leaderboard: TournamentLeaderboardRow[];
  startedAt: number | null;
  endedAt: number | null;
  error: string | null;
}
