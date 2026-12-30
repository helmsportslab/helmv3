# P011 — Changelog

## 2026-12-23 — Live's empty page says which rounds it shows

```text
Design package: none (root cause RND-C19)
PR/commit:      see the PR that carries it
Contract IDs:   CH-16619 (its second sentence)
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- With nobody out, Live said rounds show up as soon as a player starts one. A
  practice round nobody shared never does. It now says "Qualifier and
  tournament rounds show up here as soon as a player starts one."

### Verified

- `src/clubhouse/__tests__/live-rounds-copy.test.ts` and
  `src/clubhouse/screens/live/__tests__/LiveView.test.tsx`.
