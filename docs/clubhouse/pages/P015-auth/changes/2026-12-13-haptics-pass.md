# P015 — Changelog

## 2026-12-13 — Onboarding: haptics pass

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- The typing-pause team code check is silent (only Continue plays its outcome);
  forms refuse silently; the press before account creation and the request is
  gone; the finish keys and a copied invite are silent. Sign-in screens under
  screens/auth are untouched.

### Why

- Owner decision: one haptic per moment; navigation and plain taps are silent;
  outcomes only for a write the person made; a destructive warning on its
  confirm, never as the question opens.

### Verification

- Unit and guard tests (motion-haptics, haptic-grammar and the Clubhouse suite).
  Not felt on an iPhone.
