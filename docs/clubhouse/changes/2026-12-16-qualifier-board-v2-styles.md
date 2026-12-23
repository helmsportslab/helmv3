# Shared pieces — 2026-12-16 — the qualifier board v2 band's stylesheet

- `styles/qualifier-board-v2.css` (new): the forest band, its status pill,
  four fact tiles, the winner and team rows and the lock row with Reopen, for
  the coach's phone qualifier board behind `clubhouse_qualifier_board_v2`.
  Tokens only; the live dot reuses `.ch-pulse` from `styles/motion.css`
  (three beats, not infinite: the spec's 2 s loop waits on Open decision 4).
  Nothing else changes, and nothing draws it while the flag is off.
