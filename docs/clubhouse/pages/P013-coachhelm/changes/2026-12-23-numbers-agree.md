# P013 — Changelog

## 2026-12-23 — The numbers agree: ranges, comparisons, Track record, Monday brief

```text
Design package: none (root causes CH-C24, C29, C48, C58, C59, C60, C63)
PR/commit:      agent/coachhelm-numbers
Contract IDs:   none new
Actions:        insight-delivery (getTopInsightsForPlayers saves who saw a read)
Data impact:    new roster-card view rows carry the coach's id; demo and test teams add none
Held items:     open reads keep their old sentence until they are next refreshed
```

### Changed

- Reads: one list of putting ranges, a read opens with its comparison, and a
  player no longer has two "biggest" ranges.
- Standing: a gain no longer says how many weeks it "typically" takes. Nothing
  here measures that.
- Track record: every level prints the same measure, not wrong. "Below target"
  is said only when it is so, and the lowest level is never judged. The list is
  by subject in a coach's words, and two kinds of read on one part of the game
  are one row with their counts added up.
- Monday brief: it covers the last whole week, Monday to Sunday, whichever day
  it is opened, and says so ("Dec 14 to 20"). Out of date counts the rows that
  say it. The email still covers the week just ending in every time zone.
- Team: a read drawn on the board is saved as seen by the coach who opened it.

### Verification

- `coachhelm-standing.test.tsx`, `coachhelm-track-record.test.tsx`,
  `coachhelm-monday-brief.test.tsx`, `brief-team-zone.test.ts`, `brief.test.ts`,
  the cron's `route.test.ts`, `insight-delivery-roster-exposure-batch.test.ts`.
