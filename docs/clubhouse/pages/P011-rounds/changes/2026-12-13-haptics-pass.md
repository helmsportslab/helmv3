# P011 — Changelog

## 2026-12-13 — Rounds: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Discard questions open silently and the confirmed discards play the warning
  (on the danger key, or as the library and recover writes land); failure lines
  and the reload banner no longer play an error from an effect; tap-in plays
  only its success; the Continue and Start links are silent.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
