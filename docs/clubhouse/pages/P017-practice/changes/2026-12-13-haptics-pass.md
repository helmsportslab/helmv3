# P017 — Changelog

## 2026-12-13 — Practice: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Done on a block is silent; deleting a draft plays the warning when the delete
  lands, not as the question opens; archive, delete drill or group, discard
  edits and take down play the warning on their confirm; Mark done and Schedule
  opt in the press; a background score send is silent.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
