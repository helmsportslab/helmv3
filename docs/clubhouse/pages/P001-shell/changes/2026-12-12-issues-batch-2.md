# P001 — Changelog

## 2026-12-12 — Shell: the route error title says the page didn't load

```text
Design package: none (GitHub issues, batch 2)
PR/commit: agent/clubhouse-issues-2
Contract IDs: CH-1206
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ClubhouseRouteError.tsx`, `ui/Notices.tsx`: the title is "This page didn’t
  load"; the body is still `FAILURE_COPY.page` (#2878).

### Why

- "Something went wrong on this page" names nothing.

### Verification

- `shell` and `states` vitest suites.
