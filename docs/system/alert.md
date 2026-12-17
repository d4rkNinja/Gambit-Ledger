<!-- draft: component-docs, sourced from src/components/ui/alert.tsx (new canonical, replaces 9 hand-copied error banners) -->
# Alert

## Description

Inline assertive message for errors and warnings that must be announced and seen in place.

Import: `import { Alert } from '@/components/ui/alert'` · client component · source `src/components/ui/alert.tsx` · registered canonical for the banner family.

## Examples

Simplified from `src/components/arena/BenchmarkControls.tsx`:

```tsx
{launchError ? <Alert className="px-2 py-1.5">{launchError}</Alert> : null}
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkControls.tsx` | danger (default) | Launch error |
| `src/components/history/HistoryView.tsx` | danger ×2 | Import/history errors (role="alert") |
| `src/components/tournament/TournamentView.tsx` | danger ×2 | Tournament errors |

## Variants

### tone

- `danger` (default): destructive tokens; errors that block the action.
- `warning`: warning tokens; caution (API-key notice uses warning tokens inline in BenchmarkSettingsPanel).
- `success`: success tokens; confirmations.
- `neutral`: bordered muted; informational, no `role="alert"`.

## States

- Renders only when its message exists (call sites gate with `{error ? … : null}`). No dismiss button by design: messages clear when the underlying error clears.

## Props

| Prop | Type | Default | When to change |
|---|---|---|---|
| `tone` | `danger \| warning \| success \| neutral` | `danger` | Message severity |
| `className` | `string` | — | Padding/layout adjustments only |
| `children` | `ReactNode` | — | The message text (tokens/text are data, not copy to restyle) |

## Usage

### When to use

- Inline failures tied to a control region (launch error, import error, tournament error). Evidence: 9 call sites in 6 files (rg `<Alert`, 2026-12-18); previously hand-copied `border-destructive/30 bg-destructive/[0.04]` divs.

### When not to use

- Status words: use Badge instead, because Alert is a region/message, not a chip.
- Long-running status: use StatusDot + header live region instead, because Alert announces on mount.

### Rules

- `rule/alert-announces`: Error Alerts keep `role="alert"` (all non-neutral tones), because silent error divs were the audited gap (HistoryView). Evidence: Alert source renders role for danger/warning/success. Check: `node scripts/check-system.mjs` does not cover roles; ui-review a11y tree probe.
  - Don't: `<div className="border-destructive/30 bg-destructive-soft text-destructive">{error}</div>`
  - Do: `<Alert>{error}</Alert>`
- `rule/alert-no-palette`: Never pass emerald/amber classes into Alert children wrappers, because tones own colour. Evidence: migration of amber-900/emerald-900 leaks to warning/success tokens. Check: check-system rule/palette-use.

### Content

The raw error string from the store/lib layer, unchanged. Alert never rewords payload/error text (migrate lesson 2).

### Anti-slop

Not applicable.

### Limits

Message wraps; no truncation. Long provider errors can grow the panel — acceptable (content-set height).

## Accessibility

`role="alert"` for danger/warning/success (implicit aria-live assertive). Neutral tone has no role (static information). Text uses `--text-caption`.

## Tokens

- Colour: `--destructive*`, `--warning*`, `--success*` (border 40% via alpha modifier, bg soft token, fg token), `--border/--secondary/--muted-foreground` for neutral.
- Type: `--text-caption`, relaxed leading.

## Related

- `Badge`: short status word.
- `OutcomeBanner`: structured outcome region (badge + reason + detail); Alert is for transient errors.

Sources: `src/components/ui/alert.tsx`; rg `<Alert` counts (9 sites, 6 files); audit P2-5 (error-banner pattern ×9).
Conflicts: none.
Guessed at: none.
