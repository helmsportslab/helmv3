# Shared pieces — 2026-12-17 — the qualifier board v2 last seen

- `styles/qualifier-board-v2.css`: the new-round banner, the brass "New"
  tag, the brass ring on a new card (an outline, so no raw shadow) and the
  "Posted" line. Tokens only, no keyframes.
- `preview/PreviewQualifiers.tsx`: `state=v2-seen` writes a last-seen mark
  of the board before three more rounds for the preview coach, then draws the
  board after them.
