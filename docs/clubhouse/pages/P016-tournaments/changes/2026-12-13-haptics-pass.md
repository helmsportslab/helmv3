# P016 — Changelog

## 2026-12-13 — Tournaments: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Compare opens its editor and figures silently and Show comparison is silent;
  the event and live round forms refuse silently; Start over plays the warning
  on its confirm, not as the question opens.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
