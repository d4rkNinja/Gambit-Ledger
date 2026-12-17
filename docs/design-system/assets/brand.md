# Gambit Ledger brand identity

Refined existing identity (make-logo, refinement mode). The established brand was the
ink square with "GL" mono type beside a serif "Gambit Ledger" wordmark. The mark keeps
that footprint (ink square, paper glyph) and carries the product idea (chess reasoning)
as a knight profile built from grid shapes.

## Mark

Knight silhouette, grid-built (square coordinates, no traced outline, no image model).
Reads at 16 px: single filled silhouette on ink; the accent baseline rule is dropped
below 24 px (favicon keeps it, it survives as a 3px bar at 64 px design size).

## Variants

| Variant | File | Use |
|---|---|---|
| Primary (ink on paper) | `mark-primary.svg` | App header, light theme |
| Reversed (paper on ink) | `mark-reversed.svg` | Dark theme, board frame, avatars |
| Monochrome black | `mark-mono.svg` | Print, single-colour contexts |
| Icon only | `public/favicon.svg` | Browser tab, app icon |
| Horizontal lockup | `lockup-horizontal.svg` | Docs, exports, wide placements |

## Construction and spacing

- Canvas 64 units; knight occupies x 14–50, y 12–53; baseline rule 3 units at y 50.
- Clear space = 25% of mark width on all sides. Minimum size: 16 px digital.
- Wordmark: Fraunces 600, tracking −0.01em, sentence case ("Gambit Ledger").
  Lockup gap = 0.5 cap heights between mark and wordmark.

## Colour

Ink `#1b1b19` on paper `#f3f1eb` (contrast 15.9:1). Accent `#8e2f2f` used only as the
baseline rule and status-critical marks, never as text on paper at small sizes
(contrast 6.4:1, passes AA for text ≥ 14 px bold / 18 px).

## Rules

- Do not redraw the knight, add gradients, outlines, or shadows.
- Do not set the wordmark in mono or all-caps.
- Do not place the ink mark on the board squares or busier than mid-grey grounds.

Source note: mark built from grid shapes per make-logo rules (no traced input, no brand
reference named, no clearance claimed). Distance/calibration check skipped: existing
brand refinement, not a new identity (recorded in .design-system/state.md).
