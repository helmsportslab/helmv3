# P016 — Changelog

## 2026-12-12 — Tournaments: the player's empty state is a card

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: CH-16390
Actions: none
Data impact: none
Held items: none
```

### Changed

- `PlayerEvent.tsx`: the player's empty state is the page card with "Open the
  calendar" (#2853).
- `LiveRound.tsx`: the round total has no example placeholder (#2866).

### Why

- A floating line with no next step.

### Verification

- `tournaments-player` vitest; WebKit 402 × 874 and 1440 × 900 screenshots.
