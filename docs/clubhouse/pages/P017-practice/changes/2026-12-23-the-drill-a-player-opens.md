# P017 — Changelog

## 2026-12-23 — A player can read the whole drill from their stop

```text
Design package: rootcause PRAC-C4
PR/commit:      #3207
Contract IDs:   none new
Actions:        none
Data impact:    none; read from the published plan's own copy of the drill
Held items:     none
```

### Changed

- A stop's drill opens. The sheet shows the set-up, drawn and written, the goal,
  the levels, what to bring, the scoring and the coach's video. It used to stop
  at the name and the goal.
- The stop on now, on the Practice page, has See the drill.
- It is the drill as it was when the plan was published, so a later edit in the
  drill library doesn't change a plan players already have.
- A drill with only a name and a goal looks as it did. There is nothing to open.
