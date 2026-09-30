# APPLE HIG DIGEST — rules extracted for Pensieve's UI
# Sources: developer.apple.com/design/human-interface-guidelines
# (typography, layout, color, dark-mode, motion, accessibility) — read end-to-end 2026-08-23.

## TYPOGRAPHY (iOS Dynamic Type, default "Large" size class)
| Style        | Weight    | pt | Leading |
|--------------|-----------|----|---------|
| Large Title  | Regular   | 34 | 41      |
| Title 1      | Regular   | 28 | 34      |
| Title 2      | Regular   | 22 | 28      |
| Headline     | Semibold  | 17 | 22      |
| Body         | Regular   | 17 | 22      |
| Subhead      | Regular   | 15 | 20      |
| Footnote     | Regular   | 13 | 18      |
| Caption 1    | Regular   | 12 | 16      |
| Caption 2    | Regular   | 11 | 13      |
Rules: body = 17pt; nothing below 11pt EVER; secondary text is a lighter
color at 15pt (not tiny); tabular figures for changing numbers.

## TOUCH TARGETS / LAYOUT
- Minimum control size 44x44pt (accessibility table); optimal 44pt height.
- 8-pt spacing grid: use increments of 8 (8/16/24/32).
- Standard screen margins: 16pt on compact widths.

## COLOR / DARK MODE
- Semantic colors over raw hex: systemBackground, secondarySystemBackground,
  label, secondaryLabel — they auto-adapt.
- Dark mode uses BASE (dimmer, recedes) vs ELEVATED (brighter, advances)
  background sets. Sheets/popovers = elevated (lighter than the base behind).
- Contrast: minimum 4.5:1; strive 7:1 for small text.
- Avoid pure black surfaces (#000) and pure white text — use dark grays
  (#1C1C1E-ish systemBackground dark ≈ #000/#1C1C1E elevated) and off-white
  labels to soften harshness.
- Don't just invert light palette; design dark-specific values.

## MOTION
- Motion must follow gestures and expectations; never make people wait for
  an animation before continuing (interruptible).
- No motion for its own sake. Typical transition durations ~0.2–0.35s with
  decelerate curves for entrances.

## ACCESSIBILITY
- Check contrast in BOTH modes; Dynamic Type should scale UI text.

## MAPPING TO PENSIEVE (current → HIG target)
| Pensieve element            | Now            | HIG target                  |
|-----------------------------|----------------|-----------------------------|
| Header title                | 17px           | Headline 17 semibold ✓(bump)|
| Section label / counter     | 14px           | Subhead 15                  |
| Drawer rows                 | 13–14px        | Body 17 or Subhead 15       |
| Notes/bookmark sub-labels   | 11px           | Caption ≥12 (raise)         |
| aa-panel labels             | 12px caps      | Footnote 13                 |
| Bars bg                     | #211b15 solid  | semantic + slight elevation |
| Bottom sheet vs bars        | same color     | sheet ELEVATED (lighter)    |
| Night page bg               | #0d0c0a ✓      | not pure black ✓            |
