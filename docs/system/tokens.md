# Design tokens (`src/index.css`, JS mirror `src/design/tokens.ts`)

Architecture: primitive → semantic → component (component layer starts empty; add only
values one component themes apart from its role).

## Primitive palettes

| Family | Tokens | Notes |
|---|---|---|
| Paper (warm neutrals) | `--paper-50 … --paper-900`, `--paper-ring` | Light theme base |
| Ink | `--ink-950`, `--ink-900`, `--ink-900-hover`, `--ink-800` | Text/primary |
| Status | `--danger-700/600`, `--success-700`, `--warning-700` (+soft rgba) | Status primitives |
| Dark remap | `--ink-975/850/825/800-d/700-d/600-d`, `--paper-50-d`, `--paper-300-d`, `--danger-400-d` | `.dark` block |

## Semantic roles (the only layer product code reads)

Surfaces: `--background`, `--card(+foreground)`, `--popover(+foreground)`, `--secondary(+foreground)`, `--muted(+foreground)`, `--accent(+foreground)`, `--prompt-surface`.
Actions: `--primary(+foreground/hover)`, `--destructive(+foreground/hover/soft)`.
Status: `--success(+foreground/soft)`, `--warning(+foreground/soft)`.
Structure: `--border`, `--input`, `--ring`, `--overlay`, `--selection-bg/fg`, `--scrollbar`.
Material (theme-constant): `--board-frame`, `--board-light/dark`, `--board-notation-light/dark`.
Elevation: `--shadow-sm/md/lg`, `--shadow-board`.
Radius: `--radius` (6px) → `--radius-sm/md/lg/xl` in `@theme`.

Every semantic token resolves in both `:root` and `.dark`; themes swap primitive
targets only. Adding a component means adding/using semantic tokens, never raw values.

## Type scale

| Token | Size | Line-height | Tracking | Role |
|---|---|---|---|---|
| `--text-micro` | 10px | 1 | 0.14em | Micro-labels (`.micro-label`), badges, meta |
| `--text-caption` | 11px | 1.45 | — | Dense body, fields, dialog text |
| `--text-label` | 12px | 1.35 | — | Titles in panels, button default |
| `--text-body` | 13px | 1.5 | — | Default body copy |
| `--text-title` | 15px | 1.3 | — | Metric values |
| `--text-heading` | 18px | 1.25 | — | Section headings, empty-state titles |
| `--text-display` | 22px | 1.15 | — | Page/dialog titles (serif) |

Fonts: sans Inter (UI/body), serif Fraunces (display/wordmark), mono JetBrains Mono
(data/labels). Loaded via Google Fonts in `index.html` with system fallbacks.
Floor rule: no text below `--text-micro` except single decorative glyphs.

## Motion presets

| Preset | Duration | Easing | Used by |
|---|---|---|---|
| instant | 80ms | press (0.2,0.8,0.2,1) + scale 0.97 | Button press |
| micro | 140ms | settle (0.16,1,0.3,1) | Hover fills, popovers, switch thumb, tabs |
| enter | 180ms | settle | Dialog panel, view transitions |
| exit | 120ms | exit-curve (0.6,0,1,0.6) | Reserved (exits shorter than enters) |
| overlay | 160ms | settle | Dialog overlay fade |
| sheet | 240ms | glide (0.83,0,0.17,1) | Reserved for side panels |
| collapse | 220ms | glide | `.animate-collapse` |
| loader | 1000ms | linear pulses | `.status-live` |

Rules: animate transform+opacity only; enters ease out, never from scale(0);
reduced-motion media query collapses all durations (kept from the original CSS).
High-frequency surfaces (benchmark transport) use instant/micro presets only.

## Chart/board JS mirror

`src/design/tokens.ts` (`themePalette()`) mirrors hex values for Recharts and
react-chessboard, which cannot read CSS vars. It reads `.dark` on `<html>` at
render time. Keep it in sync with `src/index.css` primitives; check-system exempts
this one file by path, rule `rule/raw-hex` applies everywhere else.

## Governance

- `npm run check:system` — gate (raw hex/rgba, palette classes, arbitrary text sizes,
  sub-10px text, hardcoded radii, div-buttons, classless raw buttons).
- `npm run check:system:self-test` — proves every rule fails on a plant.
- `scripts/check-allowlist.json` — exceptions only; currently empty; may only shrink.
- Token mapping audit: `docs/design-system/token-mapping-report.md`.
- Brand assets: `docs/design-system/assets/brand.md`.
