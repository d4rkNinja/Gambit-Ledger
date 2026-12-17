# Gambit Ledger design system — index

Single source of truth for the product UI. Start here; every claim links to evidence.

## Run records

- `.design-system/state.md` — boss playbook steps (done/skipped with reasons), gates with defaults applied.
- `.design-system/decisions.tsv` — append-only decision log (gate, why, evidence pointer).
- `.design-system/roles.md` — coordinator/worker/verifier roles; writer never grades itself.
- `.design-system/surfaces.tsv` — surface inventory.
- `.design-system/verdicts/` — per-surface worker verdicts (self-verified) + `verify-all.md` (independent verifier).
- `.design-system/captures/` — before, after-pilot, worker, verify, review (24 review captures) screenshot sets.

## Identity and type

- `assets/brand.md` — mark, variants (`mark.svg`, `mark-reversed.svg`, `mark-mono.svg`, `lockup-horizontal.svg`, `public/favicon.svg`), construction, clear space, colour.
- Typography: Inter (UI), Fraunces (display serif), JetBrains Mono (data/labels) — scale table in `tokens.md`.

## Tokens

- `tokens.md` — primitives → semantics → component layers, type scale, motion presets, JS mirror, governance.
- `token-mapping-report.md` — every pre-migration raw value mapped by purpose (Exact/Semantic/Do-not-use/Ambiguous/Gaps).
- Source of truth in code: `src/index.css` (`:root` + `.dark`), `src/design/tokens.ts`.

## Components (component-docs format, nine headings each)

- `docs/system/button.md`, `badge.md`, `dialog.md`, `alert.md`, `select.md`, `input.md` (Input/Textarea/Label), `card.md`, `common-components.md` (BrandMark, ThemeToggle, StatusDot, AgentColorDot, SectionHeading, MetricStat, EmptyState, OutcomeBanner, CopyButton, PieceGlyph).
- Registry: `ui/*` are canonical primitives; `common/*` are product components. New patterns start as candidates in `common/`; promote to `ui/` when a second surface needs them.

## Motion

Presets defined in `src/index.css` (`--duration-*`, `--ease-*`) and documented in `tokens.md` (motion table). Rules: transform+opacity only, enters ease out, exits shorter, press = 80ms scale 0.97, reduced-motion collapses everything. High-frequency surfaces use instant/micro presets only.

## Gates (run before landing UI changes)

```bash
npm run check:system            # token discipline gate (exit 0 required)
npm run check:system:self-test  # proves every rule fails on a plant
npx tsc -b                      # types
npm test                        # 123 lib tests
```

Allowlist (`scripts/check-allowlist.json`) holds the two documented exceptions and may only shrink.

## Reviews

- `audit-report.md` — Phase 1 before-state (counts, inventory, debt).
- `ui-review-report.md` — Phase 8 findings (3 should-fix, all fixed + re-captured), probes, edge cases, open decisions.
- `before-after.md` — capture pairs.

## Known follow-ups (not defects)

1. Agent-form duplication (AgentConfigDialog ↔ EntrantDialog) — styles migrated in both; extract shared form components on next touch.
2. `export.ts` HTML report palette copy → generate from `tokens.ts`.
3. Data-seeded capture pass (charts/inspector/leaderboard/log populated states) after seeding a finished benchmark.
4. `Switch`/`Tabs`/`ScrollArea` primitives exist but call sites use equivalents (documented per component).
