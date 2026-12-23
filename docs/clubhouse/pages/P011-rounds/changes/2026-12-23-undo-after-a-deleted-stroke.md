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
- A penalty put on a shot the player had entered is undone alone, whatever that
  shot looks like and whatever is edited afterwards.
- A water or unplayable penalty added with its shot still goes with it after the
  penalty is changed to another kind. An out-of-bounds or lost-ball one needs a
  second Undo if its shot was edited to something else and back.
- All of this holds until the round is loaded again from the server, which
  doesn't store who wrote a stroke. After that, an entered "Other" shot with no
  miss side can still go together with the penalty after it.
- The copy kept on the device is not offered for recovery over that mark alone.

### Verification

- `round-tracking.test`, `shot-chain-relink.test`, `use-penalty-handler.test`,
  `shot-mutation-recovery.test`, `emergency-save.test`. No screen changes.
