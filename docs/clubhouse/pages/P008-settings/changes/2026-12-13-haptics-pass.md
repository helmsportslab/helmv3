# P008 — Changelog

## 2026-12-13 — Settings: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Confirm questions open silently (useWarnOnOpen is gone); Leave team, Make a
  new code, Decline and Delete account play the warning as the write lands; Turn
  off CoachHelm and Reset updates play it on the confirm; copying a code or link
  is silent; forms refuse silently; offline refusals play the warning.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

- Privacy (CoachHelm and Anthropic, from #2988): a Withdraw that did not save
  plays the error haptic, not a warning; a Withdraw that saved plays success.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
