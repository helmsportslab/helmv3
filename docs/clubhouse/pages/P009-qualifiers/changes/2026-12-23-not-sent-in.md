# P009 — Changelog

## 2026-12-23 — A coach sees the rounds nobody has sent in

```text
Design package: docs/clubhouse/qualifier-leaderboard/SPEC.md
PR/commit:      branch agent/rounds-not-sent-in
Contract IDs:   CH-09226, CH-09227, CH-09913, CTL-P009-084; words of CH-09501, CH-09901
Actions:        none
Data impact:    no schema change. One more read on the coach's page
                (loadQualifierUnsent), of the field's rounds still in progress
Held items:     none
```

### Changed

- **Not sent in.** A player's round that has a score on it but was never posted
  is listed on the coach's qualifier page: the day, the player, the round and
  course, and how many holes are in. It shows after four hours with nothing
  saved, the same rule as Team rounds, so a round being played stays under
  Live now.
- **Where.** Above the leaderboard on desktop, under it on the phone. Five rows,
  then Show all.
- **When it goes.** It stays on a closed qualifier, which still takes a round
  already started, and goes once the squad is confirmed.
- **Who.** Coaches only. A player who withdrew is left out.
- **A failed read** says so in the list's own place. The standings stay.
- **Catalog.** The closed note and the close confirm now read as the app does: a
  round already started can still be sent in.
