# P017 — Changelog

## 2026-12-22 — Players hear about a practice only when it changed

```text
Design package: none (root cause PRAC-C1)
PR/commit:      claude/project-thread-vqsp6i
Contract IDs:   none
Actions:        practice republish, practice time
Data impact:    none
Held items:     none
```

### Changed

- A republish tells players what changed in the plan they had. A plan saved
  again with nothing changed tells nobody.
- A new practice time is told once, when it is set, and a later republish
  does not tell it again.

### Verification

- `diff.test.ts`, `practice-publish.test.ts`, `practice-time-notice.test.ts`,
  `practice-plan-time.test.ts`.
