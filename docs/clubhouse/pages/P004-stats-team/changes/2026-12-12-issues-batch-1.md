# P004 — Changelog

## 2026-12-12 — Stats: one team strokes gained; a 44 pt window switch

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `stats-filter.ts`: `isDefaultLastTen`; the untouched Last 10 takes each
  player's last ten
  rounds with `teamLastTenRounds`, as CoachHelm Team does (#2863).
- `stats-redesign.css`: on phone the window switch is drawn 38 pt in a 44 pt
  well (#2864).

### Why

- The same figure read −5.7 on Stats and −5.6 on CoachHelm Team; a 33 pt tap.

### Verification

- `one-team-figure` vitest (fails on the old code), `hit-areas`; WebKit 402 × 874
  measured 38 pt drawn, 44 pt hit. Not seen on an iPhone.
