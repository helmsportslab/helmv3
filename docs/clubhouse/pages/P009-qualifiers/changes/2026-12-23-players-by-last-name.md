# P009 — Changelog

## 2026-12-23 — The form lists players by last name, like every other list

```text
Design package: none
PR/commit:      #3266
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The players on the New and Edit qualifier forms sort by the last name on file.
  They sorted by the last word of the full name, so a last name of two words was
  filed under its second.

### Verification

- `src/clubhouse/lib/name-order.ts` and its tests; every roster list uses the same
  order.
