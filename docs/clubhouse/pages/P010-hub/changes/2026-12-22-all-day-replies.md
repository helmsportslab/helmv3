# P010 — Changelog

## 2026-12-22 — An all-day event takes replies until its day ends

```text
Design package: none (root cause HUB-C18)
PR/commit:      agent/team-hub-reply-close
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     goes in with the Calendar, Home and reply action halves
```

### Changed

- Replies to an all-day event close at midnight in the team's time zone after
  its last day. They closed at 7 PM Eastern, 4 PM Pacific, on the day itself.
- The coach's RSVPs section and Home's replies count keep the event until then.

### Verification

- `src/lib/calendar/__tests__/reply-lock.test.ts`, `hub.test.tsx`,
  `player-asks.test.ts`.
