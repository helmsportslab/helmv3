# P001 — Changelog

## 2026-12-23 — What's new dates an insight by when it was ready

```text
Design package: none (root causes C17, C18, C38)
PR/commit:      agent/home-data-words
Contract IDs:   none
Actions:        none
Data impact:    an insight keeps the time it became ready (`matured_at`, in its own metadata) from now on; older ones keep their first date
Held items:     none
```

### Changed

- An insight that gathered evidence for weeks was listed under the day it was
  first noticed, below things already read. It is listed under the day it
  became ready to show.
- An insight's row opens that insight.
- When the players' names don't load, the page says so with Try again. It no
  longer lists rows without saying whose they are.

### Verification

- `src/app/golf/actions/__tests__/whats-new-feed.test.ts`,
  `src/clubhouse/__tests__/whats-new.test.tsx`,
  `src/test/coachhelm/core/insights/upsert.test.ts`.
