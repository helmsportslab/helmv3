---
title: P008 cards hold their place, rows come and go smoothly
---

## 2026-12-31 — Cards hold their place, rows come and go smoothly

```text
Design package: full check of the redesign (screen refresh)
PR/commit:      claude/full-check-settings
Contract IDs:   CH-8204, CH-8216, CH-8320, CH-8506, CH-8509,
                CH-8601 (words)
Actions:        none
Data impact:    none
Held items:     none
```

### Loading

- Live rounds, During class and Course location drew nothing until their own
  read landed, then pushed the cards below down (231 px on Golf profile, 156 px
  on a player's Notifications). They now hold their place under their title
  (`waiting.tsx`), and the loading page shows them too.
- School calendar waits with one term's row, so a team with a term sees nothing
  move. Blocked people waits with one line, not two rows.

### Wiring

- Pull to refresh and Try again now reach the email and push switches, the
  weekly email, the CoachHelm updates, the team code and the reminders. They
  kept what the page opened with. A read that lands during a save is passed
  over, since it may be from before that save.
- A course location that is typed but not saved asks before it is lost: on a
  link, on closing the tab, and on Back on iPhone.
- During class says when it did not load, with Try again; it left the page
  without a word. Asking again later no longer flashes its waiting card.
- The weekly team email that did not load offers Try again in place of
  "Reload to change it".

### Motion

- The last blocked person, staff request or join request fades out like the
  others. The rows under a new school term slide down.
- The two reminder times, a school term, a staff invite, an unblocked person
  and the "Check your inbox" note rise in and fade out, where they snapped.
- Making another staff invite keeps the code on screen until the new one takes
  its place. A refusal still clears it.
- Under Reduce Motion a desktop section fades in over 180 ms, as on iPhone.

### Look and words

- iPhone fields under a label (password, email, team code) are 44 px tall again;
  the row had squeezed them to 34.
- Division on iPhone no longer shows the browser's black arrow, and field
  labels grow in step with their fields at large text.
- Live rounds that did not load uses the shared notice on iPhone (CTL-P008-127
  is gone).
- The course location says "about half a mile".
