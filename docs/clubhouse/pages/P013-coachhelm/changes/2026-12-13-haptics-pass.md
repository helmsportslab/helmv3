# P013 — Changelog

## 2026-12-13 — CoachHelm: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Dismiss plays the warning as it lands, not before the write; sources, read
  chips, the work line, deep-dive picks and the island are silent taps; a failed
  turn notice is silent; Save, Request more, Use this format and Build it opt in
  the press (their writes have no outcome haptic yet); offline refusals play the
  warning.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
