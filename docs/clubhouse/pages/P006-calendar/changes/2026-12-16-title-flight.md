# Calendar phone: the event's title flies into its sheet

- Option C (owner pick, 2026-12-16, "I like C"). On the phone, tapping an
  event card still opens the event sheet from the bottom as before: same
  drag, detents and timing. As the sheet rises, the event's title lifts off
  the card and flies into the sheet's title, over the rise's own 520 ms on
  the iOS curve, so the two arrive together. Closing by Close, Esc or the
  dim flies it back into the card over the sheet's 280 ms drop.
- Cards that fly: the Day list card, the all-day band row, the List row and
  the player's To accept row (`data-ch-sheet-title`, the event's id). The
  sheet names the same id (`Modal` `titleFrom`, set in `Calendar.tsx`).
- The ghosts are share-morph's (`flyFigure` in `lib/share-morph.ts`), driven
  by `useSheetTitleFlight` (`lib/sheet-title-flight.ts`). They animate
  transform and opacity only, and stand in the dialog's top layer.
- A finger on the sheet or its dim ends a flight at once. A sheet dragged or
  thrown shut drops alone. Landing, a second tap, a route change and
  unmounting all end it, and both titles show again.
- Nothing flies under Reduce Motion, with Animations off, on the desk, or
  for a sheet opened any other way (a peek's Open, a link). Haptics are
  unchanged.

Verification: `lib/__tests__/sheet-title-flight.test.tsx` (paths, cleanup,
Reduce Motion, desk), plus Playwright WebKit frames at phone width in
`~/helm-audit-runs/2026-12-16-calendar-title-flight/`.
