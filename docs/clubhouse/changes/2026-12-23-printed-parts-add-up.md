# Clubhouse cross-page changes

## 2026-12-23: parts printed under a total add up to it (RND-C49)

```text
Design package: none
PR/commit:      #3232
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `lib/format.ts`: `partsThatAddUp` rounds the parts shown under a total so
  that they add up to the total as printed. Stored figures are untouched.

### Why

- A round review could show four 0.4s under a total of 1.8. The page's own
  change note is under `pages/P011-rounds/changes/`.

### Verification

- The Clubhouse and golf test suites.
