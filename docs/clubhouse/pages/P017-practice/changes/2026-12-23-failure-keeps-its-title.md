# P017 — Changelog

## 2026-12-23 — A page that did not load keeps its title

```text
Design package: none (root cause CH-C42)
PR/commit:      agent/coachhelm-polish
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Practice and Drills keep their own title over the "didn't load" notice.

### Verification

- `src/clubhouse/routes/__tests__/practice-unavailable.test.tsx`.
