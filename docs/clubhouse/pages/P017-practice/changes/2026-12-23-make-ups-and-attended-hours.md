# P017 — Changelog

## 2026-12-23 — Make-ups go to the player you pick

```text
Design package: rootcause PRAC-C22, C44, C53
PR/commit: agent/practice-polish-2
Contract IDs: none added
Actions: createMakeup, unchanged; markNoShow writes no check-in time
Data impact: A player marked absent no longer gets a check-in time. Older rows are left as they are.
Held items: none
```

### Changed

- A make-up starts with nobody picked, and Send is off until a player is.
  Before, the first name on the plan was picked already.
- Players marked absent from the practice come first in the list, and one who
  already has a make-up from this plan can't be sent a second from the sheet.
- Planned hours links to Calendar's Practice hours as "Hours each player
  attended".
- Not here: sending to several players at once, and the database's own check
  against a second make-up. Both need a database change.
