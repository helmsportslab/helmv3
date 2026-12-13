# P007 — Changelog

## 2026-12-13 — Messages: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Delete message, leave, delete conversation and remove member play the warning
  as they land (no warning on the key as well); local mark read/unread, starting
  a direct thread and mute are silent; the warning after a created group with a
  missed coach is gone (the toast says it).

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
