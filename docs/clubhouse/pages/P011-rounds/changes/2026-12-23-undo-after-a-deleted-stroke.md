# P011 — Changelog

## 2026-12-23 — Rounds: Undo never takes a shot the player entered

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
  This holds until the round is loaded again from the server, which doesn't
  store who wrote a stroke.

### Verification

- `round-tracking.test`, `shot-chain-relink.test`. No screen changes.
