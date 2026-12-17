# Before / after captures

All captures: headless Chrome via `scripts/capture.mjs` (CDP, emulated colour scheme, theme pinned). Before = pre-migration main; after = post-migration + refinement fixes. No write actions clicked in any capture. Copies live in `review/` beside this file; originals in `.design-system/captures/`.

| Pair | Before | After | What changed |
|---|---|---|---|
| Arena 1440 light | `review/arena-before-1440.png` | `review/arena-after-1440.png` | Loaded Inter/JetBrains Mono/Fraunces (was system fallback), token type scale, brand mark replaces "GL" block, radius-md panels, theme toggle in header |
| Arena dark | (did not exist) `.design-system/captures/before/arena-390.png` (system-dark render of light-only app) | `review/arena-after-dark.png` | Dark theme did not exist; now full semantic remap. Compact nav icon-only ≤640px (was clipped labels) |
| Arena 1024 transport | `review/arena-transport-before.png` | `review/arena-transport-after.png` | Badge no-wrap; Pause/Step turn/Stop labels fully visible (was truncated) |
| Agent dialog | `review/dialog-before.png` | `review/dialog-after.png` | Centered panel, title visible on open (was shifted + scrolled past title) |
| Analytics empty 768 | verifier `.design-system/captures/verify/analytics-light-768.png` | `.design-system/captures/review/analytics-768.png` | Tokenised empty states (identical layout, token type) |
| Tournament 390 | verifier `.design-system/captures/verify/tournament-light-390.png` | `.design-system/captures/review/tournament-320.png` | Token roster/HUD; NO KEY badges use warning tokens (was amber palette) |

Mechanism proof (no screenshot needed): `node scripts/check-system.mjs` exits 0 tree-wide (9 documented allowlisted findings); before migration the same patterns produced 271 arbitrary-value occurrences.
