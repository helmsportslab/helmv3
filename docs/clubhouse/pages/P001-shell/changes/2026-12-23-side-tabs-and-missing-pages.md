# P001 — Changelog

## 2026-12-23 — A page's own tabs switch in place

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `useSideTabs` (`shell/use-prefetch-tabs.ts`) fetches the other addresses of a
  page's own tabs once the page has settled, and again as a finger lands on
  one, so a switch doesn't draw the loading outline first. Practice's Plans,
  Drills, Groups and Templates use it (EAR-C1). A page held longer than 30
  seconds shows at once and is brought up to date in place.
- `ClubhouseNotFound` takes its own title and line, so a player who opens a
  practice plan that isn't posted reads "This plan isn’t up right now" instead
  of being told that it may have been deleted.
