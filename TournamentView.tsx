import { History, Pencil, Play, Plus, RotateCcw, Square, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { MetricStat } from '@/components/common/MetricStat';
import { SectionHeading } from '@/components/common/SectionHeading';
import { StatusDot } from '@/components/common/StatusDot';
import { EntrantDialog } from '@/components/tournament/EntrantDialog';
import { LeaderboardTable } from '@/components/tournament/LeaderboardTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { REASONING_EFFORTS } from '@/lib/constants';
import { cn, formatDuration, timestampLabel } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentConfig, BenchmarkOutcome, RunStatus } from '@/types';

type Tone = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';

const STATUS_LABEL: Record<RunStatus, string> = {
  idle: 'Idle',
  preparing: 'Preparing',
  running: 'Running',
  paused: 'Paused',
  completed: 'Completed',
  aborted: 'Stopped',
};

function statusTone(status: RunStatus): Tone {
  if (status === 'running') return 'success';
  if (status === 'completed') return 'default';
  if (status === 'paused') return 'warning';
  if (status === 'aborted') return 'outline';
  return 'secondary';
}

function effortLabel(effort: AgentConfig['reasoningEffort']): string {
  return REASONING_EFFORTS.find((entry) => entry.value === effort)?.label ?? effort;
}

function summarizeOutcome(
  outcome: BenchmarkOutcome,
  whiteLabel: string,
  blackLabel: string,
): { label: string; tone: Tone; detail: string } {
  if (outcome.kind === 'chess') {
    if (outcome.result === 'draw') {
      return { label: `Draw · ${outcome.reason}`, tone: 'secondary', detail: outcome.detail };
    }
    if (outcome.winner) {
      const winner = outcome.winner === 'white' ? whiteLabel : blackLabel;
      return { label: `${winner} wins · ${outcome.reason}`, tone: 'default', detail: outcome.detail };
    }
    return { label: `Unfinished · ${outcome.reason}`, tone: 'outline', detail: outcome.detail };
  }
  if (outcome.kind === 'aborted') {
    return { label: `Stopped · ${outcome.reason}`, tone: 'outline', detail: outcome.detail };
  }
  if (outcome.result === 'forfeit') {
    const forfeiting = outcome.forfeitColor
      ? outcome.forfeitColor === 'white'
        ? whiteLabel
        : blackLabel
      : 'An agent';
    return { label: `Forfeit · ${forfeiting}`, tone: 'destructive', detail: outcome.detail };
  }
  return { label: `Ended · ${outcome.reason}`, tone: 'outline', detail: outcome.detail };
}

type EntrantDialogState = { mode: 'create' | 'edit'; config: AgentConfig };

export function TournamentView() {
  const tournament = useBenchmarkStore((state) => state.tournament);
  const roster = useBenchmarkStore((state) => state.tournamentEntrants);
  const agents = useBenchmarkStore((state) => state.agents);
  const settings = useBenchmarkStore((state) => state.settings);
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const launchError = useBenchmarkStore((state) => state.launchError);
  const history = useBenchmarkStore((state) => state.history);
  const historyStatus = useBenchmarkStore((state) => state.historyStatus);
  const refreshHistory = useBenchmarkStore((state) => state.refreshHistory);
  const startTournament = useBenchmarkStore((state) => state.startTournament);
  const stopTournament = useBenchmarkStore((state) => state.stopTournament);
  const resetTournamentEntrantsToArena = useBenchmarkStore((state) => state.resetTournamentEntrantsToArena);
  const addTournamentEntrant = useBenchmarkStore((state) => state.addTournamentEntrant);
  const updateTournamentEntrant = useBenchmarkStore((state) => state.updateTournamentEntrant);
  const removeTournamentEntrant = useBenchmarkStore((state) => state.removeTournamentEntrant);
  const openReplay = useBenchmarkStore((state) => state.openReplay);

  const [dialog, setDialog] = useState<EntrantDialogState | null>(null);

  useEffect(() => {
    if (historyStatus === 'idle') void refreshHistory();
  }, [historyStatus, refreshHistory]);

  const status: RunStatus = tournament?.status ?? 'idle';
  const running = tournament?.status === 'running';
  const locked = running;
  const arenaBusy = snapshot?.status === 'running' || snapshot?.status === 'paused';
  const completedGames = tournament?.games.length ?? 0;
  const totalGames = tournament?.schedule.length ?? 0;
  const progress = totalGames ? (completedGames / totalGames) * 100 : 0;
  const entrantCount = tournament?.entrants.length ?? roster.length;

  const historyById = useMemo(() => new Map(history.map((record) => [record.id, record])), [history]);
  const tournamentEntrantsById = useMemo(
    () => new Map((tournament?.entrants ?? []).map((entrant) => [entrant.id, entrant])),
    [tournament?.entrants],
  );

  function entrantName(id: string): string {
    return tournamentEntrantsById.get(id)?.label ?? 'Unknown entrant';
  }

  function entrantModel(id: string): string {
    return tournamentEntrantsById.get(id)?.model ?? 'unknown model';
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="border border-border bg-card" aria-labelledby="tournament-heading">
        <div className="flex flex-wrap items-start justify-between gap-3 px-3 py-3">
          <div className="min-w-0">
            <div className="micro-label mb-1 flex items-center gap-1.5">
              <Trophy className="size-2.5" aria-hidden="true" />
              Round-robin match series
            </div>
            <h1 id="tournament-heading" className="font-serif text-2xl tracking-tight">
              Tournament
            </h1>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">
              Every entrant plays every other entrant. Each pairing alternates colors across{' '}
              {settings.gamesPerMatchup} game{settings.gamesPerMatchup === 1 ? '' : 's'}, and every game is
              saved to history on its own.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button onClick={() => startTournament()} disabled={running || arenaBusy || roster.length < 2}>
              <Play />
              Start
            </Button>
            <Button variant="outline-danger" onClick={stopTournament} disabled={!running}>
              <Square />
              Stop
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          <div className="bg-card px-3 py-2.5">
            <div className="micro-label mb-1">Status</div>
            <div className="flex items-center gap-1.5">
              <StatusDot
                tone={running ? 'live' : status === 'completed' ? 'success' : status === 'aborted' ? 'danger' : 'muted'}
                pulse={running}
              />
              <Badge variant={statusTone(status)}>{STATUS_LABEL[status]}</Badge>
            </div>
          </div>
          <div className="bg-card px-3 py-2.5">
            <MetricStat label="Entrants" value={entrantCount} hint={running ? 'Roster locked' : undefined} />
          </div>
          <div className="bg-card px-3 py-2.5">
            <MetricStat
              label="Games"
              value={`${completedGames} / ${totalGames}`}
              hint={totalGames ? `${Math.round(progress)}% complete` : 'No schedule'}
            />
          </div>
          <div className="bg-card px-3 py-2.5">
            <MetricStat
              label="Started"
              value={tournament?.startedAt ? timestampLabel(tournament.startedAt) : 'Not started'}
              hint={
                tournament?.startedAt && tournament.endedAt
                  ? formatDuration(tournament.endedAt - tournament.startedAt)
                  : undefined
              }
            />
          </div>
        </div>

        {tournament ? (
          <div
            className="h-0.5 bg-secondary"
            role="progressbar"
            aria-label="Tournament games completed"
            aria-valuemin={0}
            aria-valuemax={totalGames}
            aria-valuenow={completedGames}
          >
            <div className="h-full bg-foreground transition-[width] duration-300" style={{ width: `${progress}%` }} />
          </div>
        ) : null}

        {launchError ? (
          <div role="alert" className="border-t border-destructive/30 bg-destructive/[0.04] px-3 py-2 text-[10px] leading-relaxed text-destructive">
            {launchError}
          </div>
        ) : null}
        {tournament?.error ? (
          <div role="alert" className="border-t border-destructive/30 bg-destructive/[0.04] px-3 py-2 text-[10px] leading-relaxed text-destructive">
            Tournament halted: {tournament.error}
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="order-2 flex min-w-0 flex-col gap-3 xl:order-1">
          <section className="border border-border bg-card" aria-label="Tournament roster">
            <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
              <div className="flex items-baseline gap-2">
                <span className="micro-label text-foreground">Roster</span>
                <span className="font-mono text-[9px] text-muted-foreground">{roster.length}</span>
              </div>
              {locked ? <Badge variant="outline">Locked</Badge> : null}
            </div>

            <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDialog({ mode: 'create', config: agents.white })}
                disabled={locked}
              >
                <Plus />
                Entrant
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="Add the Arena White configuration"
                onClick={() => addTournamentEntrant(agents.white)}
                disabled={locked}
              >
                Arena W
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="Add the Arena Black configuration"
                onClick={() => addTournamentEntrant(agents.black)}
                disabled={locked}
              >
                Arena B
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                title="Replace the roster with the Arena White and Black configurations"
                onClick={resetTournamentEntrantsToArena}
                disabled={locked}
              >
                <RotateCcw />
                Reset
              </Button>
            </div>

            {roster.length ? (
              <div className="divide-y divide-border">
                {roster.map((entrant) => (
                  <article key={entrant.id} className="px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[11px] font-medium">
                            {entrant.label || 'Untitled entrant'}
                          </span>
                          <Badge variant={entrant.apiKey ? 'outline' : 'warning'}>
                            {entrant.apiKey ? 'Key set' : 'No key'}
                          </Badge>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[9px] text-muted-foreground">
                          {entrant.model || 'No model'}
                        </div>
                        <div
                          className="mt-0.5 truncate font-mono text-[8px] text-muted-foreground"
                          title={entrant.baseUrl}
                        >
                          {entrant.baseUrl || 'No base URL'}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[8px] text-muted-foreground">
                          <span>effort {effortLabel(entrant.reasoningEffort)}</span>
                          <span>attempts {entrant.maxIllegalAttempts}</span>
                          <span>max out {entrant.maxOutputTokens}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="Edit entrant"
                          aria-label={`Edit ${entrant.label || 'entrant'}`}
                          disabled={locked}
                          onClick={() => setDialog({ mode: 'edit', config: entrant })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="Remove entrant"
                          aria-label={`Remove ${entrant.label || 'entrant'}`}
                          disabled={locked}
                          onClick={() => removeTournamentEntrant(entrant.id)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="px-3 py-6 text-[10px] leading-relaxed text-muted-foreground">
                No entrants yet. Add one from the Arena configurations or create a new entrant.
              </div>
            )}
          </section>

          <section className="border border-border bg-secondary/30 px-3 py-2.5" aria-label="Protocol note">
            <div className="micro-label mb-1 text-foreground">Protocol note</div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Benchmark forfeits are not chess checkmates. An agent that cannot produce a legal move within
              its attempt budget, or that times out, forfeits the game, and the result is recorded as a
              benchmark outcome with its own reason. Leaderboard points include forfeit awards, while W/D/L
              count chess outcomes only; forfeits stay in a separate column.
            </p>
          </section>
        </div>

        <div className="order-1 flex min-w-0 flex-col gap-3 xl:order-2">
          <section className="flex min-w-0 flex-col gap-2" aria-label="Leaderboard">
            <SectionHeading
              index="01"
              title="Leaderboard"
              action={
                <span className="font-mono text-[9px] text-muted-foreground">
                  {tournament ? `${tournament.leaderboard.length} ranked` : 'No tournament'}
                </span>
              }
            />
            {tournament ? (
              <LeaderboardTable rows={tournament.leaderboard} />
            ) : (
              <EmptyState
                title="No tournament yet"
                description="Start a round-robin tournament to fill the leaderboard. Rankings use tournament points first, then chess win rate, move validity, latency, token efficiency and cost."
              />
            )}
          </section>

          {tournament ? (
            <section className="flex min-w-0 flex-col gap-2" aria-label="Schedule">
              <SectionHeading
                index="02"
                title="Schedule"
                action={
                  <span className="font-mono text-[9px] text-muted-foreground">
                    {completedGames} / {totalGames} complete
                  </span>
                }
              />
              <div className="border border-border bg-card">
                <ol className="thin-scroll max-h-[420px] divide-y divide-border overflow-y-auto">
                  {tournament.schedule.map((pairing, index) => {
                    const game = tournament.games.find((entry) => entry.index === index);
                    const state = game ? 'complete' : running && index === tournament.currentGameIndex ? 'current' : 'pending';
                    const record = game ? historyById.get(game.benchmarkId) : undefined;
                    return (
                      <li
                        key={`${pairing.whiteEntrantId}-${pairing.blackEntrantId}-${index}`}
                        className={cn('flex items-center gap-2 px-3 py-2', state === 'current' && 'bg-secondary/60')}
                      >
                        <span className="w-6 shrink-0 font-mono text-[9px] text-muted-foreground">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="w-3 shrink-0 font-mono text-[8px] uppercase text-muted-foreground">W</span>
                            <span className="truncate text-[10px]">{entrantName(pairing.whiteEntrantId)}</span>
                          </div>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="w-3 shrink-0 font-mono text-[8px] uppercase text-muted-foreground">B</span>
                            <span className="truncate text-[10px]">{entrantName(pairing.blackEntrantId)}</span>
                          </div>
                        </div>
                        <Badge variant={state === 'current' ? 'success' : state === 'complete' ? 'secondary' : 'outline'}>
                          {state === 'current' ? 'Current' : state === 'complete' ? 'Complete' : 'Pending'}
                        </Badge>
                        {record && game ? (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            title="Open saved replay"
                            aria-label={`Open replay for game ${index + 1}`}
                            onClick={() => openReplay(record)}
                          >
                            <History />
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>
          ) : null}

          {tournament ? (
            <section className="flex min-w-0 flex-col gap-2" aria-label="Recent results">
              <SectionHeading
                index="03"
                title="Recent results"
                action={
                  <span className="font-mono text-[9px] text-muted-foreground">
                    {tournament.games.length} game{tournament.games.length === 1 ? '' : 's'}
                  </span>
                }
              />
              <div className="border border-border bg-card">
                {tournament.games.length ? (
                  <div className="thin-scroll max-h-[380px] divide-y divide-border overflow-y-auto">
                    {[...tournament.games].reverse().map((game) => {
                      const summary = summarizeOutcome(game.outcome, game.whiteLabel, game.blackLabel);
                      const record = historyById.get(game.benchmarkId);
                      return (
                        <article key={`${game.index}-${game.benchmarkId}`} className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={summary.tone}>{summary.label}</Badge>
                            <span className="ml-auto font-mono text-[8px] text-muted-foreground">
                              {timestampLabel(game.completedAt)} · {formatDuration(game.durationMs)}
                            </span>
                          </div>
                          <div className="mt-1 grid gap-0.5 font-mono text-[9px] leading-relaxed">
                            <div className="flex min-w-0 gap-1.5">
                              <span className="w-3 shrink-0 text-muted-foreground">W</span>
                              <span className="truncate">{entrantModel(game.whiteEntrantId)}</span>
                            </div>
                            <div className="flex min-w-0 gap-1.5">
                              <span className="w-3 shrink-0 text-muted-foreground">B</span>
                              <span className="truncate">{entrantModel(game.blackEntrantId)}</span>
                            </div>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span
                              className="min-w-0 truncate font-mono text-[8px] text-muted-foreground"
                              title={game.benchmarkId}
                            >
                              {game.benchmarkId}
                            </span>
                            {record ? (
                              <Button size="sm" variant="ghost" onClick={() => openReplay(record)}>
                                Replay
                              </Button>
                            ) : null}
                          </div>
                          {summary.detail ? (
                            <p
                              className="mt-1 line-clamp-2 text-[9px] leading-relaxed text-muted-foreground"
                              title={summary.detail}
                            >
                              {summary.detail}
                            </p>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-3 py-6 text-[10px] text-muted-foreground">
                    No games have finished yet. Results appear here as each pairing completes.
                  </div>
                )}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <EntrantDialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        mode={dialog?.mode ?? 'create'}
        initialConfig={dialog?.config ?? agents.white}
        onSubmit={(config) => {
          if (!dialog) return;
          if (dialog.mode === 'create') addTournamentEntrant(config);
          else updateTournamentEntrant(config.id, config);
        }}
      />
    </div>
  );
}
