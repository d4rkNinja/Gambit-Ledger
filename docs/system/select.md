<!-- draft: component-docs, sourced from src/components/ui/select.tsx and call sites -->
# Select (parts: Select, SelectTrigger, SelectContent, SelectItem, SelectValue, SelectGroup, SelectLabel, SelectSeparator)

## Description

Single-choice dropdown built on Radix Select, for compact option sets (FEN presets, reasoning effort, model providers).

Import: `import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'` · client component · source `src/components/ui/select.tsx`.

### Parts

Root `Select`, `SelectTrigger` (button with chevron), `SelectContent` (portal popover with scroll buttons), `SelectItem`, `SelectValue`, `SelectGroup`, `SelectLabel`, `SelectSeparator`.

## Examples

Simplified from `src/components/arena/BenchmarkSettingsPanel.tsx`:

```tsx
<Select onValueChange={(value) => updateSettings({ startFen: value })}>
  <SelectTrigger aria-label="Load a FEN preset">
    <SelectValue placeholder="Load a preset position" />
  </SelectTrigger>
  <SelectContent>
    {FEN_PRESETS.map((preset) => (
      <SelectItem key={preset.id} value={preset.fen}>{preset.label} · {preset.kind}</SelectItem>
    ))}
  </SelectContent>
</Select>
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkSettingsPanel.tsx` | preset picker | FEN presets |
| `src/components/arena/AgentConfigDialog.tsx` | provider/effort selects | Agent form selects |
| `src/components/tournament/EntrantDialog.tsx` | provider/effort selects | Entrant form selects |

## Variants

None. Density is fixed (h-8 trigger, caption mono text).

## States

- closed: trigger shows selected value or placeholder.
- open: content pops (popover preset: 140ms settle, 2px rise), keyboard/typeahead per Radix.
- highlighted item: accent fill (`focus:bg-accent`).
- disabled trigger/item: 50% opacity, not operable.
- selected: check indicator at left.

Contract (behaviour table, each row exercised in ui-review probes): Enter/Space on closed trigger opens without writing the focused item; typing jumps by label; Escape closes and returns focus to trigger; selecting an item fires `onValueChange` exactly once with the displayed label's value (parity lesson 3).

## Props

| Prop | Type | Default | When to change |
|---|---|---|---|
| `Select` `value`/`onValueChange` | Radix | — | Controlled value (all call sites) |
| `SelectTrigger` `aria-label` | string | — | Required when the visible label is a placeholder (preset picker pattern) |
| `SelectContent` `position` | `item-aligned \| popper` | `popper` | Keep default; call sites rely on popper offsets |

## Usage

### When to use

- 2–8 mutually exclusive options where space is tight (presets, efforts). Evidence: BenchmarkSettingsPanel, both agent dialogs.

### When not to use

- Primary mode choice with descriptions: use segmented buttons (Benchmark mode picker), because Select hides option descriptions.
- Free text: use Input/Textarea instead.

### Rules

- `rule/select-label`: When SelectTrigger shows only a placeholder, set `aria-label` on the trigger, because the placeholder is not an accessible name. Evidence: FEN preset trigger. Check: a11y tree in ui-review captures.
  - Don't: `<SelectTrigger><SelectValue placeholder="Load a preset position" /></SelectTrigger>`
  - Do: `<SelectTrigger aria-label="Load a FEN preset"><SelectValue placeholder="Load a preset position" /></SelectTrigger>`
- `rule/select-value-parity`: The submitted `value` must be the option the label shows, because mismatch is a blocking defect class (ui-review criterion 8). Evidence: parity lesson 3; Options carry `value={preset.fen}` with label text. Check: probe selecting each preset and reading the FEN field.

### Content

Item labels: "Label · kind" for presets; provider/effort names verbatim from config constants (payload, never restyled).

### Anti-slop

Not applicable.

### Limits

Content max-h 72 (18rem) with scroll buttons; long option lists scroll inside. NEEDS REVIEW (not measured): 320px viewport popover width (min-w-32) against the trigger width.

## Accessibility

Radix Select: button trigger with aria-haspopup listbox, listbox options, arrow-key navigation, typeahead, Escape close with focus return. Trigger has visible `:focus-visible` ring.

## Tokens

- Colour: `--card`, `--input`, `--border`, `--popover`, `--accent`, `--foreground`, `--muted-foreground`.
- Elevation: `--shadow-lg`.
- Radius: `--radius-md` (content), `--radius-sm` (items).
- Motion: `--duration-micro` popover-in.
- Type: `--text-caption` mono.

## Related

- `Tabs`: visible option sets; Select when space is tight.
- Segmented raw buttons (mode picker): options with descriptions.

Sources: `src/components/ui/select.tsx`; call sites BenchmarkSettingsPanel.tsx, AgentConfigDialog.tsx, EntrantDialog.tsx.
Conflicts: none.
Guessed at: `position="item-aligned"` is untested in product; documented default only.
