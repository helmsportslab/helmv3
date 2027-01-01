---
title: P015 Auth changelog, more detail on sign in and setup
---

## 2027-01-01 — More detail on sign in and setup

```text
Design package: packages/more-detail (owner, 2027-01-01)
PR/commit:      claude/more-detail-sign-in
Contract IDs:   CH-15202 to CH-15204 (new), CH-15304 to CH-15307 (new), CH-15604, CH-15934, CH-15941, CH-15950, CH-15960
Controls:       CTL-P015-109 to CTL-P015-119 (new)
Actions:        getFirstUp (new, read only)
Data impact:    none
Held items:     none
```

### Changed

- **Welcome.** The next team event, and a player's last round or a coach's week
  of team rounds, stream in beside the greeting. Each opens its own page, and so
  does each news row, which marks it read in the bell. Another team's news says
  whose it is and has no link. On a phone the page waits 5 seconds (was 3.6), and stops
  waiting when the cards are touched.
- **Sign in.** The team code and the new account are two cards that say who each
  is for. The reset form stands alone.
- **Invitations.** A matched code, the join page and the staff invitation are one
  team pass with the program's seal. Joining stamps it.
- **Waiting, and an access request.** Both show the steps the request really has.
- **Setup's last page.** A new player sees their team's first event. A new coach
  gets their invite link as a code to hold up, the first event and staff. An
  assistant gets the roster and the calendar.
- **Class year.** Each year says how long is left.

### Verification

- `auth-arrival.test.ts`, `auth-arrival-ui.test.tsx`, `auth-join.test.tsx`,
  `auth-demo-pending.test.tsx`, `onboard.test.tsx`, `onboard-coach.test.tsx`,
  `onboard-logic.test.ts`.
