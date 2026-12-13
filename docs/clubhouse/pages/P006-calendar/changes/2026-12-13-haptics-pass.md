# P006 — Changelog

## 2026-12-13 — Calendar: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- The editor refuses a save silently; the discard, link and delete questions
  open silently and the confirmed writes (cancel, delete, remove a link, new
  link, remove busy time) play the warning as they land; copying a link is
  silent; Today ticks only when it moves the calendar; opening a panel item is
  silent; a held round cancel lands silently after its confirm warning.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
