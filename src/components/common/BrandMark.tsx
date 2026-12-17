import { cn } from '@/lib/utils';

/**
 * Gambit Ledger brand mark: knight profile on an ink square with an accent
 * baseline. Colours come from theme tokens so the mark flips with the theme.
 * Geometry is fixed art (see docs/design-system/assets/brand.md).
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={cn('size-7 shrink-0', className)}
    >
      <rect width="64" height="64" fill="var(--primary)" />
      <path d="M22 50V34l12-4-4-8 6-2-14-8-8 14 2 8-6 6v10z" fill="var(--primary-foreground)" />
      <rect x="14" y="50" width="36" height="3" fill="var(--destructive)" />
    </svg>
  );
}
