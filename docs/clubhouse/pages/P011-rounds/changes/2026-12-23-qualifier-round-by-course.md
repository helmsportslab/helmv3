# P011 — Changelog

## 2026-12-23 — A new qualifier round counts as the round set for its course

```text
Design package: none (root causes qualifiers C14, C17, C18)
PR/commit:      branch agent/qualifiers-majors
Contract IDs:   CH-11111
Actions:        the New round form reads every open round of a qualifier, with the
                course and tees each is set for
Data impact:    none
Held items:     none
```

### Changed

- **The round it counts as.** New round picks the open round that is set for the
  course and tees chosen, and otherwise the first still to play. Before, it
  always took the lowest number, so a card could land on a round set for another
  course.
- **Choosing the round.** With more than one round open, the player can choose
  which it is under "Qualifier round".
- **Another course.** When the round is set for another course or other tees,
  the form says so before the start. The player can still start.

### Verification

- `src/clubhouse/screens/rounds/**/__tests__` setup tests and
  `src/lib/golf/__tests__` round number tests.
- No picture from the running app yet.
