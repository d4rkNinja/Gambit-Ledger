import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start justify-center gap-2 border border-dashed border-border px-4 py-10', className)}>
      <div className="micro-label">Empty</div>
      <div className="font-serif text-heading tracking-tight">{title}</div>
      <p className="max-w-md text-caption leading-relaxed text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
