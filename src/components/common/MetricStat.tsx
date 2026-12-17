import { cn } from '@/lib/utils';

export function MetricStat({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="micro-label mb-1 truncate">{label}</div>
      <div className="metric-value truncate text-title leading-none">{value}</div>
      {hint ? <div className="mt-1 truncate text-micro text-muted-foreground">{hint}</div> : null}
    </div>
  );
}
