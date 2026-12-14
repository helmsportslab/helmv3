# P013 — Changelog

## 2026-12-12 — CoachHelm: a visible desk head; a cut-off answer says so

```text
Design package: none (GitHub issues, batch 2)
PR/commit: agent/clubhouse-issues-2
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `CoachHelmHead.tsx`: the desk draws the page head (`PageHeader`): the title
  "CoachHelm" and the scope line, where the h1 was 1 × 1 px (#2860).
  `TeamBoardSkeleton.tsx` draws the same head so nothing moves.
- `coachhelm-chat-thread.ts`: "This answer was cut off, so it isn’t shown. Ask
  again." (#2878).

### Why

- The desk page opened on the hole card with no visible title.

### Verification

- `team-board-states` vitest: a visible h1 "CoachHelm" with the team scope.
