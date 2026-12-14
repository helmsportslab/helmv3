# P013 — Changelog

## 2026-12-12 — CoachHelm Team: Re-check sits in the failed notice

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `TeamBoard.tsx`: when the reads fail, Re-check reads is inside the failure
  notice's card; the lone card stays only where it is the one Re-check (#2859).

### Why

- A lone card under the failure notice.

### Verification

- `team-board-states` vitest suite.
