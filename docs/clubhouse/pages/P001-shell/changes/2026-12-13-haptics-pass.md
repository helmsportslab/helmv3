# P001 — Changelog

## 2026-12-13 — Shell: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- The bell, the menu button and the More sheet rows open silently; sign-out,
  Report a problem and Send a suggestion drop the press before their outcome; a
  failed mark-read is silent (it is implied by opening); the discard-round
  confirm plays its warning on the danger key; offline refusals play the
  warning; quick chat opens silently.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

- CoachHelm consent sheet (from #2988): an Allow that did not save plays the
  error haptic, not a warning; an Allow that saved plays success.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
