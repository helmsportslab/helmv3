# P004 — Changelog

## 2026-12-13 — A pushed stats detail closes from the section menu

As it did from the strip.

```text
Design package: docs/clubhouse/section-menu
PR/commit: agent/clubhouse-redesign-train
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `screens/stats/use-stats-detail.ts`: comment only. The retap that closes a
  pushed detail (`history.go(-level)`) is the section menu's now
  (`shell/SectionMenu.tsx`), since the section strip was retired; the
  detail's history contract is unchanged.

### Verification

- `use-stats-detail.test.tsx` passes; `section-menu-nav.test.tsx` pins the
  menu's retap.
