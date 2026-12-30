---
title: P012 what turning class status sharing off says
---

## 2026-12-30 — What turning sharing off says

```text
Design package: none (small fix job)
PR/commit:      claude/project-thread-nzn68b
Contract IDs:   none
Actions:        none new
Data impact:    none; who sees what is unchanged
Held items:     none
```

### Changed

- Turning sharing off said coaches no longer see when you are in class. They can
  still read the classes and their times. It now says they no longer see your
  class status, and that they can still see your classes and when they meet.

### Verification

- `src/clubhouse/__tests__/class-awareness-player.test.tsx`.
