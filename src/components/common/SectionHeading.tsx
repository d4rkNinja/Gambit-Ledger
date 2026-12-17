import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SectionHeading({
  index,
  title,
  action,
  className,
}: {
  index?: string;
  title: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        {index ? <span className="font-mono text-micro text-muted-foreground">{index}</span> : null}
        <span className="micro-label truncate text-foreground">{title}</span>
      </div>
      {action}
    </div>
  );
}
