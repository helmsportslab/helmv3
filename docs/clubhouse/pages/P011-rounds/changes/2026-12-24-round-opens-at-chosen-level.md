# P011 — Changelog

## 2026-12-24 — A round opens at the live level setup showed

```text
Design package: none (a fix)
PR/commit:      branch agent/live-share-start-choice
Contract IDs:   CH-16689 (new), CH-16660, CH-16664 (unchanged)
Actions:        setLiveShare (existing), now also called at Start
Data impact:    none (no database change; the round's own live level is set by the existing function)
Held items:     none
```

### Changed

- **Start sets the level on the round.** "Show this round live to" was held for
  the next new round only. A start that picked up a round the player had already
  saved with no shots left that round at its old level, whatever setup showed.
  Start now sets the shown level on the round itself before it opens. The saved
  default isn't touched.
- **When it can't be set, the round still opens and says so** (CH-16689), with
  Try again. A level picked later in the Sharing sheet always wins.
- Qualifiers and tournaments are unchanged: the database sets those.
