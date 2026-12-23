# P011 — Changelog

## 2026-12-23 — A penalty added before its shot counts that shot

```text
Design package: none (root cause rounds-01)
PR/commit:      agent/penalty-fix-live
Contract IDs:   none
Actions:        none
Data impact:    none; no database change
Held items:     rounds saved one low before this are not repaired here
```

### Changed

- Penalty sheet: a water or unplayable penalty added before its shot asks where
  the player dropped and writes the shot with its penalty. It wrote the penalty
  alone, so the hole scored one low.
- One Undo takes back the shot and its penalty together, and never a shot the
  player entered.

### Verification

- `use-penalty-handler`, `round-tracking.test`, `shot-chain-relink.test`,
  `shot-ledger-continuity.test`.
