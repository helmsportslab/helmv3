# P010 — Changelog

## 2026-12-23 — A failed "seen" mark is tried again

```text
Design package: none (review of #3244)
PR/commit:      see the PR that carries it
Contract IDs:   none new
Actions:        none new; markAnnouncementsSeen and markTravelSeen (existing)
Data impact:    none new
Held items:     none
```

### Changed

- When the app couldn't save that a player had seen Announcements or Travel, it
  never asked again on that visit, so the badge stayed on for things they had
  read. It now tries once more by itself after 5 seconds, and again each time
  the tab is opened, until it is saved.

### Verified

- `src/clubhouse/__tests__/wiring-p010-hub.test.tsx`.
