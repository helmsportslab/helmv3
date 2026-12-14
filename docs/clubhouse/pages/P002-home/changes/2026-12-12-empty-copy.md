# P002 — Changelog

## 2026-12-12 — Home: empty schedule titles from EMPTY_COPY

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2912)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `HomePhone.tsx`, `PlayerHomePhone.tsx`: nothing ahead reads "No events coming
  up" (CH-2309); an empty Today "No events today" (CH-2301).
- `HomeDeskCrh.tsx`, `Week.tsx`: both CH-2301 empties read "No events today",
  one wording for the one code.
- `NextBeyond.tsx`: Up next with nothing left this week reads "No events left
  this week" (CH-2316).

### Why

- #2912: "no events" was worded eleven ways across Home, Calendar, Team Hub,
  Tournaments and Practice hours, and "You’re all caught up" broke Messages' own
  rule. One phrase per situation now comes from `EMPTY_COPY` in
`ui/Notices.tsx`.

### Verification

- Targeted vitest suites (the copy pins updated on purpose), `tsc`,
  `npm run clubhouse:check`. Seen in Playwright WebKit at 402 on the fixture
  preview. Not seen in Safari or on an iPhone.
