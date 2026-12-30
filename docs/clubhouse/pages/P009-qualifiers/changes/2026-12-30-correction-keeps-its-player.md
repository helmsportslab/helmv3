# P009 — Changelog

## 2026-12-30 — A score correction stays on its player

```text
Design package: none (a fix)
PR/commit:      branch claude/project-thread-a79aw9
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **Adjust a player keeps what was entered.** After a save the page re-reads
  behind the sheet. If the next correction was already open, the form cleared
  and could switch to another player. It is now set up only when the sheet opens
  or the coach picks a player or a round.
- **A player who leaves the qualifier** while their correction is open stays
  named, nobody else is chosen, and Save waits. The Player field says why.
- **Opening it again starts clean**, at round 1.
