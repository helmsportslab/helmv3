# P017 — Changelog

## 2026-12-23 — The player's plan has its own page on a computer

```text
Design package: rootcause PRAC-C31
PR/commit:      #3207
Contract IDs:   none new
Actions:        none new (choosing a stop stays on the page)
Data impact:    none
Held items:     none
```

### Changed

- On a computer the plan is the page's width: the player's stops down the left, the
  chosen one on the right with its drill drawn and written, its results and its score.
  It was one reading column in the middle of the screen.
- It opens on the stop on now, else the next one, and follows practice until the player
  chooses a stop or starts on its score. A score typed at one stop is still there after a
  look at another.
- A stop's row says when it is scored, and when a score of theirs is waiting to send or
  wasn't saved.
- The loading page has the same two columns. A phone keeps its one column.
