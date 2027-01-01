---
title: P015 Auth changelog, more detail on sign in and setup
---

## 2027-01-01 — More detail on sign in and setup

```text
Design package: packages/more-detail (owner, 2027-01-01)
PR/commit:      claude/more-detail-sign-in
Contract IDs:   CH-15202 to CH-15204 (new), CH-15304 to CH-15307 (new), CH-15604, CH-15934, CH-15941, CH-15950, CH-15960
Controls:       CTL-P015-109 to CTL-P015-120 (new)
Actions:        getFirstUp (new, read only)
Data impact:    none
Held items:     none
```

### Changed

- **Welcome.** The next team event, and a player's last round or a coach's week
  of team rounds, stream in beside the greeting. Each opens its own page, and so
  does each news row, which marks it read in the bell. Another team's news says
  whose it is and has no link. The cards arrive with the name (they came 1.3
  seconds after it). On a phone the page goes on 6 seconds after the cards have
  landed, stops when they are touched, and never goes on by itself while an
  event
  is waiting for a reply. On a short phone the news is one row that opens.
- **Sign in.** The team code and the new account are two cards that say who each
  is for. The reset form stands alone.
- **Invitations.** A matched code, the join page and the staff invitation are
  one
  team pass with the program's seal. Joining presses a brass seal on it, and the
  page holds for 2.4 seconds (was 1.4) so it is seen.
- **Waiting, and an access request.** Both show the steps the request really
  has.
- **Setup's last page.** A new player sees their team's first event. A new coach
  gets their invite link as a code to hold up, the first event and staff. An
  assistant gets the next event, the roster and the calendar.
- **Brass.** From the shared parts (`ui/Brass.tsx`, `styles/brass.css`): icon
  seats, the rim of the card that leads, the figures, the current step, today's
  column, the chosen tile and the countdown.
- **Focus and hover.** A card keeps its own inks under the pointer, and a card
  on
  the course shows a ring of two colors.
- **Class year.** Each year says how long is left.

### Verification

- `auth-arrival.test.ts`, `auth-arrival-ui.test.tsx`, `auth-join.test.tsx`,
  `auth-demo-pending.test.tsx`, `onboard.test.tsx`, `onboard-coach.test.tsx`,
  `onboard-logic.test.ts`.
