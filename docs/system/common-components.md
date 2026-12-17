<!-- draft: component-docs for src/components/common/* (small shared components) -->
# Common components

Small shared components under `src/components/common/`. Each entry follows the same nine headings, compressed (they are simple); the full format applies to ui/ primitives.

## BrandMark

### Description

Product mark: knight profile on ink square with accent baseline. Source `src/components/common/BrandMark.tsx`; art rules in `docs/design-system/assets/brand.md`.

### Examples

`src/components/Header.tsx` header lockup.

### Variants

None. Size via `className` (`size-7` default).

### States

None (decorative, `aria-hidden`).

### Props

| Prop | Type | Default | When to change |
|---|---|---|---|
| `className` | string | `size-7 shrink-0` | Size only |

### Usage

Header lockup and favicon contexts. Never redraw; use token fills (`--primary`, `--primary-foreground`, `--destructive`).

### Accessibility

`aria-hidden="true"`, `focusable="false"`; the adjacent wordmark text carries the name.

### Tokens

`--primary`, `--primary-foreground`, `--destructive`.

### Related

`docs/design-system/assets/mark.svg` (static variants).

---

## ThemeToggle

### Description

Light/dark switch (icon button). Source `src/components/common/ThemeToggle.tsx`.

### Examples

Header right cluster.

### Variants

None. Icon follows state (Sun in dark, Moon in light).

### States

- press: stores explicit choice (`localStorage gambit-theme`), applies `.dark` on `<html>`.
- Untouched: follows OS `prefers-color-scheme` live.

### Props

None.

### Usage

- `rule/theme-toggle-persist`: Persist only on explicit click; never persist the system-derived initial value, because that would freeze OS following. Evidence: ThemeToggle source (apply-only effect). Check: ui-review probe (emulated scheme flip without stored key).

### Accessibility

`aria-label="Switch to {next} theme"`, title tooltip same text. Keyboard operable (Button).

### Tokens

Button outline/icon-sm tokens; `.dark` class on root remaps all semantic tokens.

### Related

`index.html` bootstrap script (pre-paint theme application).

---

## StatusDot

### Description

6px status colour dot, optionally pulsing. Source `src/components/common/StatusDot.tsx`.

### Variants

`tone`: `live` (success, pulsing while running), `muted`, `success`, `warning`, `danger`; `pulse: boolean`.

### Props

| Prop | Type | Default |
|---|---|---|
| `tone` | union above | `muted` |
| `pulse` | boolean | `false` |

### Usage

Always beside text (header status, player strips). Never the sole carrier of meaning (dot is `aria-hidden`).

### Accessibility

Decorative; adjacent text carries state. Header status text sits in an `aria-live="polite"` region so run-state changes announce.

### Tokens

`--success`, `--warning`, `--destructive`, `--muted-foreground` at 40%.

---

## AgentColorDot

### Description

White/Black identity chip (W/B letter in bordered circle). Replaces 4 hand-copied copies. Source `src/components/common/AgentColorDot.tsx`.

### Variants

`color: white | black` (paper chip vs ink chip).

### Props

`color` required; `className`/`textClassName` for size overrides (player strips use size-6).

### Usage

Agent identity everywhere (cards, strips, inspector badges, schedule rows). Letter is `aria-hidden`; adjacent label/model text names the agent.

### Tokens

`--foreground`, `--background` pairs (theme-flipping).

---

## SectionHeading

### Description

Indexed micro-label row with optional right action. Source `src/components/common/SectionHeading.tsx`. Props: `index?`, `title`, `action?`.

### Tokens

`.micro-label` (`--text-micro`, `--muted-foreground`).

---

## MetricStat

### Description

Label + tabular mono value + optional hint. Source `src/components/common/MetricStat.tsx`. Props: `label`, `value`, `hint?`.

### Tokens

`.micro-label`, `.metric-value` (`--text-title`).

---

## EmptyState

### Description

Dashed-border empty region with serif title. Source `src/components/common/EmptyState.tsx`. Props: `title`, `description`, `action?`.

### Usage

Five top surfaces' no-data states (Analytics, Inspector, History, Tournament, Arena waiting). First action belongs in `action` slot.

### Tokens

`--border`, `--text-heading` serif, `--text-caption`.

---

## OutcomeBanner

### Description

Terminal outcome region (badge + reason + winner + detail). Source `src/components/common/OutcomeBanner.tsx`. Prop: `outcome: BenchmarkOutcome | null`.

### Variants

Chess outcome (card), aborted (secondary), benchmark failure (destructive soft). No-outcome renders "No result yet" neutral row.

### Accessibility

Text carries outcome; badge tone is redundant encoding.

### Tokens

Badge tones, `--destructive-soft`, `--text-caption`.

---

## CopyButton

### Description

Ghost button copying a value with transient Copied/failed feedback. Source `src/components/common/CopyButton.tsx`. Props: `value`, `label?` (default "Copy").

### States

idle → copied (1.4s) / failed (1.4s); `aria-live="polite"` on the button announces the change.

### Tokens

Button ghost/sm tokens.

---

## PieceGlyph

### Description

Unicode chess glyph for captured-piece rows. Source `src/components/common/PieceGlyph.tsx`. Prop: `piece` (SAN letter).

### Usage

Decorative (`aria-hidden`). White pieces render paper-coloured with ink text-shadow outline (fixes the audited both-foreground bug); black pieces solid ink. Text is `text-[13px]`/`text-[15px]` decorative sizes at call sites — element-scoped exemption from the type scale (glyph legibility, single character).

### Tokens

`--background`, `--foreground`.

Sources: `src/components/common/*` as listed per component; rg call-site counts per worker verdicts.
Conflicts: PieceGlyph sizing exemption is intentional and documented here (check-system allows on-scale sizes; 13px is on-scale).
Guessed at: none beyond per-component notes.
