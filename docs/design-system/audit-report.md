# Phase 1 audit — Gambit Ledger (before state)

Baseline: `npx tsc -b` exit 0; 123 lib tests; captures in `.design-system/captures/before/` (arena 1440/390).

## Counts (node-verified grep over `src/**/*.{ts,tsx,css}`)

| Pattern | Count | Notes |
|---|---|---|
| Arbitrary `-[...]` values | 271 in 32 files | text sizes dominate |
| `text-[Npx]` | 177 | 10px×61, 9px×55, 8px×29, 11px×26, 15/13/17/12px rest |
| `tracking-[…em]` | ~30 | 0.06–0.14em ad hoc |
| Hex `#rrggbb` | 46 in 4 files | index.css 23, AnalyticsView 13, ChessArenaPanel 4, export.ts 6 |
| `rgba()` | 9 in 3 files | hairlines, board highlights |
| Palette leaks | badge/StatusDot/log (emerald/amber) | off-palette status tones |
| `dark:` | 0 | no dark theme at all |
| Fonts loaded | 0 | Inter/JetBrains Mono declared, never loaded |

## Component inventory

- ui/ (12 shadcn-style Radix primitives): button, badge, card, dialog, input, label, scroll-area, select, separator, switch, tabs, textarea. Card/Tabs/ScrollArea largely bypassed by hand-rolled equivalents.
- common/ (7): CopyButton, EmptyState, MetricStat, OutcomeBanner, PieceGlyph (white/black both `text-foreground` bug), SectionHeading, StatusDot.
- Feature: Header, ArenaView + 5 arena panels, AnalyticsView, ExecutionInspector, HistoryView, TournamentView + EntrantDialog + LeaderboardTable.

## Duplicated patterns (extracted during migration)

1. Error banner div ×9 → `ui/alert.tsx`.
2. Table-header class ×4 → `.micro-label`.
3. Agent W/B dot ×4 → `common/AgentColorDot.tsx`.
4. `hostSummary()` ×2 → `lib/utils.ts`.
5. `border border-border bg-card` panels ×27 → `.panel`/`Card` (documented divergence, same tokens).
6. AgentConfigDialog ↔ EntrantDialog form duplication (~660 lines) — left intact by design (coordinator-owned follow-up, gap G1 in S5 verdict).

## Accessibility gaps found → disposition

- 84 text occurrences at 8–9px → raised to 10px floor (text-micro token).
- No live regions → header status `aria-live="polite"` (already tokenised), log list `aria-live` gated by Follow toggle (post-verification fix).
- History error banners missing `role="alert"` → fixed via Alert.
- Unassociated dialog labels → paired htmlFor/id (verified: zero unpaired).
- Charts colour-only (pie) → adjacent legend text exists; numeric tooltip sizes are library props (documented).
- Board not keyboard-operable → move-list buttons are the keyboard path (kept, covered by global `:focus-visible`).

## Prioritised debt → where it landed

- P1-1 form duplication → follow-up gap (styles migrated in both; dedupe not in this run's scope).
- P1-2 board/chart hex bypass → `src/design/tokens.ts` mirror + `.board-*` tokens.
- P1-3 PieceGlyph bug → fixed (paper fill + ink shadow for white).
- P2-4 type scale → 7-token scale. P2-5 Alert/DataTable → Alert + micro-label (DataTable not built; tables keep native markup with shared header class, documented). P2-6 status tokens → created. P2-7 radius/shadow → tokens.
- P3-8 fonts loaded. P3-9 dark theme added. P3-10 Tabs/ScrollArea still hand-rolled equivalents (documented in card.md/select.md; navigation is tab-state, not Radix Tabs). P3-11 inline styles: 2 remain, both content-set (progress %, pie swatch from palette).

Strengths kept: single-source palette, CVA discipline, `cn()` everywhere, `.focus-ring`, reduced-motion reset, lazy views, null-safe metrics.
