import { Badge } from '@/components/ui/badge';
import { cn, formatDuration, formatNumber, formatPercent, formatUsd } from '@/lib/utils';
import type { TournamentLeaderboardRow } from '@/types';

export function LeaderboardTable({
  rows,
  compact = false,
  className,
}: {
  rows: TournamentLeaderboardRow[];
  compact?: boolean;
  className?: string;
}) {
  if (!rows.length) {
    return (
      <div className="border border-dashed border-border px-3 py-5 text-caption text-muted-foreground">
        No tournament games have been recorded yet.
      </div>
    );
  }
  return (
    <div className={cn('overflow-x-auto border border-border bg-card', className)}>
      <table className="w-full min-w-[720px] border-collapse text-left">
        <thead>
          <tr className="border-b border-border">
            {['#', 'Entrant', 'Pts', 'W', 'D', 'L', 'F', 'Win rate', 'Validity', 'Latency', 'Tok/move', 'Cost'].map((label) => (
              <th key={label} className="micro-label whitespace-nowrap px-2.5 py-2 font-normal">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.entrantId} className="border-b border-border last:border-b-0 hover:bg-secondary/35">
              <td className="px-2.5 py-2 font-mono text-micro text-muted-foreground">{String(index + 1).padStart(2, '0')}</td>
              <td className="max-w-[240px] px-2.5 py-2">
                <div className="truncate text-caption font-medium">{row.label}</div>
                <div className="truncate font-mono text-micro text-muted-foreground">{row.model}</div>
              </td>
              <td className="px-2.5 py-2 font-mono text-caption font-medium">{row.points}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{row.wins}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{row.draws}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{row.losses}</td>
              <td className="px-2.5 py-2">
                <Badge variant={row.forfeits ? 'destructive' : 'outline'}>{row.forfeits}</Badge>
              </td>
              <td className="px-2.5 py-2 font-mono text-micro">{formatPercent(row.winRate)}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{formatPercent(row.moveValidity)}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{formatDuration(row.averageLatencyMs)}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{formatNumber(row.tokenEfficiency, 0)}</td>
              <td className="px-2.5 py-2 font-mono text-micro">{formatUsd(row.totalCostUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!compact ? (
        <div className="border-t border-border px-2.5 py-2 text-caption leading-relaxed text-muted-foreground">
          Ranking order: tournament points, then chess win rate, move validity, average latency, tokens per accepted move and cost. Points include forfeit awards; W/D/L count chess outcomes only, and forfeits remain separate.
        </div>
      ) : null}
    </div>
  );
}
