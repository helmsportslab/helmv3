# P001 — Changelog

## 2026-12-23 — The search and the bell say what is missing and whose it is

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      agent/settings-bell-search
Contract IDs:   none
Actions:        getUnifiedNotifications (one new, optional parameter)
Data impact:    reads only, no schema change
Held items:     inactive players show in the search once a database rule lets a coach read their names
```

### Changed

- The search reads its players and events again when it opens and its copy is
  over a minute old, so a player added a moment ago is found. A list that did
  not load says so and offers Try again; it used to say "no matches" (SET-C67).
- An inactive player is found and labelled Inactive (SET-C68).
- "3 older calendar updates" lists those updates in its place in the bell. It
  used to open today's calendar, which shows none of them (SET-C66).
- A player's answer reads as a sentence: "Sam might come to Saturday practice",
  not "has marked as tentative for" (SET-C66).
- A calendar, task, qualifier, tournament or round notice from another of the
  coach's teams names that team, and opens on it. The coach then reads "Now in
  Women's golf" with Go back, which returns to the team and page they came from.
  The old "Switched to" notice was cleared before it could be seen (SET-C64).

### Verification

- Unit tests: `shell/command/__tests__/command-layer.test.tsx`,
  `shell/__tests__/bell-older-calendar.test.tsx`,
  `shell/__tests__/bell-teams.test.tsx`, `data/__tests__/shell-palette-reads.test.ts`,
  `unified-notifications-teams.test.ts` and `rsvp-answer-notice.test.ts`. No
  browser or phone check was run.
