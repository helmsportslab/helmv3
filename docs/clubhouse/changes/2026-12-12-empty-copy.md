# Clubhouse — Cross-page changelog

## 2026-12-12 — ui/Notices: EMPTY_COPY

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2912)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ui/Notices.tsx` exports `EMPTY_COPY` beside `FAILURE_COPY`: `noEvents(range)`
  ("No events today", "No events this week", "No events coming up"…) and
  `feedEmpty` ("Nothing new").
- Guard: `__tests__/empty-honest.test.ts` ratchets literal "Nothing scheduled",
  "Nothing on the calendar", "No events scheduled" and "You’re all caught up"
  titles (three left: two lines #2964 rewrites, and Ask's studio).

### Why

- #2912: "no events" was worded eleven ways across Home, Calendar, Team Hub,
  Tournaments and Practice hours, and "You’re all caught up" broke Messages' own
  rule. One phrase per situation now comes from `EMPTY_COPY` in
`ui/Notices.tsx`.

### Verification

- Targeted vitest suites (the copy pins updated on purpose), `tsc`,
  `npm run clubhouse:check`. Seen in Playwright WebKit at 402 on the fixture
  preview. Not seen in Safari or on an iPhone.
