<!-- draft: component-docs, sourced from src/components/ui/button.tsx and call sites listed below -->
# Button

## Description

Triggers an action or submits a form; the single pressable control in the product.

Import: `import { Button } from '@/components/ui/button'` · client component · source `src/components/ui/button.tsx` · registered canonical for the button family.

## Examples

Default (most common real call site, simplified from `src/components/arena/BenchmarkControls.tsx`):

```tsx
<Button size="lg" className="w-full [&_svg]:size-4" onClick={handlePrimary} disabled={busy}>
  <Play />
  {primaryLabel}
</Button>
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkControls.tsx` | default, lg, outline, secondary, outline-danger, icon-sm | Transport controls (Start/Pause/Step/Stop/swap) |
| `src/components/history/HistoryView.tsx` | default, outline, ghost, destructive, sm | Record actions and dialog footer |
| `src/components/common/ThemeToggle.tsx` | outline icon-sm | Icon-only toggle with aria-label |

## Variants

### variant

- `default`: primary action; one per view region (Start match, Confirm).
- `secondary`: supporting action on tinted ground (Step turn).
- `outline`: neutral bordered action (Configure, Cancel).
- `ghost`: low emphasis next to text (Close replay, CopyButton base).
- `destructive`: filled danger (confirm delete).
- `outline-danger`: danger without fill (Stop).

Overlapping jobs: `outline` and `ghost` differ only by border; pick `outline` when the control must read as a button at a glance, `ghost` inside dense rows.

### size

- `default`: h-8, default height for actions.
- `sm`: h-7, caption text; dense panels and cards.
- `lg`: h-10; the single primary transport action.
- `icon`: size-8 square for icon-only.
- `icon-sm`: size-7 square for dense icon-only (swap, theme).

## States

- default: actionable.
- hover: fills deepen one step (never overrides focus).
- focus: 2px ring token outline (`:focus-visible`), offset 2px.
- pressed: scale 0.97 for 80ms (press preset), never when disabled.
- disabled: 45% opacity, pointer events off; label unchanged.
- pending: none built in; keep idle label and disable (products' running actions use `disabled` + label change in BenchmarkControls only where the run state itself is the label).

Precedence: disabled > focus > pressed > hover > rest.

## Props

Code only, from `buttonVariants` + native button props (`src/components/ui/button.tsx`):

| Prop | Type | Default | When to change |
|---|---|---|---|
| `variant` | `default \| secondary \| outline \| ghost \| destructive \| outline-danger` | `default` | Job of the action (see Variants) |
| `size` | `default \| sm \| lg \| icon \| icon-sm` | `default` | Density of the container |
| `asChild` | `boolean` | `false` | Render a child element (link styled as button) instead of `<button>` |
| `className` | `string` | — | Width/flex only; never colour, radius, or text size |

## Usage

### When to use

- Any click that commits, navigates sections, or changes run state. Evidence: 40 call sites across 9 files (rg count, 2026-12-18).

### When not to use

- Toggle selection among options: use `aria-pressed` segmented buttons or Tabs instead, because Button has no selected state.
- Row selection in lists/tables: use a real `<button>` row with `focus-ring`, because Button's padding/border fights full-row hit areas. (Kept raw in ExecutionLogPanel/HistoryView export options by design.)

### Rules

- `rule/button-one-primary`: When a panel has one committing action, use exactly one `variant="default"` Button instead of two filled buttons, because the primary must lead. Evidence: BenchmarkControls transport pattern. Check: review.
  - Don't: `<Button variant="default">Save</Button><Button variant="default">Export</Button>`
  - Do: `<Button variant="default">Save</Button><Button variant="outline">Export</Button>`
- `rule/button-no-colour-class`: Never pass colour/radius/text classes in `className`, because variants own the theme. Evidence: all 40 call sites pass only layout classes. Check: `node scripts/check-system.mjs`.
  - Don't: `<Button className="bg-emerald-700 text-[9px]">Go</Button>`
  - Do: `<Button variant="success">…</Button>` or add a variant in button.tsx.

### Content

Action verb phrase, sentence case, ≤ 3 words where possible ("Start match", "Step turn", "Configure"). Icon-only buttons carry `aria-label` ("Swap White and Black configurations").

### Anti-slop

Fresh-agent copy would reach for `rounded-full` filled buttons with shadows; call sites use square-cornered 6px tokens with hairline borders. Not applicable as a divergence: documented here so future copy matches the ledger look.

### Limits

Label truncates only with `min-w-0 truncate` spans inside flex rows (BenchmarkControls). NEEDS REVIEW (not measured): 320px viewport with longest label ("Start tournament") inside the left rail — checked at 320px in ui-review captures instead.

## Accessibility

Native `<button>` (or Radix Slot child with `asChild`). Keyboard: Enter/Space activate. Focus: visible ring via `.focus-ring:focus-visible` plus global `:focus-visible` fallback. Accessible name: text content, or `aria-label` for icon variants (required; see ThemeToggle, swap button).

## Tokens

- Colour: `--primary/--primary-foreground/--primary-hover`, `--secondary`, `--accent`, `--destructive*`, `--border`, `--ring`.
- Radius: `--radius-md`.
- Motion: `--duration-instant`, `--ease-press`, `--press-scale`.
- Type: `--text-label` (default/lg), `--text-caption` (sm).

## Related

- `Badge`: non-interactive status label; never clickable.
- `TabsTrigger`: selection control with active state; Button has none.
- Raw row `<button>`: list-row selection where Button chrome is wrong.

Sources: `src/components/ui/button.tsx`; call sites counted by rg `<Button` (40 in 9 files); captures `.design-system/captures/after-pilot/arena-1440-light.png`.
Conflicts: none found.
Guessed at: pending/loading state is not implemented in the primitive (documented as absent, not invented).
