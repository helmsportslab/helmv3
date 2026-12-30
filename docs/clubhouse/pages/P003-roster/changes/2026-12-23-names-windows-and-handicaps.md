# P003 — Changelog

## 2026-12-23 — Names in one order, windows named, handicaps asked for

```text
Design package: docs/clubhouse/pages/P003-roster/DESIGN.md
PR/commit:      agent/people-majors (#3187)
Actions:        CTL-P003-065 (Add your handicap)
Data impact:    none; scripts/repair/trim-player-names.ts is a script only and has not been run
Held items:     the player page half of the strokes gained window (handed to Stats)
```

### Changed

- Every list of players sorts by last name the same way, whatever spaces were
  saved around a name.
- Strokes gained on Roster says it covers the last ten rounds: the leader card,
  the column head, the phone caption and the export.
- On a player's phone a teammate with no handicap reads "No handicap". Your own
  row leads to where you add it.
- A player's card says "Scoring average" and "Strokes gained, a round" in full,
  and
  says Season once.
- Home names two quiet players in one sentence.
- A player's desktop roster fills the page, and Role stands over Class.
- On a player's profile the handicap says "Self-reported". It said "Index", but
  the player types the number and nothing checks it.
- Marking a player inactive while they have a round open now says so and names
  the
  round. The database still refuses it on purpose: a player who is not active
  can
  no longer save a round that belongs to the team.
- A player's profile said "Joined" over the day they came on to GolfHelm, which
  isn't the day they joined the team. It says "On GolfHelm since".
- A removed or inactive player is told once, and only if they really came off:
  two coaches doing it at the same moment send one notice.
