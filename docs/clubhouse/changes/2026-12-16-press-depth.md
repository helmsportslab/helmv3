# Shared pieces — 2026-12-16 — the press well: keys and cards read pushed in

Owner, 16 Dec 2026: "The tactile press feedback I like a lot, like the button
being indented with touch and bouncing back up… any opportunities you see do
em and make em buttery." The press timing and curves are unchanged (50 ms
finger delay, at least 110 ms shown, 0.97 over the press beat on ease-out, back
over release on the iOS curve, no overshoot); the press now also has depth.

- `styles/ui.css` `.ch-press-well`: an inset shade drawn inside a face, inset 0
  so the hit area never changes. Its opacity fades in over the press beat on
  ease-out when the face carries `data-ch-pressed` and out over release on the
  iOS curve. Only opacity moves (motion audit F6: never an animated
  box-shadow). It answers the press mark only, never `:active`, so it waits
  out the 50 ms finger delay with the scale and a scroll (`data-ch-scrolling`)
  or a finger sliding off never lights it. Reduce Motion narrows it to the
  shared crossfade like every opacity; Animations off zeroes the beats.
- `styles/tokens.css`: `--ch-press-well` (paper) and `--ch-press-well-deep`
  (green, ink, danger) in both themes; `--ch-primary-shadow-sunk` and
  `--ch-btn-secondary-shadow-sunk`, the pressed key's ring only.
- `ui/Button.tsx`: every filled key (primary, secondary, ink, danger) renders
  the well; a ghost key does not. A key with the well steps its elevation down
  while pressed (ring only; the cast and lit edge go) and the well draws the
  inset the old pressed token snapped on, so it fades.
- `styles/section-menu.css`: tile and Up next card positioned for the well.
- Cards (page logs): section menu tiles opt into scale 0.97 plus the well;
  roster leader cards (already scaling) gain the well; full-width cards that
  open something (player Up next, stats summary cards, the menu's Up next)
  take the well without scale, keeping CH-1606.
- Test: `ui/__tests__/press-well.test.tsx`.
- Evidence (Playwright WebKit, 402 x 874, light and dark, rest and 150 ms into
  a held touch press): `~/helm-audit-runs/2026-12-16-premium-press/`.
