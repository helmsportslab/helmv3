# P010 — Changelog

## 2026-12-30 — New announcement asks who it is for when its trip is gone

```text
Design package: none
PR/commit:      claude/project-thread-mnkzps
Contract IDs:   10102
Actions:        ACT-P010-POST-ANNOUNCEMENT, ACT-P010-TRAVELERS-AUDIENCE
Data impact:    none; an empty player list is refused before anything is written
Held items:     none
```

### Changed

- A draft kept for a trip's travelers has nobody chosen once that trip is gone
  or another trip is next. Post then stops on CH-10102, "Choose who it's for."
- The server refuses an empty list of players. No list still means the whole
  team.

### Verification

- hub.test › CH-10102; announcement-recipients-insert-failure.test.ts.
- Signed in on a local database: the trip deleted between two openings.
