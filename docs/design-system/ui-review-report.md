# UI review — Gambit Ledger design-system migration

Ready to ship: yes, with fixes applied. Zero blocking, zero open should-fix.

## Review record

- Source: running app at http://127.0.0.1:5173 (Vite dev), headless Chrome via CDP (`scripts/capture.mjs`).
- Widths: 320 / 375 / 430 / 768 / 1024 / 1440 / 1920 (arena at all seven; other surfaces at 320/768/1440, plus mobile 390 from the verifier pass).
- Themes: light + dark (emulated `prefers-color-scheme`; theme pinned via localStorage bootstrap, mirroring a real user choice).
- Tool: CDP captures + DOM overflow probe (element rects vs viewport), plus real Tab-key focus probe by the independent verifier.
- Criteria: ui-review `references/criteria.md` (13 criteria) with the installed system's rules first (tokens, Never list).
- Purposes (assumed, caller gave none): Arena = run/configure a benchmark; Analytics = compare agents; Inspector = audit turns; History = reopen/export runs; Tournament = run round-robin.

## Findings, sorted (all fixed in-loop)

### blocking — none

### should-fix (fixed, re-captured)

1. Transport labels truncated ("Step tu…", "Pa…") in the 260px arena rail at 1024px — criterion 11 (content holds at extremes). Evidence: `arena-1024.png` before vs `arena-1024-fixed.png` after. Fix: caption size, no truncation spans, tighter padding. Coordinator fix in `BenchmarkControls.tsx`.
2. "NO RESULT YET" badge wrapped mid-phrase at 1024px — criterion 10 (matches rest of product / one-line chips). Evidence: `arena-1024.png`. Fix: `whitespace-nowrap` on Badge base. `badge.tsx`.
3. Agent dialog opened shifted up-left, title off-screen — criterion 6/12. Evidence: `arena-dialog-1440.png` before. Root cause (two stacked, both fixed): Tailwind v4 `translate` property composes additively with animated `transform: translate()` in `dialog-in` keyframes (double offset), and Radix autofocus scrolled the form. Fix: keyframes animate only rise/scale (`index.css`, with explaining comment), `onOpenAutoFocus` prevents scroll-into-view (`dialog.tsx`). After: `arena-dialog-fixed2.png` — centered, title visible, footer actions reachable.

### note (accepted, documented)

4. Left-rail agent model/URL lines truncate with ellipsis at ≤1440px (mono meta line). Mitigated with `title` tooltips (AgentConfigCard). Criterion 11 tolerates truncation for non-identifying metadata; model/host remain fully visible in the configure dialog. Raiser: verifier + review.
5. Board notation renders at 9px (react-chessboard internal style). Library-internal, documented in `docs/system/tokens.md` as the one size exception. Not text the user must read to operate (move list is the keyboard path).
6. Populated/data states (charts with games, inspector detail, leaderboard rows, log streaming) not rendered — headless profile has no saved benchmark and write actions were never clicked. Marked below as not shown, not as defects.

## Edge cases

- empty: shown (all five surfaces, no-data branches render cleanly).
- loading: lazy-view fallback captured implicitly during tab switches; skeleton is the mono "Loading workspace" state (kept, tokenised).
- error: Alert paths verified by code + theme tokens; runtime trigger not exercised (no failing action performed).
- partial data: not shown (no seeded profile).
- long content: board/log rails scroll internally; proven at 320px (stacked layout, no page h-scroll: probe `hScroll:false` at every width).
- narrowest/widest/layout-switch: 320/1024 (lg switch) / 1920 captured; no overflow anywhere (all 24 probes `overflowing:[]`).
- first use vs returning: first-use (empty profile) shown.
- offline: not shown (app is local-first; no network calls in empty state).
- post-action success: not shown (write surfaces not clicked by design).
- touch: compact nav is icon-only ≤640px with aria-labels; tap targets 28–32px (dense desktop-first product; noted limit in docs).
- reduced motion: captured with emulation (`arena-reducedmotion-1440.png`); global reset + `prefers-reduced-motion` block in CSS.
- rapid repeat / throttled CPU: not probed (static captures; independent verifier's real-Tab probe covered focus visibility).

## Probes run

- Overflow probe: 24/24 captures, `hScroll:false`, `overflowing:[]`.
- Keyboard: independent verifier drove real CDP Tab events — nav sequence reaches all tabs, `:focus-visible` ring computes `solid 2px` ring token. Dialog/select traversal not probed (recorded).
- Gate: `node scripts/check-system.mjs` exit 0 (9 allowlisted, both documented); `--self-test` exit 0; `npx tsc -b` exit 0; `npm test` 123/123; `npm run build` exit 0.
- Palette leak scan: `rg -i "emerald|amber" src` = 0 matches.

## For a person to decide

1. Micro-label/tracking consolidation: two label styles remain (0.14em micro-label vs 0.08–0.1em chip/meta). Merging is a taste gate if ever desired; both are tokens now.
2. Data-seeded visual pass: seed a finished benchmark (run one match with a real key, or import the sample export JSON in History) and capture populated Analytics/Inspector/History/Tournament states. One-command path: History → Import JSON with an exported record.
3. `export.ts` HTML report palette is still a copied string (allowlisted). Generate it from `tokens.ts` on next touch.

## Dismissed and left out

- "Spacing feels tight/loose" class comments without a criterion — dropped per ui-review rules.
- Token-compliance detail beyond the gate (e.g. exact tracking values) — token-mapping owns it; report linked.
- Page-width 1800px cap and fixed chart heights — layout contracts, not defects (readable at 1920px capture).

Coverage: routes arena/analytics/inspector/history/tournament/dialog; widths 320–1920 (7), themes light+dark, probes overflow/keyboard/gate; not covered: write flows, populated data states, dialog/select keyboard traversal, physical screen-reader announcement.
