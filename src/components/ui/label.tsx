import type * as React from 'react';
import { cn } from '@/lib/utils';

function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('micro-label flex select-none items-center gap-1.5 leading-none', className)}
      {...props}
    />
  );
}

export { Label };
