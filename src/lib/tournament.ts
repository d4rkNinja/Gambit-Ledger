import type {
  AgentSnapshot,
  TournamentGameResult,
  TournamentLeaderboardRow,
} from '@/types';

export interface ScheduleEntry {
  whiteEntrantId: string;
  blackEntrantId: string;
}

export function buildRoundRobinSchedule(
  entrants: Array<{ id: string }>,
  gamesPerMatchup: number,
): ScheduleEntry[] {
  const games = Math.max(1, Math.floor(gamesPerMatchup));
  const schedule: ScheduleEntry[] = [];
  for (let first = 0; first < entrants.length; first += 1) {
    for (let second = first + 1; second < entrants.length; second += 1) {
      for (let gameIndex = 0; gameIndex < games; gameIndex += 1) {
        const swap = gameIndex % 2 === 1;
        schedule.push({
          whiteEntrantId: swap ? entrants[second].id : entrants[first].id,
          blackEntrantId: swap ? entrants[first].id : entrants[second].id,
        });
      }
    }
  }
  return schedule;
}

interface Accumulator {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  forfeitWins: number;
  points: number;
  accepted: number;
  attempted: number;
  latencyWeighted: number;
  latencyMoves: number;
  tokens: number;
  tokensAvailable: boolean;
  cost: number;
  costAvailable: boolean;
}

function emptyAccumulator(): Accumulator {
  return {
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    forfeits: 0,
    forfeitWins: 0,
    points: 0,
    accepted: 0,
    attempted: 0,
    latencyWeighted: 0,
    latencyMoves: 0,
    tokens: 0,
    tokensAvailable: true,
    cost: 0,
    costAvailable: true,
  };
}

export function computeLeaderboard(
  entrants: AgentSnapshot[],
  games: TournamentGameResult[],
): TournamentLeaderboardRow[] {
  const accumulators = new Map<string, Accumulator>();
  for (const entrant of entrants) accumulators.set(entrant.id, emptyAccumulator());

  for (const game of games) {
    const { outcome } = game;
    const participants: Array<{ id: string; color: 'white' | 'black' }> = [
      { id: game.whiteEntrantId, color: 'white' },
      { id: game.blackEntrantId, color: 'black' },
    ];
    for (const participant of participants) {
      const acc = accumulators.get(participant.id);
      if (!acc) continue;
      acc.games += 1;
      const metrics = game.metrics[participant.color];
      acc.accepted += metrics.acceptedMoves;
      acc.attempted += metrics.attemptedToolCalls;
      if (metrics.averageMoveLatencyMs != null && metrics.acceptedMoves > 0) {
        acc.latencyWeighted += metrics.averageMoveLatencyMs * metrics.acceptedMoves;
        acc.latencyMoves += metrics.acceptedMoves;
      }
      const tokens =
        metrics.totalInputTokens != null || metrics.totalOutputTokens != null
          ? (metrics.totalInputTokens ?? 0) + (metrics.totalOutputTokens ?? 0)
          : null;
      if (tokens == null) acc.tokensAvailable = false;
      else acc.tokens += tokens;
      if (metrics.estimatedCostUsd == null) acc.costAvailable = false;
      else acc.cost += metrics.estimatedCostUsd;

      if (outcome.kind === 'chess') {
        if (outcome.result === 'draw') {
          acc.draws += 1;
          acc.points += 0.5;
        } else if (outcome.winner === participant.color) {
          acc.wins += 1;
          acc.points += 1;
        } else if (outcome.winner) {
          acc.losses += 1;
        }
      } else if (outcome.kind === 'benchmark') {
        if (outcome.forfeitColor === participant.color) {
          acc.forfeits += 1;
        } else if (outcome.winner === participant.color) {
          acc.forfeitWins += 1;
          acc.points += 1;
        }
      }
    }
  }

  const rows: TournamentLeaderboardRow[] = entrants.map((entrant) => {
    const acc = accumulators.get(entrant.id) ?? emptyAccumulator();
    const chessGames = acc.wins + acc.losses + acc.draws;
    return {
      entrantId: entrant.id,
      label: entrant.label,
      model: entrant.model,
      games: acc.games,
      wins: acc.wins,
      losses: acc.losses,
      draws: acc.draws,
      forfeits: acc.forfeits,
      forfeitWins: acc.forfeitWins,
      points: acc.points,
      winRate: chessGames ? (acc.wins + acc.draws * 0.5) / chessGames : null,
      moveValidity: acc.attempted ? acc.accepted / acc.attempted : null,
      averageLatencyMs: acc.latencyMoves ? acc.latencyWeighted / acc.latencyMoves : null,
      tokenEfficiency: acc.tokensAvailable && acc.accepted ? acc.tokens / acc.accepted : null,
      totalCostUsd: acc.costAvailable && acc.games ? acc.cost : null,
    };
  });

  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      (b.winRate ?? -1) - (a.winRate ?? -1) ||
      (b.moveValidity ?? -1) - (a.moveValidity ?? -1) ||
      (a.averageLatencyMs ?? Number.POSITIVE_INFINITY) -
        (b.averageLatencyMs ?? Number.POSITIVE_INFINITY) ||
      (a.tokenEfficiency ?? Number.POSITIVE_INFINITY) -
        (b.tokenEfficiency ?? Number.POSITIVE_INFINITY) ||
      (a.totalCostUsd ?? Number.POSITIVE_INFINITY) - (b.totalCostUsd ?? Number.POSITIVE_INFINITY),
  );
}
