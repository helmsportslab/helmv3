# P003 — Changelog

## 2027-01-01 — Rows, header and top buttons match the cards

- Fixed: on iPhone the best and worst dots of the last five were cut in half.
  The row clipped its dot strip, and a dot stands half its size past it. The
  strip is never clipped now, for any score.
- The list wears the cards' brass edge, its header (the card's title on iPhone)
  the season card's green, with the sorted column in brass. The chosen row and a
  player's own row sit inside the card's inner keyline.
- Coach only: each coin carries the player's place when the list is ordered by
  scoring average or strokes gained. Ties share one; early reads, inactive
  players and a search never change it (`rosterPlaces`, `sort.ts`).
- Coach only: the average says how far it is from the team's. The newest round
  is ringed in brass, and a line under the desktop table explains the dots.
- Export, Invite players, Sort and the roster limit are paper in a brass edge;
  Invite players leads in green.
- Fixed: on a laptop-width desktop with someone out, the table cut off its last
  columns. They close up to fit, and scroll sideways under 1263 px. Layout is
  otherwise unchanged.
