# Shared lib — Changelog

## 2026-12-17 — Qualifier board v2: first-paint entrance and added radii removed

```text
Design package: docs/clubhouse/qualifier-leaderboard (owner, 17 Dec 2026)
PR/commit:      agent/qualifier-board-v2-polish
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **`lib/motion.ts`:** `CH_QUALIFIER_BOARD` drops the first-paint constants
  (ring, widget, race, insight, card and dot-step timings). The new-round
  constants stay.
- **`styles/tokens.css`:** `--ch-radius-tile`, `--ch-radius-cup` and
  `--ch-radius-sheet` are removed. The board reads `--ch-radius-lg`,
  `--ch-radius-md` and `--ch-radius-xl`, and `styles/qualifier-board-v2.css`
  follows.

### Verification

- `npm run clubhouse:check`, `docs:check`, css-quality and the Clubhouse
  tests (see the PR).
