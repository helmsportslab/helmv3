# P003 — Changelog

## 2026-12-13 — Roster: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Opening a player is silent; Copy invite link is silent; removing a player
  plays the warning as the confirmed write lands.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
