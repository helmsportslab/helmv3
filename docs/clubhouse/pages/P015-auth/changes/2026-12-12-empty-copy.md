# P015 — Changelog

## 2026-12-12 — Welcome: an empty feed says "Nothing new"

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2912)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `Welcome.tsx`: CH-15301 reads "Nothing new", with "Messages, posted rounds and
  RSVPs since your last visit show up here." under it.

### Why

- #2912: "no events" was worded eleven ways across Home, Calendar, Team Hub,
  Tournaments and Practice hours, and "You’re all caught up" broke Messages' own
  rule. One phrase per situation now comes from `EMPTY_COPY` in
`ui/Notices.tsx`.

### Verification

- Targeted vitest suites (the copy pins updated on purpose), `tsc`,
  `npm run clubhouse:check`. Seen in Playwright WebKit at 402 on the fixture
  preview. Not seen in Safari or on an iPhone.
