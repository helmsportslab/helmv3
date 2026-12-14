# P008 — Changelog

## 2026-12-12 — Settings: the season is computed, not typed

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: CH-8011
Actions: none
Data impact: none
Held items: none
```

### Changed

- `Team.tsx`, `phone/TeamPhone.tsx`: the season shows read-only, worked out from
  1 August, "Turns over on 1 August"; the phone sheet no longer edits it (#2865).

### Why

- A typed "2025-26" stayed wrong every year after.

### Verification

- `settings` vitest suite. Writes still save the stored column unchanged.
