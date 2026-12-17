# Shared pieces — 2026-12-17 — the qualifier board v2 states

- `styles/qualifier-board-v2.css`: the offline banner, the empty block and
  the loading skeleton's spacing, tokens only.
- `screens/qualifiers/QualifiersSkeleton.tsx`: `QualifierDetailSkeleton`
  takes `boardV2`; the qualifier's `loading.tsx` passes
  `clubhouse_qualifier_board_v2`, so a coach's phone waits on the new
  board's shape. Off, nothing changes.
- `preview/fixtures-qualifiers.ts`: `previewDetail` takes `trim` (`empty`,
  `first`) for the preview's `v2-empty` and `v2-first` states.
