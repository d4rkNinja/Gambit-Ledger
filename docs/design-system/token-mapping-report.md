# Token mapping report (token-mapping skill, read-only pass)

Scope: all of `src/` before migration (baseline counts from the Phase 1 audit, node-verified)
mapped onto the token list in `src/index.css` (primitives → semantics) after Phase 3.
Method: purpose first, then value; colours normalised as hex (ΔE OK identical-value check
against primitives); spacing/size tolerances per build-design-system table.

## Summary

| Class | Rows (occurrences) | Meaning |
|---|---|---|
| Exact | ~140 | Value+job already a token (semantic colour classes, var() refs ×61) |
| Semantic (migrated) | 271 arbitrary values | text sizes (177), tracking (~30), layout px (~15), radii/shadows |
| Gap → new tokens | 3 clusters | success/warning tones, status soft fills, elevation shadows |
| Do not use | 3 clusters | emerald/amber palette classes (value matches a tone job, wrong system) |

## Mapping (by purpose)

### Colour — surface/text/border roles

| Raw value | Job | Semantic token | Class |
|---|---|---|---|
| `#f3f1eb` | page surface | `--background` (paper-100) | Exact |
| `#faf9f5` | raised surface / inverse text | `--card`, `--primary-foreground` (paper-50) | Exact |
| `#171715` / `#1b1b19` | text / primary fill | `--foreground` (ink-950) / `--primary` (ink-900) | Exact |
| `#e9e6de` | muted surface | `--muted`, `--secondary` (paper-300) | Exact (two roles, one value — kept, jobs differ: read-only audit note) |
| `#716e66` | subtle text | `--muted-foreground` (paper-900) | Exact |
| `#e2ded4` | hover fill | `--accent` (paper-400) | Exact |
| `#8e2f2f` | danger | `--destructive` (danger-700) | Exact |
| `#d5d1c6` / `#cbc7bb` / `#8a867b` | border / input / focus ring | `--border/--input/--ring` | Exact |
| `#bdb8ab` | scrollbar | `--scrollbar` (paper-700) | Semantic (was duplicated hex) |
| `#efede6` | prompt surface | `--prompt-surface` (paper-200) | Semantic (was duplicated hex) |
| `#1b1b19` board frame | material | `--board-frame` | Semantic |
| `#a8a294`, `#e8e4d9` | board squares | `--board-dark/light` (+ JS mirror) | Semantic (material, theme-constant) |
| `#f3f1eb`/`#625f56` 9px | board notation | `--board-notation-*` (+ JS mirror) | Semantic; 9px is library-internal style, documented exception in tokens.ts mirror |
| Analytics hex set (`#1b1b19,#5f5b52,#9c978a,#c7c2b6,#e2ded4`, `#d0cbc0`) | chart categories | `themePalette().pie/bar/ink/muted/grid` | Semantic via JS mirror |
| `rgba(27,23,21,0.04)` hairlines | grid lines | `color-mix(--foreground 4%)` | Semantic (theme-aware) |
| `rgba(23,23,21,0.12)` board shadow | elevation | `--shadow-board` | Semantic |
| `bg-black/35` dialog overlay | overlay | `--overlay` | Semantic |

### Colour — status tones (the palette leaks)

| Raw | Job | Token | Class |
|---|---|---|---|
| `emerald-900`/`emerald-700` (Badge success, StatusDot live/success) | success text/fill | `--success`, `--success-soft` | Gap → token created |
| `amber-900`/`amber-700`/`amber-950/50/800` (Badge warning, StatusDot, log kinds, settings notice) | warning text/fill | `--warning`, `--warning-soft` | Gap → token created |
| `bg-destructive/[0.04]`, `border-destructive/30` ×9 | error banner | `Alert` + `--destructive-soft` | Semantic via new component |

### Typography (177 `text-[Npx]` + ~30 tracking)

| Raw | Token | Class |
|---|---|---|
| 8px, 9px (84 occ.) | `--text-micro` (10px) | Semantic (value raised to readable floor; gate) |
| 10px (61) | `--text-micro` (exact value) | Semantic (tokenised) |
| 11px (26) | `--text-caption` | Semantic |
| 12px (2) | `--text-label` | Semantic |
| 13px (1 + glyph sites) | `--text-body`; glyphs keep 13px decorative | Semantic / documented exception |
| 15px (2) | `--text-title` | Semantic |
| 17px (1, wordmark) | `--text-heading` | Semantic |
| `text-2xl` (24px, 4 h1s) | `--text-display` (22px) | Semantic (2px shift, within font-size tolerance 1px? No — past tolerance; recorded as gate default merge, surfaces: page h1s) |
| tracking 0.06–0.14em variants | `.micro-label` (0.14em) for labels; 0.08/0.09/0.1em kept for badges/meta | Semantic (label cluster merged) |

### Spacing / size / radius / shadow / motion

| Raw | Token | Class |
|---|---|---|
| `rounded-[var(--radius)]` ×9, `rounded-sm` ×3, square panels | `--radius-md/sm` via `rounded-md/sm` | Semantic (panels normalised to radius-md) |
| `shadow-sm/lg/2xl/none` + board custom shadow | `--shadow-sm/md/lg/board` | Gap → tokens created (2xl→lg merge, 1 step) |
| `max-w-[1800px]`, `min-w-[480..720px]`, `h-[210px]` etc. | kept | Not mapped: single-use layout values (tokens.md never-token rule) |
| inline `style={{width: %}}` progress | kept | Content-set value, not a token |
| no motion tokens (ad-hoc 220ms board anim, status-pulse) | duration/easing presets | Gap → preset tokens created |

## Do not use (value matches, job differs or wrong system)

- `emerald-*`/`amber-*` classes — match success/warning jobs by eye but bypass the token palette; replaced by tokens above.
- `#faf9f5` (paper-50) as chart pie stroke / tooltip bg by literal — same value, but job is "tooltip surface" → `palette.tooltipBg`.
- `text-gray-*`-style classes: none existed (count 0); palette-use rule guards regressions.

## Ambiguous (≥2 fits, resolved by job)

- `#e9e6de` fits both `--muted` and `--secondary`: kept as two semantic aliases (jobs: read-only fill vs secondary-button fill). Not merged; both resolve per theme.
- Secondary vs accent hover (`bg-secondary/60` vs `bg-accent` in nav/buttons): kept per-component-site (nav uses secondary family, buttons use accent) — jobs differ (nav selection vs control hover). Flagged for future consolidation only if a third variant appears.

## Gaps

1. Success/warning soft fills had no tokens → created `--success-soft/--warning-soft` (+ dark remaps).
2. Elevation had no tokens → created `--shadow-*`.
3. Motion had no tokens → created duration/easing presets (Phase 6).
4. Board/chart JS colours had no channel → created `src/design/tokens.ts` mirror.

## Consistency by role

Distinct text sizes before: 7 arbitrary + Tailwind defaults. After: 7-token scale, 0 arbitrary
(except documented glyph/library exceptions). Distinct tracking before: 6 values. After: 2
(label 0.14em via micro-label; chip/meta 0.08–0.1em). Distinct hex in components before: 46
occurrences across 4 files. After: 0 (gate-enforced; token definition files exempt).

Status: actionable, complete. Every raw colour/size row maps to a role token or a listed
exception above.
Coverage: scanned `src/**/*.{ts,tsx,css}` (32 files with arbitrary values; 46 files total);
not scanned: `dist/`, `node_modules`, exported HTML report string CSS in `lib/export.ts`
(download artifact, own palette copy — flagged as follow-up, not product UI).
