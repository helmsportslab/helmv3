# P011 — Changelog

## 2026-12-23 — Rounds: Undo after a penalty keeps the shot the player entered

```text
Design package: none (root cause HOME-AFTER-3, from the second review of #3164)
PR/commit:      agent/home-saved-rows (built on #3193)
Contract IDs:   none
Actions:        none
Data impact:    none; no database change
Held items:     none
```

### Changed

- A penalty added with its shot is one entry, so one Undo takes both. When the
  player deletes that shot by hand first, Undo now takes the penalty alone. If
  the shot before it carried no miss side, Undo used to take that shot as well.
- A penalty put on a shot the player had entered is undone alone, also when that
  shot gained no ground and carried no miss side.
- Both hold until the round is loaded again from the server, which doesn't store
  who wrote a stroke. After that a 0-yard shot with no miss side, then a penalty,
  can still go together.
- The copy kept on the device is not offered for recovery over that mark alone.

### Verification

- `round-tracking.test`, `shot-chain-relink.test`, `use-penalty-handler.test`,
  `emergency-save.test`. No screen changes.
