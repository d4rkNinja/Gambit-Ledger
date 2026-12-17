import type * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'focus-ring flex h-8 w-full min-w-0 rounded-md border border-input bg-card px-2.5 py-1 font-mono text-caption text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
