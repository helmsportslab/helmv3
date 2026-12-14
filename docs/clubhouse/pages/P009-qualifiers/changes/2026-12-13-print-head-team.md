# P009 — Changelog

## 2026-12-13 — Qualifiers: the printed sheet keeps its team

```text
Design package: none (follows the top bar package, docs/clubhouse/top-bar)
PR/commit: agent/clubhouse-topbar-d
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- The printed qualifier's head reads the team from the top bar's `data-team`.
  It read the phone bar's team mark, which the top bar package removed, so a
  printed sheet would have lost its team.

### Why

The qualifier's data does not carry the team; the bar is the one place on the
page that names it.
