import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva('border px-2.5 py-2 text-caption leading-relaxed', {
  variants: {
    tone: {
      danger: 'border-destructive/40 bg-destructive-soft text-destructive',
      warning: 'border-warning/40 bg-warning-soft text-warning',
      success: 'border-success/40 bg-success-soft text-success',
      neutral: 'border-border bg-secondary text-muted-foreground',
    },
  },
  defaultVariants: { tone: 'danger' },
});

function Alert({
  className,
  tone,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role={tone === 'neutral' ? undefined : 'alert'}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    />
  );
}

export { Alert, alertVariants };
