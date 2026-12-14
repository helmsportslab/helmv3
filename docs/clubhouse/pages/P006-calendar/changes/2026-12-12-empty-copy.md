# P006 — Changelog

## 2026-12-12 — Calendar: empty schedule titles from EMPTY_COPY

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2912)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `Calendar.tsx`: the week or month head reads "No events this week" / "this
  month"; the desk list's empty "No events in this range" (CH-6301).
- `CalendarPhone.tsx`: an empty day reads "No events on this day" (CH-6308). The
  phone list's range empty is left as it is: open PR #2964 rewrites that line.
- `CalendarFirstRun.tsx`: "No events yet" (CH-6309).
- `hours/PracticeHours.tsx`: "No events this week" (CH-6382).
- `inspector.tsx`: the player's quiet line says what it checked, "No overlaps,
  and nothing waiting for your reply.", not "You’re all caught up."

### Why

- #2912: "no events" was worded eleven ways across Home, Calendar, Team Hub,
  Tournaments and Practice hours, and "You’re all caught up" broke Messages' own
  rule. One phrase per situation now comes from `EMPTY_COPY` in
`ui/Notices.tsx`.

### Verification

- Targeted vitest suites (the copy pins updated on purpose), `tsc`,
  `npm run clubhouse:check`. Seen in Playwright WebKit at 402 on the fixture
  preview. Not seen in Safari or on an iPhone.
