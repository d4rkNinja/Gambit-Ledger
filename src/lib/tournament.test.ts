import { describe, expect, it } from 'vitest';
import { buildRoundRobinSchedule, computeLeaderboard } from '@/lib/tournament';
import type { AgentSnapshot, BenchmarkOutcome, TournamentGameResult } from '@/types';
import { makeAgentMetrics, makeAgentSnapshot, makeOutcome } from '@/test/fixtures';

function snapshot(id: string, overrides: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return makeAgentSnapshot({ id, label: `Agent ${id}`, ...overrides });
}

function game(overrides: Partial<TournamentGameResult> = {}): TournamentGameResult {
  return {
    index: 0,
    benchmarkId: 'benchmark-game',
    whiteEntrantId: 'white',
    blackEntrantId: 'black',
    whiteLabel: 'White',
    blackLabel: 'Black',
    outcome: makeOutcome(),
    metrics: { white: makeAgentMetrics(), black: makeAgentMetrics() },
    durationMs: 1000,
    completedAt: 1,
    ...overrides,
  };
}

const WHITE_WIN: BenchmarkOutcome = makeOutcome({
  kind: 'chess',
  result: 'white',
  winner: 'white',
  reason: 'checkmate',
});

describe('buildRoundRobinSchedule', () => {
  it('creates every pairing and alternates colors', () => {
    const entrants = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const schedule = buildRoundRobinSchedule(entrants, 3);
    expect(schedule).toHaveLength(9);
    const ab = schedule.filter(
      (entry) =>
        (entry.whiteEntrantId === 'a' && entry.blackEntrantId === 'b') ||
        (entry.whiteEntrantId === 'b' && entry.blackEntrantId === 'a'),
    );
    expect(ab).toEqual([
      { whiteEntrantId: 'a', blackEntrantId: 'b' },
      { whiteEntrantId: 'b', blackEntrantId: 'a' },
      { whiteEntrantId: 'a', blackEntrantId: 'b' },
    ]);
  });

  it('normalizes the games per matchup and handles tiny rosters', () => {
    expect(buildRoundRobinSchedule([{ id: 'a' }, { id: 'b' }], 0)).toHaveLength(1);
    expect(buildRoundRobinSchedule([{ id: 'a' }, { id: 'b' }], 1.9)).toHaveLength(1);
    expect(buildRoundRobinSchedule([{ id: 'a' }], 5)).toEqual([]);
    expect(buildRoundRobinSchedule([], 5)).toEqual([]);
  });
});

describe('computeLeaderboard', () => {
  it('aggregates chess results, metrics and forfeits separately', () => {
    const entrants = [snapshot('white'), snapshot('black')];
    const games: TournamentGameResult[] = [
      game({
        index: 0,
        outcome: WHITE_WIN,
        metrics: {
          white: makeAgentMetrics({ acceptedMoves: 2, attemptedToolCalls: 2, averageMoveLatencyMs: 100, totalInputTokens: 60, totalOutputTokens: 40, estimatedCostUsd: 1 }),
          black: makeAgentMetrics({ acceptedMoves: 1, attemptedToolCalls: 2, averageMoveLatencyMs: 300, totalInputTokens: 30, totalOutputTokens: 20, estimatedCostUsd: 0.5 }),
        },
      }),
      game({
        index: 1,
        whiteEntrantId: 'black',
        blackEntrantId: 'white',
        outcome: makeOutcome({ kind: 'chess', result: 'draw', winner: null, reason: 'stalemate' }),
        metrics: {
          white: makeAgentMetrics({ acceptedMoves: 1, attemptedToolCalls: 1, averageMoveLatencyMs: 200, totalInputTokens: 10, totalOutputTokens: 10, estimatedCostUsd: 0.25 }),
          black: makeAgentMetrics({ acceptedMoves: 1, attemptedToolCalls: 1, averageMoveLatencyMs: 400, totalInputTokens: 10, totalOutputTokens: 10, estimatedCostUsd: 0.25 }),
        },
      }),
      game({
        index: 2,
        outcome: makeOutcome({
          kind: 'benchmark',
          result: 'forfeit',
          winner: 'black',
          forfeitColor: 'white',
          reason: 'model-timeout',
        }),
        metrics: {
          white: makeAgentMetrics({ acceptedMoves: 0, attemptedToolCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, estimatedCostUsd: 0 }),
          black: makeAgentMetrics({ acceptedMoves: 0, attemptedToolCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, estimatedCostUsd: 0 }),
        },
      }),
    ];

    const rows = computeLeaderboard(entrants, games);
    const white = rows.find((row) => row.entrantId === 'white')!;
    const black = rows.find((row) => row.entrantId === 'black')!;

    expect(white.games).toBe(3);
    expect(white.wins).toBe(1);
    expect(white.draws).toBe(1);
    expect(white.forfeits).toBe(1);
    expect(white.points).toBe(1.5);
    expect(white.winRate).toBe(0.75);
    expect(white.moveValidity).toBeCloseTo(3 / 3);
    expect(white.averageLatencyMs).toBeCloseTo((100 * 2 + 400) / 3);
    expect(white.tokenEfficiency).toBeCloseTo((60 + 40 + 10 + 10) / 3);
    expect(white.totalCostUsd).toBe(1.25);

    expect(black.games).toBe(3);
    expect(black.losses).toBe(1);
    expect(black.draws).toBe(1);
    expect(black.forfeitWins).toBe(1);
    expect(black.forfeits).toBe(0);
    expect(black.points).toBe(1.5);
    expect(black.winRate).toBe(0.25);
    expect(black.moveValidity).toBeCloseTo(2 / 3);
    expect(black.averageLatencyMs).toBeCloseTo((300 + 200) / 2);
    expect(black.tokenEfficiency).toBeCloseTo((30 + 20 + 10 + 10) / 2);
    expect(black.totalCostUsd).toBe(0.75);
  });

  it('keeps unsupported aggregates null instead of zero', () => {
    const entrants = [snapshot('white'), snapshot('black')];
    const missingTokens = game({
      outcome: WHITE_WIN,
      metrics: {
        white: makeAgentMetrics({ acceptedMoves: 1, attemptedToolCalls: 1, totalInputTokens: null, totalOutputTokens: null, estimatedCostUsd: null }),
        black: makeAgentMetrics({ acceptedMoves: 1, attemptedToolCalls: 1, totalInputTokens: 5, totalOutputTokens: 5, estimatedCostUsd: 1 }),
      },
    });
    const rows = computeLeaderboard(entrants, [missingTokens]);
    const white = rows.find((row) => row.entrantId === 'white')!;
    const black = rows.find((row) => row.entrantId === 'black')!;
    expect(white.tokenEfficiency).toBeNull();
    expect(white.totalCostUsd).toBeNull();
    expect(black.tokenEfficiency).toBe(10);
    expect(black.totalCostUsd).toBe(1);

    expect(computeLeaderboard(entrants, [])[0].winRate).toBeNull();
    expect(computeLeaderboard(entrants, [])[0].totalCostUsd).toBeNull();
  });

  it('attributes results by color when entrant ids are not colors', () => {
    const entrants = [snapshot('white-agent'), snapshot('black-agent')];
    const rows = computeLeaderboard(entrants, [
      game({ whiteEntrantId: 'white-agent', blackEntrantId: 'black-agent', outcome: WHITE_WIN }),
    ]);
    expect(rows.find((row) => row.entrantId === 'white-agent')?.wins).toBe(1);
    expect(rows.find((row) => row.entrantId === 'black-agent')?.losses).toBe(1);
  });
});
