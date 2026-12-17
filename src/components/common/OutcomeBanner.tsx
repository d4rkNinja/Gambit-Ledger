import { Badge } from '@/components/ui/badge';
import type { BenchmarkOutcome } from '@/types';
import { cn } from '@/lib/utils';

export function OutcomeBanner({
  outcome,
  className,
}: {
  outcome: BenchmarkOutcome | null;
  className?: string;
}) {
  if (!outcome) {
    return (
      <div className={cn('flex items-center gap-2 border border-border bg-card px-3 py-2.5', className)}>
        <Badge variant="outline">No result yet</Badge>
        <span className="text-caption text-muted-foreground">The benchmark has not terminated.</span>
      </div>
    );
  }
  const chess = outcome.kind === 'chess';
  const aborted = outcome.kind === 'aborted';
  return (
    <div
      className={cn(
        'border px-3 py-2.5',
        chess ? 'border-border bg-card' : aborted ? 'border-border bg-secondary' : 'border-destructive/40 bg-destructive-soft',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={chess ? 'secondary' : aborted ? 'outline' : 'destructive'}>
          {chess ? 'Chess outcome' : aborted ? 'Stopped' : 'Benchmark failure'}
        </Badge>
        <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
          {outcome.reason}
        </span>
        {outcome.winner ? (
          <span className="text-caption font-medium">
            {outcome.winner === 'white' ? 'White' : 'Black'} {outcome.kind === 'benchmark' ? 'awarded forfeit' : 'wins'}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-caption leading-relaxed text-muted-foreground">{outcome.detail}</p>
    </div>
  );
}
