import { useEffect, useMemo, useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { MoveRecord } from '@/types';

/**
 * Move list in the left rail. Owns its own scrolling: it scrolls the inner
 * container directly and never calls scrollIntoView on the row, because
 * scrollIntoView also scrolls the page (the "page jumps on every move" bug).
 */
export function MoveListPanel() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const replayRecord = useBenchmarkStore((state) => state.replayRecord);
  const replayPly = useBenchmarkStore((state) => state.replayPly);
  const setReplayPly = useBenchmarkStore((state) => state.setReplayPly);

  const moves = replayRecord?.moves ?? snapshot?.moves ?? [];
  const stateHistory = replayRecord?.stateHistory ?? snapshot?.stateHistory ?? [];
  const maxPly = Math.max(0, stateHistory.length - 1);
  const currentPly = replayPly == null ? maxPly : Math.max(0, Math.min(replayPly, maxPly));
  const reviewing = replayPly != null;

  const pairs = useMemo(() => {
    const result: Array<{ number: number; white?: MoveRecord; black?: MoveRecord }> = [];
    for (let index = 0; index < moves.length; index += 2) {
      result.push({
        number: moves[index].moveNumber,
        white: moves[index],
        black: moves[index + 1],
      });
    }
    return result;
  }, [moves]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  // Scroll ONLY the list container so the active row stays visible. Using
  // scrollIntoView here would also scroll ancestors (the whole page).
  useEffect(() => {
    const container = scrollRef.current;
    const active = activeRef.current;
    if (!container || !active) return;
    const rowTop = active.offsetTop;
    const rowBottom = rowTop + active.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;
    if (rowTop < viewTop) {
      container.scrollTop = rowTop;
    } else if (rowBottom > viewBottom) {
      container.scrollTop = rowBottom - container.clientHeight;
    }
  }, [currentPly]);

  return (
    <section aria-label="Moves" className="border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <span className="micro-label text-foreground">Moves</span>
        <Badge variant={reviewing ? 'secondary' : 'outline'}>
          {reviewing ? 'Reviewing' : `${moves.length} ply`}
        </Badge>
      </div>
      {moves.length ? (
        <div ref={scrollRef} className="thin-scroll max-h-72 overflow-y-auto lg:max-h-80">
          <button
            type="button"
            ref={currentPly === 0 ? activeRef : undefined}
            onClick={() => setReplayPly(0)}
            aria-current={currentPly === 0 ? 'true' : undefined}
            className={cn(
              'flex w-full items-center gap-2 border-b border-border px-2 py-2 text-left font-mono text-caption hover:bg-secondary/60',
              currentPly === 0 && 'bg-secondary',
            )}
          >
            <span className="w-7 text-right text-muted-foreground">0</span>
            <span>Initial position</span>
          </button>
          {pairs.map((pair) => (
            <div key={pair.number} className="grid grid-cols-[28px_1fr_1fr] border-b border-border last:border-b-0">
              <span className="flex items-center justify-end pr-1 font-mono text-micro text-muted-foreground">
                {pair.number}.
              </span>
              {[pair.white, pair.black].map((move, index) =>
                move ? (
                  <button
                    key={move.id}
                    type="button"
                    ref={currentPly === move.ply ? activeRef : undefined}
                    onClick={() => setReplayPly(move.ply)}
                    aria-current={currentPly === move.ply ? 'true' : undefined}
                    className={cn(
                      'px-2 py-1.5 text-left font-mono text-caption hover:bg-secondary/60',
                      currentPly === move.ply && 'bg-secondary font-medium',
                    )}
                  >
                    {move.san}
                    {move.isCheck ? <span className="text-muted-foreground"> {move.isCheckmate ? '#' : '+'}</span> : null}
                  </button>
                ) : (
                  <span key={`empty-${index}`} />
                ),
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-3 py-4 text-caption leading-relaxed text-muted-foreground">
          No accepted moves yet. The board advances only through validated agent tool calls.
        </p>
      )}
    </section>
  );
}
