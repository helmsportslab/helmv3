# Summary cards read pushed in

A stats summary card (`screens/stats/SummaryCard.tsx`) carries the press well
(deep on the feature card), fading in with its existing pressed shadow. It
still never scales (CH-1606; `stats-summary-cards.test.tsx`). Shared piece:
`docs/clubhouse/changes/2026-12-16-press-depth.md`.
