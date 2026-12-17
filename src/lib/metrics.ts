import { median, percentile } from '@/lib/utils';
import type {
  AgentColor,
  AgentConfig,
  AgentMetrics,
  BenchmarkOutcome,
  MoveRecord,
  TokenUsage,
  ToolCallOutcome,
  TurnAttempt,
  TurnRecord,
} from '@/types';

export const EMPTY_USAGE: TokenUsage = {
  inputTokens: null,
  outputTokens: null,
  reasoningTokens: null,
  cachedInputTokens: null,
  totalTokens: null,
  requests: null,
};

export function normalizeUsage(usage?: Partial<TokenUsage> | null): TokenUsage {
  return {
    inputTokens: finiteOrNull(usage?.inputTokens),
    outputTokens: finiteOrNull(usage?.outputTokens),
    reasoningTokens: finiteOrNull(usage?.reasoningTokens),
    cachedInputTokens: finiteOrNull(usage?.cachedInputTokens),
    totalTokens: finiteOrNull(usage?.totalTokens),
    requests: finiteOrNull(usage?.requests),
  };
}

function finiteOrNull(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

export function sumNullable(values: Array<number | null>): number | null {
  const available = values.filter((value): value is number => value != null);
  if (!available.length) return null;
  return available.reduce((sum, value) => sum + value, 0);
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: sumNullable([a.inputTokens, b.inputTokens]),
    outputTokens: sumNullable([a.outputTokens, b.outputTokens]),
    reasoningTokens: sumNullable([a.reasoningTokens, b.reasoningTokens]),
    cachedInputTokens: sumNullable([a.cachedInputTokens, b.cachedInputTokens]),
    totalTokens: sumNullable([a.totalTokens, b.totalTokens]),
    requests: sumNullable([a.requests, b.requests]),
  };
}

export function aggregateUsage(usages: TokenUsage[]): TokenUsage {
  const active = usages.filter(
    (usage) => usage.requests != null || usage.inputTokens != null || usage.outputTokens != null,
  );
  if (!active.length) return { ...EMPTY_USAGE };
  const strictSum = (field: keyof TokenUsage): number | null => {
    if (active.some((usage) => usage[field] == null)) return null;
    return active.reduce((sum, usage) => sum + (usage[field] ?? 0), 0);
  };
  return {
    inputTokens: strictSum('inputTokens'),
    outputTokens: strictSum('outputTokens'),
    reasoningTokens: strictSum('reasoningTokens'),
    cachedInputTokens: strictSum('cachedInputTokens'),
    totalTokens: strictSum('totalTokens'),
    requests: strictSum('requests'),
  };
}

export function usageTotal(usage: TokenUsage): number | null {
  if (usage.totalTokens != null) return usage.totalTokens;
  if (usage.inputTokens == null && usage.outputTokens == null) return null;
  return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
}

export function estimateCost(config: AgentConfig, usage: TokenUsage): number | null {
  if (config.inputPricePerMillion == null || config.outputPricePerMillion == null) return null;
  if (usage.inputTokens == null || usage.outputTokens == null) return null;
  const input = usage.inputTokens;
  const output = usage.outputTokens;
  const cached = Math.min(input, usage.cachedInputTokens ?? 0);
  const uncached = Math.max(0, input - cached);
  const cachedRate = config.cachedInputPricePerMillion ?? config.inputPricePerMillion;
  return (
    (uncached / 1_000_000) * config.inputPricePerMillion +
    (cached / 1_000_000) * cachedRate +
    (output / 1_000_000) * config.outputPricePerMillion
  );
}

function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function outcomesFor(attempt: TurnAttempt): ToolCallOutcome[] {
  if (attempt.toolCallOutcomes?.length) return attempt.toolCallOutcomes;
  if (attempt.response) {
    return [
      {
        arguments: attempt.rawArguments,
        parsedArguments: attempt.parsedArguments,
        response: attempt.response,
        failureKind: attempt.failureKind,
      },
    ];
  }
  return [];
}

export function computeAgentMetrics(
  color: AgentColor,
  turns: TurnRecord[],
  moves: MoveRecord[],
  config: AgentConfig,
  outcome: BenchmarkOutcome | null,
): AgentMetrics {
  const ownTurns = turns.filter((turn) => turn.color === color);
  const ownMoves = moves.filter((move) => move.color === color);
  const attempts = ownTurns.flatMap((turn) => turn.attempts);
  const completedTurns = ownTurns.filter((turn) => turn.status === 'accepted');
  const toolCallOutcomes = attempts.flatMap(outcomesFor);
  const illegalCalls = toolCallOutcomes.filter(
    (call) => call.failureKind === 'illegal-move' || call.failureKind === 'duplicate-tool-call',
  );
  const repeatedIllegal = toolCallOutcomes.filter(
    (call) => call.failureKind === 'duplicate-tool-call',
  ).length;
  const failedToolCalls = toolCallOutcomes.filter((call) => !call.response.valid).length;
  const activeTurns = ownTurns.filter((turn) => turn.attempts.length > 0);
  const firstAttemptValid = activeTurns.filter(
    (turn) => outcomesFor(turn.attempts[0])[0]?.response.valid === true,
  ).length;
  const usage = aggregateUsage(attempts.map((attempt) => attempt.usage));
  const totalTokens = usageTotal(usage);
  const cost = estimateCost(config, usage);
  const acceptedLatencies = completedTurns
    .map((turn) => turn.latencyMs)
    .filter((value): value is number => value != null);
  const firstToolCallTimes = ownTurns
    .map((turn) => turn.timeToFirstToolCallMs)
    .filter((value): value is number => value != null);
  const turnDurations = ownTurns
    .map((turn) => (turn.finishedAt != null ? turn.finishedAt - turn.startedAt : null))
    .filter((value): value is number => value != null);

  let wins = 0;
  let losses = 0;
  let draws = 0;
  let forfeits = 0;
  if (outcome?.kind === 'chess') {
    if (outcome.result === 'draw') draws = 1;
    else if (outcome.winner === color) wins = 1;
    else if (outcome.winner) losses = 1;
  } else if (outcome?.kind === 'benchmark' && outcome.forfeitColor === color) {
    forfeits = 1;
  }

  return {
    attemptedToolCalls: toolCallOutcomes.length,
    attemptedMoves: toolCallOutcomes.filter((call) => call.parsedArguments != null).length,
    acceptedMoves: ownMoves.length,
    illegalMoves: illegalCalls.length,
    firstAttemptValid,
    firstAttemptOpportunities: activeTurns.length,
    firstAttemptValidityRate: rate(firstAttemptValid, activeTurns.length),
    overallMoveValidityRate: rate(ownMoves.length, toolCallOutcomes.length),
    averageAttemptsPerSuccessfulMove: rate(attempts.length, ownMoves.length),
    repeatedIllegalMoves: repeatedIllegal,
    failedToolCalls,
    turnsCompleted: completedTurns.length,
    averageTimeToFirstToolCallMs:
      firstToolCallTimes.length
        ? firstToolCallTimes.reduce((sum, value) => sum + value, 0) / firstToolCallTimes.length
        : null,
    averageMoveLatencyMs:
      acceptedLatencies.length
        ? acceptedLatencies.reduce((sum, value) => sum + value, 0) / acceptedLatencies.length
        : null,
    medianMoveLatencyMs: median(acceptedLatencies),
    p95MoveLatencyMs: percentile(acceptedLatencies, 95),
    longestTurnMs: turnDurations.length ? Math.max(...turnDurations) : null,
    totalExecutionMs: turnDurations.reduce((sum, value) => sum + value, 0),
    totalInputTokens: usage.inputTokens,
    totalOutputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    cachedInputTokens: usage.cachedInputTokens,
    estimatedCostUsd: cost,
    costPerSuccessfulMoveUsd:
      cost != null && ownMoves.length > 0 ? cost / ownMoves.length : null,
    tokensPerTurn:
      totalTokens != null && activeTurns.length > 0 ? totalTokens / activeTurns.length : null,
    piecesCaptured: ownMoves.filter((move) => move.captured).length,
    checksDelivered: ownMoves.filter((move) => move.isCheck).length,
    castlingEvents: ownMoves.filter((move) => move.isCastle).length,
    promotions: ownMoves.filter((move) => move.isPromotion).length,
    enPassantCaptures: ownMoves.filter((move) => move.isEnPassant).length,
    wins,
    losses,
    draws,
    forfeits,
    requestRetries: attempts.reduce((sum, attempt) => sum + (attempt.retryCount ?? 0), 0),
    totalRetryBackoffMs: attempts.reduce(
      (sum, attempt) => sum + (attempt.retryDelaysMs ?? []).reduce((inner, ms) => inner + ms, 0),
      0,
    ),
  };
}

export interface MaterialPoint {
  ply: number;
  label: string;
  balance: number;
  white: number;
  black: number;
}

export function materialSeries(moves: MoveRecord[], initialBalance = 0): MaterialPoint[] {
  return [
    { ply: 0, label: 'Start', balance: initialBalance, white: 0, black: 0 },
    ...moves.map((move) => ({
      ply: move.ply,
      label: move.san,
      balance: move.materialWhite - move.materialBlack,
      white: move.materialWhite,
      black: move.materialBlack,
    })),
  ];
}

export interface LatencyPoint {
  ply: number;
  label: string;
  white: number | null;
  black: number | null;
}

export function latencySeries(turns: TurnRecord[]): LatencyPoint[] {
  const points = new Map<number, LatencyPoint>();
  for (const turn of turns) {
    if (turn.status !== 'accepted' || turn.latencyMs == null) continue;
    const ply = turn.plyAtStart + 1;
    const point = points.get(ply) ?? {
      ply,
      label: `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}`,
      white: null,
      black: null,
    };
    point[turn.color] = Math.round(turn.latencyMs);
    points.set(ply, point);
  }
  return [...points.values()].sort((a, b) => a.ply - b.ply);
}

export function cumulativeTokens(
  turns: TurnRecord[],
): Array<{ ply: number; white: number | null; black: number | null }> {
  let white = 0;
  let black = 0;
  let whiteKnown = true;
  let blackKnown = true;
  return turns.map((turn, index) => {
    const usage = aggregateUsage(turn.attempts.map((attempt) => attempt.usage));
    const tokens = usageTotal(usage);
    if (turn.color === 'white') {
      if (tokens == null) whiteKnown = false;
      else white += tokens;
    } else if (tokens == null) {
      blackKnown = false;
    } else {
      black += tokens;
    }
    return { ply: index + 1, white: whiteKnown ? white : null, black: blackKnown ? black : null };
  });
}
