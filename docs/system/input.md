<!-- draft: component-docs, sourced from src/components/ui/input.tsx, textarea.tsx, label.tsx and call sites -->
# Input / Textarea / Label

## Description

Text entry primitives: single-line `Input`, multi-line `Textarea`, and the `Label` that names them.

Import: `import { Input } from '@/components/ui/input'` · `import { Textarea } from '@/components/ui/textarea'` · `import { Label } from '@/components/ui/label'` · client components · sources in `src/components/ui/`.

## Examples

Simplified from `src/components/arena/BenchmarkSettingsPanel.tsx`:

```tsx
<Label htmlFor="max-ply">Max plies</Label>
<Input id="max-ply" type="number" min={4} max={1000} value={settings.maxPly} onChange={...} />
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/BenchmarkSettingsPanel.tsx` | number inputs, FEN textarea + aria-invalid | Settings |
| `src/components/arena/AgentConfigDialog.tsx` | text/password/number fields | Agent form (11 Input sites) |

## Variants

### Input

None. `type` prop passes through (text, number, password, url).

### Textarea

None. `rows` + `resize-y` via className where needed (FEN field).

## States

- default: card fill, input border.
- focus: ring token outline.
- invalid: `aria-invalid="true"` → destructive border (primitive supports via `aria-[invalid=true]:border-destructive`).
- disabled: not-allowed cursor, 50% opacity.

## Props

| Component | Prop | Type | Default | When to change |
|---|---|---|---|---|
| Input/Textarea | `id` + Label `htmlFor` | string | — | Always pair them (see Rules) |
| Input/Textarea | `aria-invalid` | boolean | — | When validation fails (FEN field pattern) |
| Input | `type`, `min`, `max`, `step` | native | — | Numeric bounds from domain limits; displayed bounds must equal submitted bounds |

## Usage

### When to use

- Any typed value (model names, endpoints, numeric limits, FEN). Evidence: 22 Input sites across dialogs/settings (rg count).

### When not to use

- Fixed option sets: use Select instead, because free text invites invalid values.
- Read-only display of payloads: use `.prompt-block`, because Input implies editability.

### Rules

- `rule/input-labelled`: Every Input/Textarea has a Label with matching `htmlFor`/`id`, because unassociated labels leave fields unnamed. Evidence: audit gap (agent forms); fixed pattern in settings. Check: a11y tree (textbox names) in ui-review.
  - Don't: `<Label>Model</Label><Input value={model} />`
  - Do: `<Label htmlFor="model">Model</Label><Input id="model" ... />`
- `rule/input-bounds-parity`: Numeric `min/max` displayed must be the values submitted/enforced, because shown≠sent is blocking (criterion 8). Evidence: maxPly 4–1000 pattern. Check: probe typing out-of-range in ui-review.

### Content

Values are user/payload data (model ids, keys, FEN strings) — never restyled or reworded. Placeholders: none in product except Select triggers.

### Anti-slop

Not applicable.

### Limits

Mono caption text (11px) is deliberate for data entry density. Textarea wraps `overflow-wrap`; long FEN strings scroll vertically (`resize-y`). NEEDS REVIEW (not measured): iOS input zoom — 11px text triggers zoom on some mobile browsers; product is desktop-first, noted for ui-review at 390px.

## Accessibility

Native inputs. Label association gives the accessible name. `:focus-visible` ring. `aria-invalid` announces invalid state.

## Tokens

- Colour: `--card`, `--input`, `--border`, `--destructive`, `--ring`, `--muted-foreground` (placeholder).
- Radius: `--radius-md`.
- Type: `--text-caption` mono (fields), `--text-micro` mono uppercase (Label via `.micro-label`).

## Related

- `Select`: closed option sets.
- `Switch`: boolean settings (defined, currently unused by call sites — see tokens.md note).

Sources: `src/components/ui/input.tsx`, `textarea.tsx`, `label.tsx`; rg `<Input` (22 sites); BenchmarkSettingsPanel call sites.
Conflicts: agent-form labels were partially unassociated before migration; dialogs worker pairs them (verify in ui-review).
Guessed at: mobile zoom behaviour not probed (desktop-first product).
