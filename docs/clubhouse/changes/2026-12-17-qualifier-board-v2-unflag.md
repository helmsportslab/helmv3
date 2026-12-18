# Shared lib — Changelog

## 2026-12-17 — Qualifier board v2: feature flag removed

```text
Design package: docs/clubhouse/qualifier-leaderboard (owner rule, 17 Dec 2026)
PR/commit:      agent/qualifier-board-v2-unflag
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **`config/feature-flags.yml`, `lib/flags/registry.generated.ts`:**
  `clubhouse_qualifier_board_v2` is removed (`npm run flags:generate`).
- **`routes/qualifiers.tsx`, `app/golf/(dashboard)/dashboard/qualifiers/[id]/loading.tsx`:**
  the board is drawn for a coach by role alone, and the loading skeleton is
  always the board's.

### Verification

- `npm run clubhouse:check`, `docs:check`, the flags tests and the Clubhouse
  tests (see the PR).
