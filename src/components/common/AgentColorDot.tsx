import { cn } from '@/lib/utils';
import type { AgentColor } from '@/types';

/** White/Black agent identity dot (was hand-copied in 4 components). */
export function AgentColorDot({
  color,
  className,
  textClassName,
}: {
  color: AgentColor;
  className?: string;
  textClassName?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-micro',
        color === 'white'
          ? 'border-foreground bg-background text-foreground'
          : 'border-foreground bg-foreground text-background',
        textClassName ?? className,
      )}
    >
      {color === 'white' ? 'W' : 'B'}
    </span>
  );
}
