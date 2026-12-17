<!-- draft: component-docs, sourced from src/components/ui/badge.tsx and call sites listed below -->
# Badge

## Description

Shows a short non-interactive status or category label.

Import: `import { Badge } from '@/components/ui/badge'` · client component · source `src/components/ui/badge.tsx` · registered canonical for the label family.

## Examples

Simplified from `src/components/arena/BenchmarkControls.tsx`:

```tsx
<Badge variant={running ? 'success' : terminal ? 'outline' : 'secondary'}>{status}</Badge>
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkControls.tsx` | success, outline, secondary | Run status |
| `src/components/arena/BenchmarkSettingsPanel.tsx` | outline, destructive | FEN validity |
| `src/components/common/OutcomeBanner.tsx` | secondary, destructive, outline | Outcome kind |

## Variants

### variant

- `default`: filled ink; strongest status.
- `secondary`: filled tint.
- `outline`: bordered muted text; metadata (v1.0, valid).
- `success`: success tokens; running/completed-live states.
- `warning`: warning tokens.
- `destructive`: destructive tokens; invalid/failure.

## States

- default only. Badge is not pressable; no hover/focus/disabled states exist. If it needs interaction, it is a Button.

## Props

| Prop | Type | Default | When to change |
|---|---|---|---|
| `variant` | `default \| secondary \| outline \| success \| warning \| destructive` | `default` | Status tone of the label |
| `className` | `string` | — | Layout only |

## Usage

### When to use

- Short status words that must scan at a glance (run state, validity, outcome kind). Evidence: 20 call sites across 10 files (rg count).

### When not to use

- Actionable labels: use Button instead, because Badge has no press behaviour or focus.
- Long explanations: use Alert or body text instead, because Badge is a single short word/phrase.

### Rules

- `rule/badge-status-only`: When the label names a value the user must act on, use Alert/Button instead of Badge, because badges do not announce or focus. Evidence: FEN validity pairs Badge with persistent message text in BenchmarkSettingsPanel. Check: review.
  - Don't: `<Badge variant="destructive">Invalid FEN — check the central squares</Badge>`
  - Do: `<Alert tone="danger">Invalid FEN — check the central squares</Alert>`

### Content

1–3 words, sentence case or lowercase status word ("valid", "v1.0", "idle"). Uppercase via CSS; type the word naturally.

### Anti-slop

Not applicable: fresh-agent copy matches call sites (small bordered mono chip).

### Limits

NEEDS REVIEW (not measured): badge text at 10px micro with long words ("tournament") in narrow rails — measured via 320px capture in ui-review.

## Accessibility

Plain `<span>`; no role. Status must also exist as text (Badge text is the status; ensure meaning is not colour-only by pairing tone word with the word itself, as in "valid"/"invalid").

## Tokens

- Colour: `--primary`, `--secondary`, `--success*`, `--warning*`, `--destructive*`, `--border`, `--muted-foreground`.
- Type: `--text-micro` mono uppercase, tracking 0.1em.

## Related

- `Alert`: assertive message with role="alert".
- `StatusDot`: coloured dot companion; Badge carries the word.

Sources: `src/components/ui/badge.tsx`; rg `<Badge` counts (20 in 10 files).
Conflicts: none.
Guessed at: none.
