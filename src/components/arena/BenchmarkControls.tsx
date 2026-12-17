import { ArrowLeftRight, Pause, Play, RotateCcw, Square, StepForward } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useBenchmarkStore } from '@/store/benchmarkStore';

export function BenchmarkControls() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const tournament = useBenchmarkStore((state) => state.tournament);
  const settings = useBenchmarkStore((state) => state.settings);
  const launchError = useBenchmarkStore((state) => state.launchError);
  const startBenchmark = useBenchmarkStore((state) => state.startBenchmark);
  const pauseBenchmark = useBenchmarkStore((state) => state.pauseBenchmark);
  const resumeBenchmark = useBenchmarkStore((state) => state.resumeBenchmark);
  const stepBenchmark = useBenchmarkStore((state) => state.stepBenchmark);
  const stopBenchmark = useBenchmarkStore((state) => state.stopBenchmark);
  const restartBenchmark = useBenchmarkStore((state) => state.restartBenchmark);
  const stopTournament = useBenchmarkStore((state) => state.stopTournament);
  const swapAgents = useBenchmarkStore((state) => state.swapAgents);
  const status = snapshot?.status ?? 'idle';
  const running = status === 'running';
  const paused = status === 'paused';
  const terminal = status === 'completed' || status === 'aborted';
  const tournamentRunning = tournament?.status === 'running';
  const seriesMode = settings.mode === 'head-to-head' || settings.mode === 'tournament';
  const pauseRequested = snapshot?.pauseRequested ?? false;
  // A tournament run drives its own games, so it owns the primary action even
  // when the last single-match snapshot is already terminal.
  const busy = running || tournamentRunning || status === 'preparing';

  const primaryLabel = busy
    ? 'Running…'
    : paused
      ? 'Resume'
      : terminal
        ? seriesMode
          ? 'Run again'
          : 'Retry match'
        : settings.mode === 'tournament'
          ? 'Start tournament'
          : settings.mode === 'head-to-head'
            ? 'Start series'
            : 'Start match';

  const handlePrimary = () => {
    if (paused) resumeBenchmark();
    else if (terminal) restartBenchmark();
    else startBenchmark();
  };

  return (
    <div className="border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <span className="micro-label text-foreground">Execution</span>
        <div className="flex items-center gap-1.5">
          <Badge variant={running ? 'success' : terminal ? 'outline' : 'secondary'}>
            {tournamentRunning ? 'tournament' : status}
          </Badge>
          <Button
            variant="outline"
            size="icon-sm"
            title="Swap White and Black configurations"
            aria-label="Swap White and Black configurations"
            onClick={swapAgents}
            disabled={running}
          >
            <ArrowLeftRight />
          </Button>
        </div>
      </div>
      {snapshot ? (
        <div className="border-b border-border px-3 py-1.5 font-mono text-micro text-muted-foreground">
          ply {snapshot.currentState.ply} · {snapshot.turns.length} turns · {snapshot.currentState.turn} to move
        </div>
      ) : null}
      <div className="grid gap-2 p-3">
        <Button size="lg" className="w-full [&_svg]:size-4" onClick={handlePrimary} disabled={busy}>
          {terminal && !busy ? <RotateCcw /> : <Play />}
          {primaryLabel}
        </Button>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            className="h-9 min-w-0 flex-1 px-1 text-caption"
            onClick={pauseBenchmark}
            disabled={!running || pauseRequested || tournamentRunning}
          >
            <Pause />
            <span>{pauseRequested ? 'Pausing…' : 'Pause'}</span>
          </Button>
          <Button
            variant="secondary"
            className="h-9 min-w-0 flex-[1.5] border-foreground/40 px-1 text-caption"
            onClick={stepBenchmark}
            disabled={running || tournamentRunning || terminal || seriesMode}
          >
            <StepForward />
            <span>Step turn</span>
          </Button>
          <Button
            variant="outline-danger"
            className="h-9 min-w-0 flex-1 px-1 text-caption"
            onClick={tournamentRunning ? stopTournament : stopBenchmark}
            disabled={!running && !paused && !tournamentRunning}
          >
            <Square />
            <span>Stop</span>
          </Button>
        </div>
        {launchError ? <Alert className="px-2 py-1.5">{launchError}</Alert> : null}
        <p className="text-micro leading-relaxed text-muted-foreground">
          Step turn runs one agent turn, then pauses. Pause lets the in-flight request finish; Stop aborts it.
        </p>
      </div>
    </div>
  );
}
