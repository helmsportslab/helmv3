# P009 — Changelog

## 2026-12-23 — A shorter form, the board first on desktop, and rows that never jump

```text
Design package: docs/clubhouse/qualifier-leaderboard/SPEC.md
PR/commit:      branch agent/qualifiers-polish
Contract IDs:   CTL-P009-085
Actions:        none
Data impact:    none. The form no longer asks for an entry deadline; one already
                saved is left as it is
Held items:     saving an edit all or nothing needs a database function
```

### Changed

- **Nine-hole rounds.** Pace is worked out per hole, so a nine-hole card no
  longer counts as a full round, and a player sees the note about mixed lengths
  too. When only each player's best rounds count, rounds of the usual length
  count first and a round longer or shorter than most only makes up the number.
  The form says so. In the final standings a player who played nine holes in a
  round stays above one who skipped it.
- **Cut lines and titles** follow the squad's state: a confirmed squad reads as
  decided, not as a line still to beat.
- **While play is on,** the phone board prints the figure that sets the order,
  and rounds due leaves out players who withdrew.
- **New and edit forms.** They open on the name, dates, rounds, courses, squad
  and players. The rest sits under "More settings". The entry deadline is gone:
  nothing in the app used it.
- **Changing the ranking rule on a live qualifier.** Before the coach saves, the
  form says who gains and who loses a place on score.
- **One qualifier on desktop.** The leaderboard opens the page. Dates, entrants,
  rounds submitted, course and spots moved into the column beside it, and
  players on the course follow the board. A player's own rounds still lead their
  column.
- **The list's title.** A coach's page no longer prints "Qualifiers" twice.
- **Places.** The selection page says "4 on score · 1 pick", in the same words
  as the rest of the tab, and "No places on score" when every place is a pick.
- **Rows that move.** A second score that lands while rows are still moving
  carries on from where each row is drawn. A new row settles into its place
  without passing it.

### Verification

- `qualifier-form-short.test.tsx`, `motion.test.tsx` (board-v2),
  `qualifiers.test.tsx`.
- No picture from the running app yet, and the page's height at 1440 by 900 is
  not measured.
