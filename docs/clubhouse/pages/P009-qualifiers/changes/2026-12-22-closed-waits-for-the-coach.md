# P009 — Changelog

## 2026-12-22 — A closed qualifier waits for the coach before anyone reads Missed

```text
Design package: docs/clubhouse/qualifier-leaderboard/SPEC.md
PR/commit:      #3142
Contract IDs:   CH-09911
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

The coach's phone board, in three places:

- **Closed, squad not confirmed.** The groups read "On score" and "Waiting on
  your picks" (or "Below the line" with no pick to make). "Made the team" and
  "Missed" now wait until the coach confirms. The header avatars read "On
  score", "5 of 6 players", and the line under the last place reads "holds the
  last spot by 3 shots" instead of "made".
- **Players level at the last place on score.** They share one group, "Tied at
  the line", and each card reads "Tied". No line splits them.
- **Different numbers of rounds.** After the close, a gap in shots shows only
  between players with the same number of counting rounds. Otherwise the card
  keeps "1 of 3 rounds" and Won by reads "Unequal rounds". This reaches the
  player's own card too.

### Verification

- `src/clubhouse/screens/qualifiers/board-v2/__tests__/`: derive, zones, head.
- No picture from the running app yet.
