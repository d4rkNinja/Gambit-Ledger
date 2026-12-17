import { useMemo, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/common/EmptyState';
import { MetricStat } from '@/components/common/MetricStat';
import { OutcomeBanner } from '@/components/common/OutcomeBanner';
import { Badge } from '@/components/ui/badge';
import { LeaderboardTable } from '@/components/tournament/LeaderboardTable';
import { themePalette } from '@/design/tokens';
import {
  computeAgentMetrics,
  cumulativeTokens,
  latencySeries,
  materialSeries,
} from '@/lib/metrics';
import {
  formatDuration,
  formatNumber,
  formatPercent,
  formatUsd,
} from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type {
  AgentColor,
  AgentConfig,
  AgentMetrics,
  AgentSnapshot,
} from '@/types';

const palette = themePalette();

const axisProps = {
  stroke: palette.muted,
  tick: { fill: palette.muted, fontSize: 9, fontFamily: 'var(--font-mono)' },
  tickLine: false,
  axisLine: { stroke: palette.grid },
};

const tooltipStyle = {
  backgroundColor: palette.tooltipBg,
  border: `1px solid ${palette.tooltipBorder}`,
  borderRadius: 3,
  fontSize: 10,
  fontFamily: 'var(--font-mono)',
  color: palette.ink,
};

function ChartPanel({
  title,
  note,
  children,
  empty,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <section className="min-w-0 border border-border bg-card">
      <div className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2.5">
        <h2 className="micro-label text-foreground">{title}</h2>
      </div>
      {empty ? (
        <div className="flex h-[210px] items-center justify-center px-4 text-center font-mono text-micro text-muted-foreground">
          No data available yet.
        </div>
      ) : (
        <div className="h-[210px] w-full px-2 pb-1 pt-3">{children}</div>
      )}
      {note ? <div className="border-t border-border px-3 py-2 text-micro leading-relaxed text-muted-foreground">{note}</div> : null}
    </section>
  );
}

function configFromSnapshot(agent: AgentSnapshot): AgentConfig {
  return { ...agent, apiKey: '' };
}

function boardMaterial(board: (string | null)[][]): number {
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let balance = 0;
  for (const rank of board) {
    for (const piece of rank) {
      if (!piece) continue;
      const value = values[piece.toLowerCase()] ?? 0;
      balance += piece === piece.toUpperCase() ? value : -value;
    }
  }
  return balance;
}

function comparisonRows(metrics: AgentMetrics): Array<[string, string]> {
  return [
    ['Accepted moves', formatNumber(metrics.acceptedMoves)],
    ['Tool calls', formatNumber(metrics.attemptedToolCalls)],
    ['Illegal moves', formatNumber(metrics.illegalMoves)],
    ['First-attempt validity', formatPercent(metrics.firstAttemptValidityRate)],
    ['Overall validity', formatPercent(metrics.overallMoveValidityRate)],
    ['Avg. attempts / success', formatNumber(metrics.averageAttemptsPerSuccessfulMove, 2)],
    ['Median latency', formatDuration(metrics.medianMoveLatencyMs)],
    ['P95 latency', formatDuration(metrics.p95MoveLatencyMs)],
    ['Input tokens', formatNumber(metrics.totalInputTokens)],
    ['Output tokens', formatNumber(metrics.totalOutputTokens)],
    ['Estimated cost', formatUsd(metrics.estimatedCostUsd)],
    ['Checks delivered', formatNumber(metrics.checksDelivered)],
    ['Pieces captured', formatNumber(metrics.piecesCaptured)],
    ['Forfeits', formatNumber(metrics.forfeits)],
  ];
}

export function AnalyticsView() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const replayRecord = useBenchmarkStore((state) => state.replayRecord);
  const history = useBenchmarkStore((state) => state.history);
  const tournament = useBenchmarkStore((state) => state.tournament);

  const record = replayRecord ?? snapshot?.record ?? (!snapshot ? history[0] ?? null : null);
  const turns = record?.turns ?? snapshot?.turns ?? [];
  const moves = record?.moves ?? snapshot?.moves ?? [];
  const outcome = record?.outcome ?? snapshot?.outcome ?? null;
  const agents = record?.agents ?? snapshot?.agents ?? null;
  const stateHistory = record?.stateHistory ?? snapshot?.stateHistory ?? [];

  const metrics = useMemo<Record<AgentColor, AgentMetrics> | null>(() => {
    if (record) return record.metrics;
    if (!snapshot || !agents) return null;
    return {
      white: computeAgentMetrics('white', turns, moves, configFromSnapshot(agents.white), outcome),
      black: computeAgentMetrics('black', turns, moves, configFromSnapshot(agents.black), outcome),
    };
  }, [agents, moves, outcome, record, snapshot, turns]);

  const latency = useMemo(() => latencySeries(turns), [turns]);
  const tokens = useMemo(() => cumulativeTokens(turns), [turns]);
  const material = useMemo(() => {
    const initialBalance = stateHistory[0] ? boardMaterial(stateHistory[0].board) : 0;
    return materialSeries(moves, initialBalance);
  }, [moves, stateHistory]);

  const validityData = metrics
    ? [
        { name: 'White', accepted: metrics.white.acceptedMoves, illegal: metrics.white.illegalMoves, failed: metrics.white.failedToolCalls },
        { name: 'Black', accepted: metrics.black.acceptedMoves, illegal: metrics.black.illegalMoves, failed: metrics.black.failedToolCalls },
      ]
    : [];

  const costData = metrics
    ? [
        { name: 'White', cost: metrics.white.estimatedCostUsd },
        { name: 'Black', cost: metrics.black.estimatedCostUsd },
      ]
    : [];
  const costsAvailable = costData.length > 0 && costData.every((entry) => entry.cost != null);

  const distribution = useMemo(() => {
    const records = new Map<string, (typeof history)[number]>();
    if (record) records.set(record.id, record);
    for (const entry of history) records.set(entry.id, entry);
    const counts = new Map<string, number>([
      ['White win', 0],
      ['Black win', 0],
      ['Draw', 0],
      ['Forfeit', 0],
      ['Stopped / unfinished', 0],
    ]);
    for (const entry of records.values()) {
      const result = entry.outcome;
      if (result.kind === 'chess') {
        if (result.result === 'white') counts.set('White win', (counts.get('White win') ?? 0) + 1);
        else if (result.result === 'black') counts.set('Black win', (counts.get('Black win') ?? 0) + 1);
        else counts.set('Draw', (counts.get('Draw') ?? 0) + 1);
      } else if (result.kind === 'benchmark' && result.result === 'forfeit') {
        counts.set('Forfeit', (counts.get('Forfeit') ?? 0) + 1);
      } else {
        counts.set('Stopped / unfinished', (counts.get('Stopped / unfinished') ?? 0) + 1);
      }
    }
    return [...counts.entries()].map(([name, value]) => ({ name, value }));
  }, [history, record]);

  const distributionTotal = distribution.reduce((sum, entry) => sum + entry.value, 0);
  const pieColors = palette.pie;
  const averageLatency = useMemo(() => {
    if (!metrics) return null;
    const values = [metrics.white.averageMoveLatencyMs, metrics.black.averageMoveLatencyMs].filter(
      (value): value is number => value != null,
    );
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  }, [metrics]);
  const combinedCost =
    metrics && metrics.white.estimatedCostUsd != null && metrics.black.estimatedCostUsd != null
      ? metrics.white.estimatedCostUsd + metrics.black.estimatedCostUsd
      : null;
  const sourceLabel = replayRecord
    ? 'Replay record'
    : record
      ? 'Saved benchmark'
      : snapshot
        ? 'Live run'
        : 'Latest saved benchmark';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-2">
        <div>
          <div className="micro-label mb-1">Benchmark analytics</div>
          <h1 className="font-serif text-display tracking-tight">Reasoning and execution signals</h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{sourceLabel}</Badge>
          {record ? <span className="font-mono text-micro text-muted-foreground">{record.id.slice(0, 12)}</span> : null}
        </div>
      </div>

      {record || snapshot ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="border border-border bg-card p-3">
              <MetricStat label="Plies" value={moves.length} hint={outcome ? outcome.reason : 'in progress'} />
            </div>
            <div className="border border-border bg-card p-3">
              <MetricStat
                label="Duration"
                value={formatDuration(record?.durationMs ?? turns.reduce((sum, turn) => sum + (turn.latencyMs ?? 0), 0))}
                hint={`${turns.length} turns`}
              />
            </div>
            <div className="border border-border bg-card p-3">
              <MetricStat label="Avg. move latency" value={formatDuration(averageLatency)} hint="accepted moves" />
            </div>
            <div className="border border-border bg-card p-3">
              <MetricStat label="Estimated cost" value={formatUsd(combinedCost)} hint="requires pricing" />
            </div>
          </div>

          <OutcomeBanner outcome={outcome} />

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <ChartPanel title="Move validity" note="Accepted moves versus rejected illegal moves and other failed tool calls." empty={!validityData.length}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={validityData} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="name" {...axisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: palette.grid, fillOpacity: 0.25 }} />
                  <Bar dataKey="accepted" name="Accepted" fill={palette.ink} radius={[2, 2, 0, 0]} />
                  <Bar dataKey="illegal" name="Illegal" fill={palette.muted} radius={[2, 2, 0, 0]} />
                  <Bar dataKey="failed" name="Other failed" fill={palette.bar} radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Latency per turn" note="Wall-clock time from turn start to the first accepted move." empty={!latency.length}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={latency} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} tickFormatter={(value) => `${Math.round(Number(value) / 1000)}s`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatDuration(Number(value))} />
                  <Line type="monotone" dataKey="white" name="White" stroke={palette.ink} strokeWidth={1.5} dot={false} connectNulls />
                  <Line type="monotone" dataKey="black" name="Black" stroke={palette.muted} strokeWidth={1.5} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Cumulative token consumption" note="Input plus output tokens reported by the provider, accumulated per agent." empty={!tokens.length}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={tokens} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="ply" {...axisProps} />
                  <YAxis {...axisProps} tickFormatter={(value) => formatNumber(Number(value))} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="white" name="White" stroke={palette.ink} fill={palette.ink} fillOpacity={0.12} strokeWidth={1.4} />
                  <Area type="monotone" dataKey="black" name="Black" stroke={palette.muted} fill={palette.muted} fillOpacity={0.10} strokeWidth={1.4} />
                </AreaChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Material balance" note="Positive values favor White. Values come from the board after each accepted move." empty={!moves.length}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={material} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
                  <YAxis {...axisProps} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <ReferenceLine y={0} stroke={palette.grid} />
                  <Line type="stepAfter" dataKey="balance" name="White − Black" stroke={palette.ink} strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>
          </div>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_1fr]">
            <section className="border border-border bg-card">
              <div className="border-b border-border px-3 py-2.5">
                <h2 className="micro-label text-foreground">Model comparison</h2>
              </div>
              {agents && metrics ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="micro-label px-3 py-2 font-normal">Metric</th>
                        {(['white', 'black'] as AgentColor[]).map((color) => (
                          <th key={color} className="micro-label px-3 py-2 font-normal">
                            {color} · {agents[color].model}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {comparisonRows(metrics.white).map(([label], index) => (
                        <tr key={label} className="border-b border-border last:border-b-0">
                          <td className="px-3 py-1.5 text-micro text-muted-foreground">{label}</td>
                          <td className="px-3 py-1.5 font-mono text-micro">{comparisonRows(metrics.white)[index][1]}</td>
                          <td className="px-3 py-1.5 font-mono text-micro">{comparisonRows(metrics.black)[index][1]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-3 py-6 text-micro text-muted-foreground">Agent metrics are unavailable.</div>
              )}
            </section>

            <section className="border border-border bg-card">
              <div className="border-b border-border px-3 py-2.5">
                <h2 className="micro-label text-foreground">Cost comparison</h2>
              </div>
              {costsAvailable ? (
                <div className="h-[220px] px-2 py-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costData} margin={{ top: 4, right: 12, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
                      <XAxis dataKey="name" {...axisProps} />
                      <YAxis {...axisProps} tickFormatter={(value) => `$${Number(value).toFixed(2)}`} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatUsd(Number(value))} />
                      <Bar dataKey="cost" name="Estimated cost" fill={palette.ink} radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="px-3 py-6">
                  <div className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">Cost unavailable</div>
                  <p className="mt-1.5 max-w-md text-micro leading-relaxed text-muted-foreground">
                    Supply input and output pricing in each agent's cost settings. Unavailable provider metrics are never shown as zero.
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-micro">
                    <span>White: {formatUsd(metrics?.white.estimatedCostUsd)}</span>
                    <span>Black: {formatUsd(metrics?.black.estimatedCostUsd)}</span>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      ) : (
        <EmptyState
          title="No benchmark data"
          description="Run a match or open a saved benchmark to populate the analytics dashboard."
        />
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[0.9fr_1.4fr]">
        <section className="border border-border bg-card">
          <div className="border-b border-border px-3 py-2.5">
            <h2 className="micro-label text-foreground">Win / loss / draw distribution</h2>
          </div>
          {distributionTotal ? (
            <div className="grid grid-cols-[150px_1fr] items-center gap-1 p-3">
              <div className="h-[150px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={36} outerRadius={62} stroke={palette.tooltipBg} strokeWidth={2}>
                      {distribution.map((entry, index) => (
                        <Cell key={entry.name} fill={pieColors[index % pieColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid gap-1.5">
                {distribution.map((entry, index) => (
                  <div key={entry.name} className="flex items-center gap-2 font-mono text-micro">
                    <span className="size-2 shrink-0" style={{ backgroundColor: pieColors[index % pieColors.length] }} />
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{entry.name}</span>
                    <span>{entry.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="px-3 py-6 text-micro text-muted-foreground">No saved games to summarize.</div>
          )}
        </section>

        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="micro-label text-foreground">Tournament leaderboard</h2>
            <Badge variant="outline">{tournament?.status ?? 'none'}</Badge>
          </div>
          <LeaderboardTable rows={tournament?.leaderboard ?? []} compact />
        </section>
      </div>
    </div>
  );
}
