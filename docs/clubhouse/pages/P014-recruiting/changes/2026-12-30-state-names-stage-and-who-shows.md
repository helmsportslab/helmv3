---
title: P014 state names, the last stage meant, and who shows
---

## 2026-12-30 — A state by name, the last stage meant, the same person on show

```text
Design package: none (small fix job)
PR/commit:      claude/project-thread-nzn68b
Contract IDs:   CH-14103, CH-14003, CH-14904, CH-14909 (changed)
Actions:        none new
Data impact:    none; prospects already saved are not touched
Held items:     none
```

### Changed

- "Nevada" typed as the state saved NE, which is Nebraska. A full name now
  saves its own code, and half a name is refused with the same words as before.
- Moving the stage control past a stop with the arrow keys or a slide kept the
  first stop. The last one is saved, and a failed save goes back to the last
  stage that did save.
- On desktop the first prospect stays on show through a sort, a search or a
  refresh, until another is picked or they are deleted.

### Verification

- `src/clubhouse/__tests__/recruiting.test.tsx`,
  `src/lib/golf/__tests__/recruit-state-names.test.ts`.
