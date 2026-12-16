# Shared pieces — 2026-12-16 — a card's title flies into its sheet

- `lib/share-morph.ts`: the per-figure paths now live in `shareScale`,
  `shareTransforms` and `pairGhosts`, which `flyShare` uses, with no change
  in behavior. New `flyFigure` flies one named element into another on the
  caller's timing, inside a given layer (an open dialog's top layer). It
  measures from that layer's own corner and hides both ends by opacity.
- `lib/sheet-title-flight.ts` (new): `useSheetTitleFlight` flies the tapped
  card's title into a phone sheet's title over the rise. It flies back over
  the drop only while the sheet still shows that title. A finger ends it,
  and a dragged close drops alone. Nothing flies under Reduce Motion, with
  Animations off, or on the desk.
- `ui/Modal.tsx`: a `titleFrom` key turns it on (Calendar's event sheet).
- `lib/dialog-lifetime.ts`: exports `CH_SHEET_LEAVE`, the sheet's close beat.
