# P015 — Changelog

## 2026-12-23 — The sign-in scene plays once

```text
Design package: none (root cause CH-C18)
PR/commit:      agent/coachhelm-numbers
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The clouds, birds, trees, reeds, water and stars move once and then rest. They
  ran for as long as the page was open.

### Verification

- `ambient-loops.test.ts`, `auth.test.tsx`. Not yet seen on an iPhone.
