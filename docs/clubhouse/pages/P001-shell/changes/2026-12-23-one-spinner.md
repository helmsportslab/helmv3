# P001 — Changelog

## 2026-12-23 — One spinner

```text
Design package: none (root cause CH-C18)
PR/commit:      agent/coachhelm-numbers
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Pull to refresh, the CoachHelm key's working pill and search's slow group draw
  the shared spinner. Each had a ring of its own. The CoachHelm wheel stays.

### Verification

- `one-spinner.test.ts`, `pull-hold.test.tsx`, `motion-approved.test.tsx`. Not
  yet seen on an iPhone.
