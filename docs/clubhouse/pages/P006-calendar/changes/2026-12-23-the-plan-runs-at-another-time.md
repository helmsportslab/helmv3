# P006 — Changelog

## 2026-12-23 — A practice says when its plan runs at another time

```text
Design package: rootcause PRAC-C9
PR/commit:      #3207
Contract IDs:   none new
Actions:        none
Data impact:    none; reads the own times of the plans on the practices shown
Held items:     none
```

### Changed

- A practice whose plan was given its own time keeps its place on the calendar.
  Its Plan row now adds "The plan runs Thu, Nov 19 · 9:00 to 10:30 AM".
