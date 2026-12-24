# P010 — Changelog

## 2026-12-22 — A trip has its own travelers, and players read only what's theirs

```text
Design package: none (root causes HUB-C01, C02, C03, C05, C06, C09)
PR/commit:      claude/project-thread-00im0j
Contract IDs:   CH-10014, CH-10111 new; CH-10313 reworded
Actions:        ACT-P010-EDIT-TRAVELERS new
Data impact:    migrations 20261223080000, 20261223080100, 20261223080200
Held items:     none is applied; the app works before and after each
```

### Changed

- A trip keeps the whole team or a list of players. Plan a trip asks for
  either, with or without a calendar event, and starts on the next tournament
  that has no trip. Edit on Travelers opens that list. A trip from before
  goes by its event's invitees, and one with no event is the whole team's.
- A player left off a trip sees its name, place and dates, and "Team away.
  You're not on this trip." Its rooms, flight, hotel, times and notes no longer
  reach them, on the page or from the database.
- An edited post says "Edited" and when. A coach who edits a post players
  acknowledge chooses "Just fix it" or "Ask again"; asking again clears that
  post's acknowledgements and tells everyone it went to.
- Deleting a file names the posts that carry it, and each says an attachment
  was removed.
- An upload whose version didn't save is taken back and says so.

### Verification

- `hub.test.tsx`, `wiring-p010-hub.test.tsx`, `screens/hub/__tests__`.
- `supabase/tests/rls/golf_announcement_marks.sql`, `golf_trip_travelers.sql`,
  `golf_players_read_their_own.sql`.
