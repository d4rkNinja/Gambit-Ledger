<!-- draft: component-docs, sourced from src/components/ui/card.tsx and the .panel utility -->
# Card

## Description

Bordered surface grouping one tool region (header, body, footer) with the ledger hairline treatment.

Import: `import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'` · client component · source `src/components/ui/card.tsx`.

### Parts

`Card`, `CardHeader` (border-b), `CardTitle`, `CardDescription`, `CardContent` (p-3), `CardFooter` (border-t). The visual core is the `.panel` utility (card fill + 1px border + `--radius-md`).

## Examples

```tsx
<Card>
  <CardHeader><CardTitle>Execution</CardTitle></CardHeader>
  <CardContent>…</CardContent>
</Card>
```

Most product surfaces hand-roll the same classes (`border border-border bg-card` with a bordered header row) instead of composing Card parts — see Rules. The pattern is identical either way; prefer Card parts for new surfaces.

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkControls.tsx` | hand-rolled equivalent | Execution panel |
| `src/components/arena/BenchmarkSettingsPanel.tsx` | hand-rolled equivalent | Settings panel |

## Variants

None. Density via padding classes on parts.

## States

- default only (static surface, no interactive states).

## Props

All parts: native `div` props + `className`. No variant props.

## Usage

### When to use

- Grouping one tool region with a titled header (controls, settings, log). Evidence: arena rails, panels across all five views.

### When not to use

- Page-level layout: use layout grids in App/views, because Card is content grouping, not page structure.
- Nested chrome beyond one level: flatten to sub-headers (`.micro-label` + border-t), because card-in-card double borders read as clutter in this system.

### Rules

- `rule/card-one-radius`: Panels use `--radius-md` (6px) always; square panels from the pre-system era were normalized during migration. Evidence: `.panel` definition; audit radius inconsistency (P2-7). Check: check-system radius rules + visual captures.
  - Don't: `<section className="border border-border bg-card">` (square)
  - Do: `<Card>` or `<section className="panel">`
- `rule/card-no-shadow`: Content panels carry no shadow; elevation is reserved for overlays (dialog/select) and the board frame. Evidence: token elevation roles; audit shadow sprawl. Check: review.

### Content

Header: `.micro-label` uppercase title (e.g. "Execution", "Benchmark settings") or CardTitle. Body: controls/data. Footer: actions or protocol notes.

### Anti-slop

Fresh-agent copy adds `shadow-sm rounded-xl` cards; this system keeps hairline borders, 6px radius, no shadows on content panels.

### Limits

Panels stretch to column width; inner tables scroll horizontally inside (`overflow-x-auto` wrappers in views). NEEDS REVIEW (not measured): panel at 320px with the widest table (min-w 720px leaderboard scrolls — intended).

## Accessibility

Plain `<div>` regions. Name the region with its visible header text where it is a landmark-like grouping (existing `aria-labelledby` on tournament region is the pattern).

## Tokens

- Colour: `--card`, `--card-foreground`, `--border`.
- Radius: `--radius-md` via `.panel`.
- Type: `--text-label` (CardTitle), `--text-caption` (CardDescription).

## Related

- `.panel` utility: same surface without part composition.
- `Alert`: message surface, not a grouping container.

Sources: `src/components/ui/card.tsx`; `src/index.css` `.panel`; ArenaView surfaces.
Conflicts: call sites mostly hand-roll the panel classes (documented divergence, same tokens).
Guessed at: none.
