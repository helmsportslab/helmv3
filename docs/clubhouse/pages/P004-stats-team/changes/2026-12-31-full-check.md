# P004 — Changelog

## 2026-12-31 — Every detail checked: wiring, look and motion

Faults fixed, each with a test in `stats-ledger-ui.test.tsx`:

- Closing a detail returns focus to the pillar that opened it (desk and phone).
- On the phone, a pillar opened while the last detail slides away shows its own
  leg, not the last one's.
- A desk detail opened from a link stays closed after Overview or Escape, also
  on a reload, and keeps a window chosen inside it.
- The Tour mark's note shows only when a mark is drawn. A computer says Select.
- Under Reduce Motion a page opened directly no longer blanks and fades back.

Look, inside `.ch-stl-page` only (a player's page keeps its own):

- Team putting, Who gains and loses and Players take the ivory head and paper of
  the cards beside them. The desk's Players list is laid out as rows.
- Team scoring on a desk stacks its cards beside Round days, with no empty
  column.
- Season bests' names are read whole; at 320 and at large text the label takes
  its own line. At the largest text a figure's words stop where the figure does.
- Putting's bars on the phone are the desk's (the fill was 2.1:1 in dark).

Motion: a desk detail rises in and the overview fades back over `--ch-dur-base`;
a fade alone under Reduce Motion, nothing with Animations off.

- Loading page: the first card draws the lines above and under its chart, so it
  no longer waits half empty (`LedgerSkeleton.tsx`).
