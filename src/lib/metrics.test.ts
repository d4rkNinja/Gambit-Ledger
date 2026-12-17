import { describe, expect, it } from 'vitest';
import {
  EMPTY_USAGE,
  addUsage,
  aggregateUsage,
  computeAgentMetrics,
  cumulativeTokens,
  estimateCost,
  latencySeries,
  materialSeries,
  normalizeUsage,
  sumNullable,
  usageTotal,
} from '@/lib/metrics';
import type { AgentColor, BenchmarkOutcome, MoveRecord, TurnRecord } from '@/types';
import {
  failureResponse,
  makeAgentConfig,
  makeAttempt,
  makeMoveRecord,
  makeOutcome,
  makeTurn,
  makeUsage,
  successResponse,
} from '@/test/fixtures';

function acceptedTurn(
  latency: number,
  color: AgentColor,
  attempts: TurnRecord['attempts'],
  overrides: Partial<TurnRecord> = {},
): TurnRecord {
  return makeTurn({
    id: `turn-${color}-${latency}`,
    color,
    status: 'accepted',
    latencyMs: latency,
    startedAt: 1000,
    finishedAt: 1000 + latency,
    attempts,
    ...overrides,
  });
}

function validAttempt(overrides = {}) {
  return makeAttempt({ response: successResponse('e2', 'e4', 'e4'), ...overrides });
}

function illegalAttempt(overrides = {}) {
  return makeAttempt({ response: failureResponse(), failureKind: 'illegal-move', ...overrides });
}

describe('usage normalization', () => {
  it('maps missing and non-finite values to null while keeping zero', () => {
    expect(normalizeUsage(undefined)).toEqual(EMPTY_USAGE);
    expect(normalizeUsage(null)).toEqual(EMPTY_USAGE);
    expect(normalizeUsage({ inputTokens: Number.NaN, outputTokens: Infinity, totalTokens: 0 })).toEqual({
      ...EMPTY_USAGE,
      totalTokens: 0,
    });
    expect(normalizeUsage({ inputTokens: 12, requests: 1 })).toEqual({
      ...EMPTY_USAGE,
      inputTokens: 12,
      requests: 1,
    });
  });

  it('sums only the available values', () => {
    expect(sumNullable([])).toBeNull();
    expect(sumNullable([null, null])).toBeNull();
    expect(sumNullable([1, null, 2])).toBe(3);
    expect(sumNullable([0])).toBe(0);
  });

  it('adds and aggregates usages without inventing zeros', () => {
    const a = makeUsage({ inputTokens: 10, outputTokens: 5 });
    const b = makeUsage({ inputTokens: null, outputTokens: 7, reasoningTokens: 3 });
    expect(addUsage(a, b)).toEqual({
      ...EMPTY_USAGE,
      inputTokens: 10,
      outputTokens: 12,
      reasoningTokens: 3,
    });
    // aggregateUsage is strict: a field survives only when every active usage reports it.
    expect(aggregateUsage([a, b])).toEqual({ ...EMPTY_USAGE, outputTokens: 12 });
    expect(aggregateUsage([a])).toEqual(a);
    expect(aggregateUsage([])).toEqual(EMPTY_USAGE);
    expect(aggregateUsage([makeUsage()])).toEqual(EMPTY_USAGE);
    expect(addUsage(makeUsage(), makeUsage())).toEqual(EMPTY_USAGE);
  });

  it('derives a total only when one can be justified', () => {
    expect(usageTotal(makeUsage({ totalTokens: 42, inputTokens: 1 }))).toBe(42);
    expect(usageTotal(makeUsage({ inputTokens: 10, outputTokens: 4 }))).toBe(14);
    expect(usageTotal(makeUsage({ outputTokens: 4 }))).toBe(4);
    expect(usageTotal(makeUsage())).toBeNull();
  });
});

describe('cost estimation', () => {
  it('returns null when pricing is unavailable', () => {
    expect(estimateCost(makeAgentConfig(), makeUsage({ inputTokens: 1000, outputTokens: 1000 }))).toBeNull();
  });

  it('charges input and output at the configured rates', () => {
    const config = makeAgentConfig({ inputPricePerMillion: 2, outputPricePerMillion: 4 });
    expect(estimateCost(config, makeUsage({ inputTokens: 1_000_000, outputTokens: 500_000 }))).toBe(4);
  });

  it('uses the cached rate when present and falls back to the input rate otherwise', () => {
    const usage = makeUsage({ inputTokens: 1_000_000, cachedInputTokens: 250_000, outputTokens: 500_000 });
    expect(
      estimateCost(makeAgentConfig({ inputPricePerMillion: 2, outputPricePerMillion: 4, cachedInputPricePerMillion: 1 }), usage),
    ).toBe(3.75);
    expect(
      estimateCost(makeAgentConfig({ inputPricePerMillion: 2, outputPricePerMillion: 4 }), usage),
    ).toBe(4);
  });

  it('returns null when no token counts exist', () => {
    const config = makeAgentConfig({ inputPricePerMillion: 2, outputPricePerMillion: 4 });
    expect(estimateCost(config, makeUsage())).toBeNull();
  });
});

describe('computeAgentMetrics', () => {
  it('returns null rates and token values when nothing happened', () => {
    const metrics = computeAgentMetrics('white', [], [], makeAgentConfig(), null);
    expect(metrics.firstAttemptValidityRate).toBeNull();
    expect(metrics.overallMoveValidityRate).toBeNull();
    expect(metrics.averageAttemptsPerSuccessfulMove).toBeNull();
    expect(metrics.medianMoveLatencyMs).toBeNull();
    expect(metrics.p95MoveLatencyMs).toBeNull();
    expect(metrics.totalInputTokens).toBeNull();
    expect(metrics.totalOutputTokens).toBeNull();
    expect(metrics.estimatedCostUsd).toBeNull();
    expect(metrics.costPerSuccessfulMoveUsd).toBeNull();
    expect(metrics.tokensPerTurn).toBeNull();
    expect(metrics.totalExecutionMs).toBe(0);
    expect(metrics.wins).toBe(0);
    expect(metrics.losses).toBe(0);
    expect(metrics.draws).toBe(0);
    expect(metrics.forfeits).toBe(0);
  });

  it('computes legality rates and latency statistics', () => {
    const turns = [
      acceptedTurn(100, 'white', [validAttempt()]),
      acceptedTurn(300, 'white', [illegalAttempt(), validAttempt({ attemptNumber: 2 })]),
      acceptedTurn(50, 'black', [validAttempt()]),
    ];
    const moves: MoveRecord[] = [
      makeMoveRecord({ id: 'm1', ply: 1, color: 'white' }),
      makeMoveRecord({ id: 'm2', ply: 3, color: 'white' }),
    ];
    const metrics = computeAgentMetrics('white', turns, moves, makeAgentConfig(), null);
    expect(metrics.turnsCompleted).toBe(2);
    expect(metrics.attemptedToolCalls).toBe(3);
    expect(metrics.acceptedMoves).toBe(2);
    expect(metrics.illegalMoves).toBe(1);
    expect(metrics.failedToolCalls).toBe(1);
    expect(metrics.firstAttemptValid).toBe(1);
    expect(metrics.firstAttemptOpportunities).toBe(2);
    expect(metrics.firstAttemptValidityRate).toBe(0.5);
    expect(metrics.overallMoveValidityRate).toBeCloseTo(2 / 3);
    expect(metrics.averageAttemptsPerSuccessfulMove).toBe(1.5);
    expect(metrics.averageMoveLatencyMs).toBe(200);
    expect(metrics.medianMoveLatencyMs).toBe(200);
    expect(metrics.p95MoveLatencyMs).toBe(300);
    expect(metrics.longestTurnMs).toBe(300);
    expect(metrics.totalExecutionMs).toBe(400);
    expect(metrics.averageTimeToFirstToolCallMs).toBe(10);
  });

  it('aggregates tokens but leaves unsupported values null', () => {
    const turns = [
      acceptedTurn(10, 'white', [
        validAttempt({ usage: makeUsage({ inputTokens: 10, outputTokens: 5, reasoningTokens: 1 }) }),
        validAttempt({ usage: makeUsage({ inputTokens: 20, outputTokens: 7, reasoningTokens: 2 }) }),
      ]),
    ];
    const metrics = computeAgentMetrics('white', turns, [makeMoveRecord({ color: 'white' })], makeAgentConfig(), null);
    expect(metrics.totalInputTokens).toBe(30);
    expect(metrics.totalOutputTokens).toBe(12);
    expect(metrics.reasoningTokens).toBe(3);
    expect(metrics.cachedInputTokens).toBeNull();
    expect(metrics.tokensPerTurn).toBe(42);

    const partial = [
      acceptedTurn(10, 'white', [
        validAttempt({ usage: makeUsage({ inputTokens: 10 }) }),
        validAttempt({ usage: makeUsage({ outputTokens: 5 }) }),
      ]),
    ];
    const partialMetrics = computeAgentMetrics('white', partial, [], makeAgentConfig(), null);
    expect(partialMetrics.totalInputTokens).toBeNull();
    expect(partialMetrics.totalOutputTokens).toBeNull();
  });

  it('reports cost only when pricing exists', () => {
    const turns = [
      acceptedTurn(10, 'white', [validAttempt({ usage: makeUsage({ inputTokens: 1_000_000, outputTokens: 0 }) })]),
      acceptedTurn(20, 'white', [validAttempt({ usage: makeUsage({ inputTokens: 1_000_000, outputTokens: 0 }) })]),
    ];
    const moves = [makeMoveRecord({ id: 'm1', color: 'white' }), makeMoveRecord({ id: 'm2', color: 'white' })];
    const priced = computeAgentMetrics(
      'white',
      turns,
      moves,
      makeAgentConfig({ inputPricePerMillion: 2, outputPricePerMillion: 4 }),
      null,
    );
    expect(priced.estimatedCostUsd).toBe(4);
    expect(priced.costPerSuccessfulMoveUsd).toBe(2);

    const unpriced = computeAgentMetrics('white', turns, moves, makeAgentConfig(), null);
    expect(unpriced.estimatedCostUsd).toBeNull();
    expect(unpriced.costPerSuccessfulMoveUsd).toBeNull();
  });

  it('sums request retries and retry backoff across attempts', () => {
    const turns = [
      acceptedTurn(100, 'white', [
        validAttempt({ retryCount: 2, retryDelaysMs: [5, 10] }),
        validAttempt({ attemptNumber: 2, retryCount: 1, retryDelaysMs: [7] }),
      ]),
      acceptedTurn(50, 'black', [validAttempt({ retryCount: 4, retryDelaysMs: [100] })]),
      acceptedTurn(80, 'white', [validAttempt()]),
    ];
    const metrics = computeAgentMetrics('white', turns, [], makeAgentConfig(), null);
    expect(metrics.requestRetries).toBe(3);
    expect(metrics.totalRetryBackoffMs).toBe(22);

    const blackMetrics = computeAgentMetrics('black', turns, [], makeAgentConfig(), null);
    expect(blackMetrics.requestRetries).toBe(4);
    expect(blackMetrics.totalRetryBackoffMs).toBe(100);

    const empty = computeAgentMetrics('white', [], [], makeAgentConfig(), null);
    expect(empty.requestRetries).toBe(0);
    expect(empty.totalRetryBackoffMs).toBe(0);
  });

  it('separates chess results from benchmark forfeits', () => {
    const turns = [acceptedTurn(10, 'white', [validAttempt()])];
    const whiteWin: BenchmarkOutcome = makeOutcome({ kind: 'chess', result: 'white', winner: 'white', reason: 'checkmate' });
    expect(computeAgentMetrics('white', turns, [], makeAgentConfig(), whiteWin).wins).toBe(1);
    expect(computeAgentMetrics('black', turns, [], makeAgentConfig(), whiteWin).losses).toBe(1);

    const draw = makeOutcome({ kind: 'chess', result: 'draw', winner: null });
    expect(computeAgentMetrics('white', turns, [], makeAgentConfig(), draw).draws).toBe(1);

    const forfeit = makeOutcome({ kind: 'benchmark', result: 'forfeit', winner: 'black', forfeitColor: 'white', reason: 'model-timeout' });
    expect(computeAgentMetrics('white', turns, [], makeAgentConfig(), forfeit).forfeits).toBe(1);
    expect(computeAgentMetrics('black', turns, [], makeAgentConfig(), forfeit).forfeits).toBe(0);

    const aborted = makeOutcome({ kind: 'aborted', result: 'aborted', winner: null, reason: 'user-stopped' });
    expect(computeAgentMetrics('white', turns, [], makeAgentConfig(), aborted).forfeits).toBe(0);
    expect(computeAgentMetrics('white', turns, [], makeAgentConfig(), aborted).wins).toBe(0);
  });
});

describe('series builders', () => {
  it('builds a material series starting from the initial point', () => {
    const series = materialSeries([
      makeMoveRecord({ ply: 1, san: 'e4', materialWhite: 39, materialBlack: 39 }),
      makeMoveRecord({ ply: 2, san: 'd5', materialWhite: 39, materialBlack: 39 }),
      makeMoveRecord({ ply: 3, san: 'exd5', materialWhite: 39, materialBlack: 38 }),
    ]);
    expect(series).toHaveLength(4);
    expect(series[0]).toEqual({ ply: 0, label: 'Start', balance: 0, white: 0, black: 0 });
    expect(series[3]).toEqual({ ply: 3, label: 'exd5', balance: 1, white: 39, black: 38 });
  });

  it('groups accepted turn latencies by ply and skips unfinished turns', () => {
    const turns = [
      makeTurn({ id: 't1', color: 'white', plyAtStart: 0, latencyMs: 12.6, status: 'accepted' }),
      makeTurn({ id: 't2', color: 'black', plyAtStart: 1, latencyMs: 99, status: 'accepted' }),
      makeTurn({ id: 't3', color: 'white', plyAtStart: 2, latencyMs: null, status: 'failed' }),
    ];
    expect(latencySeries(turns)).toEqual([
      { ply: 1, label: '1.', white: 13, black: null },
      { ply: 2, label: '1...', white: null, black: 99 },
    ]);
  });

  it('accumulates tokens per color', () => {
    const turns = [
      makeTurn({ id: 't1', color: 'white', attempts: [makeAttempt({ usage: makeUsage({ inputTokens: 5 }) })] }),
      makeTurn({ id: 't2', color: 'black', attempts: [makeAttempt({ usage: makeUsage({ inputTokens: 7 }) })] }),
      makeTurn({ id: 't3', color: 'white', attempts: [makeAttempt({ usage: makeUsage({ inputTokens: 3 }) })] }),
    ];
    expect(cumulativeTokens(turns)).toEqual([
      { ply: 1, white: 5, black: 0 },
      { ply: 2, white: 5, black: 7 },
      { ply: 3, white: 8, black: 7 },
    ]);
  });
});
