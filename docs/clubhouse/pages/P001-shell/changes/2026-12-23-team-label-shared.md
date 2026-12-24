# P001 — Changelog

## 2026-12-23 — The team menu's words come from one place

```text
Design package: none
PR/commit:      agent/coachhelm-database (#3258)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The team menu's label (men's or women's in front when two teams share a
  name) moved to `teamLabelAmong` in `src/lib/golf/team-theme.ts`, so
  CoachHelm's chat groups use the same words. The menu reads as before.
