import { cn } from '@/lib/utils';

export function StatusDot({
  tone = 'muted',
  pulse = false,
  className,
}: {
  tone?: 'live' | 'muted' | 'success' | 'warning' | 'danger';
  pulse?: boolean;
  className?: string;
}) {
  const tones = {
    live: 'bg-success',
    muted: 'bg-muted-foreground/40',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-destructive',
  };
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-1.5 rounded-full', tones[tone], pulse && 'status-live', className)}
    />
  );
}
