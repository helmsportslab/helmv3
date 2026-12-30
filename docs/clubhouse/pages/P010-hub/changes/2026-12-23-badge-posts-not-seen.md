# P010 — Changelog

## 2026-12-23 — The Announcements badge counts what the player hasn't seen

```text
Design package: none (audit HUB-C12)
PR/commit:      agent/people-batch
Contract IDs:   none new
Actions:        none new; markAnnouncementsSeen (existing) is now called here
Data impact:    writes golf_player_notification_state.last_announcements_seen_at (existing column)
Held items:     none
```

### Changed

- The badge counts posts from the last 30 days that the player hasn't had on
  screen. It counted posts under a day old, read or not.
- Opening Announcements clears it, up to the newest post shown. A post that
  asks for a Got it still counts until it has one.
- Test posts no longer count. If the last time they looked can't be read, the
  badge keeps what it showed.
- It is one time for the whole tab, for the player's own badge. Coaches aren't
  shown it.
- A player's first visit to Announcements or Travel, or first saved CoachHelm
  update setting, no longer marks the other's posts or trips as seen.

### Verification

- `player-badge-posts-seen.test.ts`, `player-badge-read-failure.test.ts`,
  `wiring-p010-hub.test.tsx`.
