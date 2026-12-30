# P001 — Changelog

## 2026-12-23 — Search opens on the press after a load that failed

```text
Design package: none (review of #3244)
PR/commit:      see the PR that carries it
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- When Search or the shortcuts had failed to load, ahead of time or on the last
  press, the next press loaded them and closed them again, with "Search didn't
  open". That press now opens them. The message shows only when that press's own
  load fails.

### Verified

- `src/clubhouse/shell/__tests__/shell-parts-later.test.tsx`.
