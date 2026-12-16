# Gestures: panel detents, tab swipe, peek pull-away

- `lib/panel-drag.ts`: a panel over a live view dragged by its grab between
  raised, middle and folded, on the sheet's physics (rubber band, release
  speed, smooth spring, `snap` on a new detent). Course view uses it.
- `lib/tab-swipe.ts`: swipe sideways between peer tabs, with the
  segmented chip following (`chSegFollow` in `ui/Segmented.tsx`;
  `useSlidePlate` takes an `offset` so the chip's move starts where the
  finger left it). Team Hub uses it.
- `lib/peek-drag.ts`: a peek's card can be pulled down and away once the
  hold has let go. Past a quarter of its height or flicked, it closes with
  `settle` and carries on at the throw's speed while it fades; else it
  springs home. Esc, the dim and the actions still close it, and a close
  that way mid-drag ends the drag, so its release closes nothing again.
- The numbers sit in `lib/gesture-rules.ts` with the other gestures'.
