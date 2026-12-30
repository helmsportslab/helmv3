---
title: P008 a plus handicap can be typed on iPhone
---

## 2026-12-30 — A plus handicap can be typed on iPhone

```text
Design package: none (small fix job)
PR/commit:      claude/project-thread-nzn68b
Contract IDs:   none
Actions:        none new
Data impact:    none
Held items:     none
```

### Changed

- Handicap index opens the full keyboard in place of the decimal pad, which has
  no plus sign on iPhone, so "+1.2" can be typed. The desktop card, which an
  iPad draws, has the same change. Sign-up uses a slider and is not affected.

### Verification

- `src/clubhouse/__tests__/settings.test.tsx`.
