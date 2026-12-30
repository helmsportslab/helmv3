# P006 Calendar — Changelog

## 2026-12-23 — Notices say each real change, once

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        none new
Data impact:    none (new notice rows only, no schema change)
Held items:     none
```

### Changed

- An event moved from 4 PM to 3 PM and back to 4 PM tells players each time.
  The third notice used to be dropped, because its words matched the first. A
  double tap on Save still sends one.
- A coach gets one line per event for replies, not one per player: "Practice:
  1 going, 1 not going", with who isn't going and how many haven't answered.
  The line comes back as unread only for a no or a changed answer.
- Every coach on the team's staff gets that line, not only the coach who made
  the event. Sending the same answer twice sends nothing.

### Verification

- `src/test/lib/calendar/rsvp.test.ts`;
  `src/lib/calendar/__tests__/rsvp-notices.test.ts`.
