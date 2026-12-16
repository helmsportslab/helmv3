# Shared pieces — 2026-12-16 — a push carries every marked figure

- `lib/share-morph.ts`: a tap now takes every `data-ch-share` figure in the
  row, one per key, and each flies to its match on the pushed page over the
  push's own 520 ms on the iOS curve (before, only the first). A figure with no
  match on the new page loses its mark in the copy beneath; a marked figure of
  the new page that nothing flies to stays on show (`data-ch-share-stay`), so
  it no longer blinks in when the push lands. A name scales by its type size
  (`data-ch-share-fit="type"`), as a long course name may wrap where it lands,
  and a name cut by its row's ellipsis travels cut. Ghosts also copy
  `text-shadow`, `overflow` and `text-overflow`. Transform and opacity only;
  never under Reduce Motion or Animations off, as before (those never push).
- `ui/Avatar.tsx`: a `share` key marks the coin; its ghost draws the initials
  as text (`data-ch-share-text`), since CSS draws them on the coin.
- `styles/shell.css`: the waiting rule skips `data-ch-share-stay`.
- `styles/glass.css`: Increase Contrast gives the desktop glass overlays
  (search, Bell, glass dialog) an opaque fill and the contrast hairline and
  strong border, from existing tokens. Their own 80% and 55% fills had no
  contrast fallback once the shared block dropped the blur.
