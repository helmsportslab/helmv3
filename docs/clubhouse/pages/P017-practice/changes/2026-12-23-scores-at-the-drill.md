# P017 — Changelog

## 2026-12-23 — A player enters a score at the drill's own stop

```text
Design package: rootcause PRAC-C15
PR/commit:      #3207
Contract IDs:   none new
Actions:        savePracticeScore, clearPracticeScore (unchanged)
Data impact:    none; the same scores are saved the same way
Held items:     none
```

### Changed

- Each scored drill takes its score in the stop it belongs to. The scores used
  to sit in a list of their own under the day.
- The stop on now, on the Practice page, takes its score too.
- The score box shows the player's last score at that drill in grey, and − and +
  count on from it. Nothing is saved until Save.
- A drill at a station the player's group doesn't visit no longer asks them for
  a score. A score already entered there still shows, and a coach can still
  enter one.
- A drill whose block the player has no stop in keeps its place under the day.
