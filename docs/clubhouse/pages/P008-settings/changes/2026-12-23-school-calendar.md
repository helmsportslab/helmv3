# P008 — Changelog

## 2026-12-23 — School calendar in Team, and what the default tees cover

```text
Design package: none
PR/commit:      agent/school-calendar
Contract IDs:   80408 (CH-8321), 80649 (CH-8219)
Actions:        none new (saveTeamTerm, addTeamBreak, removeTeamBreak)
Data impact:    none
Held items:     none
```

### Added

- Settings, Team has a "School calendar": the team's terms, "Add a term", and
  "Days with no classes". It opens the two sheets Home's class line opens, at
  any hour and for a team with no classes saved (CAL-C30). Home's line shows
  only on weekdays from 7 AM to 7 PM once a player has classes, and CoachHelm
  already sent coaches here to change a term.

### Changed

- "Defaults for new rounds". It said "new rounds and events", but no event
  starts on the team's default tees (SET-C29).

### Verification

- `src/clubhouse/__tests__/school-calendar-settings.test.tsx`.
