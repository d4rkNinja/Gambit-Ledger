import { ArrowUpDown, Clapperboard, Download, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  drawFrame,
  exportReplayVideo,
  frameAt,
  pickVideoMimeType,
  timeForMoveIndex,
  totalDurationMs,
  type ReplayVideoSource,
} from '@/lib/replayVideo';
import { cn } from '@/lib/utils';

const SPEEDS: Array<{ label: string; moveMs: number }> = [
  { label: '250ms bold', moveMs: 250 },
  { label: '500ms standard', moveMs: 500 },
  { label: '1s calm', moveMs: 1000 },
  { label: '2s study', moveMs: 2000 },
];

const PREVIEW_WIDTH = 960;
const PREVIEW_HEIGHT = 720;
const EXPORT_WIDTH = 960;
const EXPORT_HEIGHT = 720;

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function ReplayVideoDialog({
  source,
  open,
  onOpenChange,
}: {
  source: ReplayVideoSource | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moveListRef = useRef<HTMLDivElement>(null);
  const activeMoveRef = useRef<HTMLButtonElement>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [moveMs, setMoveMs] = useState(500);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [playing, setPlaying] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [exportState, setExportState] = useState<{
    status: 'idle' | 'recording' | 'done' | 'error';
    fraction: number;
    message: string | null;
  }>({ status: 'idle', fraction: 0, message: null });

  const total = useMemo(() => (source ? totalDurationMs(source, moveMs) : 0), [source, moveMs]);
  const supported = useMemo(() => pickVideoMimeType() !== null, []);
  const progress = total > 0 ? Math.min(1, timeMs / total) : 0;

  // Which move is on screen right now (drives the left highlight rail).
  const currentFrame = useMemo(
    () => (source && open ? frameAt(source, timeMs, moveMs) : null),
    [source, open, timeMs, moveMs],
  );
  const activeMoveIndex = currentFrame?.moveIndex ?? -1;

  // Keep the highlighted row visible by scrolling ONLY the rail container.
  // (scrollIntoView would also scroll the page/dialog behind it.)
  useEffect(() => {
    const container = moveListRef.current;
    const active = activeMoveRef.current;
    if (!container || !active || activeMoveIndex < 0) return;
    const rowTop = active.offsetTop;
    const rowBottom = rowTop + active.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;
    if (rowTop < viewTop) {
      container.scrollTop = rowTop;
    } else if (rowBottom > viewBottom) {
      container.scrollTop = rowBottom - container.clientHeight;
    }
  }, [activeMoveIndex]);

  const seekToMove = (index: number) => {
    if (exportState.status === 'recording') return;
    setPlaying(false);
    setTimeMs(timeForMoveIndex(index, moveMs));
  };

  // Cancel any recording when the dialog closes or unmounts.
  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Draw the current frame (preview playback and scrubbing share this).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !source || !open) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawFrame(ctx, source, {
      width: PREVIEW_WIDTH,
      height: PREVIEW_HEIGHT,
      orientation,
      timeMs,
      moveMs,
    });
  }, [source, open, orientation, timeMs, moveMs]);

  // Playback loop: advance film time by wall-clock delta.
  useEffect(() => {
    if (!playing || !source || !open) return;
    let last = performance.now();
    const loop = (now: number) => {
      const delta = now - last;
      last = now;
      setTimeMs((prev) => {
        const next = prev + delta;
        if (next >= total) {
          setPlaying(false);
          return total;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, source, open, total]);

  const togglePlay = () => {
    if (exportState.status === 'recording') return;
    if (!playing && timeMs >= total) setTimeMs(0);
    setPlaying((value) => !value);
  };

  const restart = () => {
    setTimeMs(0);
    setPlaying(true);
  };

  const handleExport = async () => {
    if (!source || exportState.status === 'recording') return;
    setPlaying(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setExportState({ status: 'recording', fraction: 0, message: null });
    const result = await exportReplayVideo(source, {
      moveMs,
      orientation,
      width: EXPORT_WIDTH,
      height: EXPORT_HEIGHT,
      signal: controller.signal,
      onProgress: (fraction) =>
        setExportState((prev) => (prev.status === 'recording' ? { ...prev, fraction } : prev)),
    });
    if (controller.signal.aborted) {
      setExportState({ status: 'idle', fraction: 0, message: 'Recording cancelled.' });
      return;
    }
    if (result.done && result.blob) {
      const extension = result.mimeType?.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `gambit-ledger-replay-${source.moves.length}plies-${moveMs}ms.${extension}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportState({
        status: 'done',
        fraction: 1,
        message: `Saved ${source.moves.length}-ply replay at ${moveMs}ms per move.`,
      });
    } else {
      setExportState({
        status: 'error',
        fraction: 0,
        message: result.error ?? 'Recording failed in this browser.',
      });
    }
  };

  const cancelExport = () => abortRef.current?.abort();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clapperboard className="size-4" aria-hidden="true" />
            Replay video
          </DialogTitle>
          <DialogDescription>
            Constant-tempo film of the finished game: every move gets the same time
            ({moveMs}ms), so the video never waits on how long the model thought.
          </DialogDescription>
        </DialogHeader>

        {source ? (
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
              {/* Moves rail (left): the row for the move on screen is
                  highlighted and kept visible; clicking a row seeks. */}
              <div className="min-w-0 border border-border bg-card">
                <div className="flex items-center justify-between border-b border-border px-2 py-1.5">
                  <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                    Moves
                  </span>
                  <span className="font-mono text-micro text-muted-foreground">
                    {source.moves.length} plies
                  </span>
                </div>
                <div
                  ref={moveListRef}
                  className="max-h-64 overflow-y-auto sm:max-h-[420px]"
                  role="listbox"
                  aria-label="Moves in this game"
                >
                  {source.moves.map((move, index) => {
                    const isActive = index === activeMoveIndex;
                    const isPlayed = index < activeMoveIndex;
                    return (
                      <button
                        key={`${move.ply}-${move.san}`}
                        ref={isActive ? activeMoveRef : undefined}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        aria-label={`Move ${move.moveNumber}. ${move.color} ${move.san}`}
                        onClick={() => seekToMove(index)}
                        disabled={exportState.status === 'recording'}
                        className={cn(
                          'flex w-full items-center gap-2 px-2 py-1 text-left font-mono text-caption transition-colors',
                          isActive
                            ? 'bg-primary text-primary-foreground'
                            : isPlayed
                              ? 'text-foreground hover:bg-accent'
                              : 'text-muted-foreground hover:bg-accent',
                        )}
                      >
                        <span className="w-6 shrink-0 text-right opacity-70">
                          {move.moveNumber}.
                        </span>
                        <AgentColorDot color={move.color} className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate font-medium">{move.san}</span>
                        {move.captured ? (
                          <span className={cn('text-micro', isActive ? 'opacity-80' : 'text-muted-foreground')}>
                            ×{move.captured}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                  {source.moves.length === 0 ? (
                    <p className="px-2 py-3 text-micro text-muted-foreground">No moves recorded.</p>
                  ) : null}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden border border-border bg-board-frame">
                <canvas
                  ref={canvasRef}
                  width={PREVIEW_WIDTH}
                  height={PREVIEW_HEIGHT}
                  className="block h-auto w-full"
                  aria-label={`Replay preview, ${source.moves.length} moves, ${moveMs} milliseconds per move`}
                  role="img"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={togglePlay} disabled={exportState.status === 'recording'}>
                {playing ? <Pause /> : <Play />}
                {playing ? 'Pause' : timeMs >= total && total > 0 ? 'Replay' : 'Play'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={restart}
                disabled={exportState.status === 'recording'}
              >
                <RotateCcw />
                Restart
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))}
              >
                <ArrowUpDown />
                {orientation === 'white' ? 'White view' : 'Black view'}
              </Button>
              <span className="ml-auto font-mono text-micro text-muted-foreground" aria-live="polite">
                {formatClock(timeMs)} / {formatClock(total)}
              </span>
            </div>

            <div>
              <Label htmlFor="replay-scrub">Scrub</Label>
              <input
                id="replay-scrub"
                type="range"
                min={0}
                max={Math.max(0, total)}
                step={50}
                value={Math.round(timeMs)}
                disabled={exportState.status === 'recording'}
                onChange={(event) => {
                  setPlaying(false);
                  setTimeMs(Number(event.target.value));
                }}
                className="mt-1.5 w-full accent-[var(--destructive)]"
                aria-valuetext={`${formatClock(timeMs)} of ${formatClock(total)}`}
              />
              <div className="mt-1 h-1 bg-secondary" aria-hidden="true">
                <div className="h-full bg-destructive transition-[width] duration-100" style={{ width: `${progress * 100}%` }} />
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-44 flex-1">
                <Label htmlFor="replay-speed">Tempo (time per move)</Label>
                <select
                  id="replay-speed"
                  value={moveMs}
                  disabled={exportState.status === 'recording'}
                  onChange={(event) => {
                    setMoveMs(Number(event.target.value));
                    setTimeMs(0);
                  }}
                  className="mt-1.5 h-8 w-full border border-input bg-card px-2.5 font-mono text-caption text-foreground"
                >
                  {SPEEDS.map((speed) => (
                    <option key={speed.moveMs} value={speed.moveMs}>
                      {speed.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                {exportState.status === 'recording' ? (
                  <Button type="button" variant="outline-danger" size="sm" onClick={cancelExport}>
                    <Square />
                    Cancel recording
                  </Button>
                ) : (
                  <Button type="button" size="sm" onClick={() => void handleExport()} disabled={!supported}>
                    <Download />
                    Download video
                  </Button>
                )}
              </div>
            </div>

            {exportState.status === 'recording' ? (
              <div>
                <div className="flex items-center justify-between font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                  <span>Recording… leave this tab focused</span>
                  <span>{Math.round(exportState.fraction * 100)}%</span>
                </div>
                <div className="mt-1.5 h-1.5 bg-secondary" role="progressbar" aria-valuenow={Math.round(exportState.fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Recording progress">
                  <div className="h-full bg-primary transition-[width] duration-150" style={{ width: `${exportState.fraction * 100}%` }} />
                </div>
              </div>
            ) : null}

            {exportState.message ? (
              <Alert tone={exportState.status === 'error' ? 'danger' : 'success'} className="px-2 py-1.5">
                {exportState.message}
              </Alert>
            ) : null}

            {!supported ? (
              <Alert tone="warning" className="px-2 py-1.5">
                Video export is not supported in this browser. Playback preview above still works.
              </Alert>
            ) : null}

            <p className="text-micro leading-relaxed text-muted-foreground">
              Pieces glide smoothly between squares. Export renders in real time, so a{' '}
              {source.moves.length}-move game at {moveMs}ms per move takes about{' '}
              {formatClock(totalDurationMs(source, moveMs))} to record.
            </p>
          </div>
        ) : (
          <p className="text-caption text-muted-foreground">
            Finish a game first, then the replay video becomes available here.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function sourceFromGame(input: {
  stateHistory: Array<{ fen: string }>;
  moves: Parameters<typeof totalDurationMs>[0]['moves'];
  outcome: ReplayVideoSource['outcome'];
  whiteLabel: string;
  blackLabel: string;
  whiteModel: string;
  blackModel: string;
}): ReplayVideoSource {
  return {
    stateHistory: input.stateHistory,
    moves: input.moves,
    outcome: input.outcome,
    whiteLabel: input.whiteLabel,
    blackLabel: input.blackLabel,
    whiteModel: input.whiteModel,
    blackModel: input.blackModel,
    title: 'Gambit Ledger replay',
  };
}
