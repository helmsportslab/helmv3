# P009 — Changelog

## 2026-12-13 — Qualifiers: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Close qualifier, Start selecting, Confirm squad and remove-a-pick keys no
  longer warn as their question opens; closing and removing a pick play the
  warning as the confirmed write lands; opening scorecards is silent.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
