---
title: P008 shows what its settings do
---

## 2027-01-01 — Settings shows what its settings do

```text
Design package: the "more detail" round (owner, 1 January 2027)
PR/commit:      claude/more-detail-settings
Contract IDs:   CTL-P008-150 to CTL-P008-160
Actions:        none
Data impact:    reads only, DATA-SETTINGS-FACTS in WIRING.md
Held items:     none
```

### Changed

- Every section opens with a green card that answers what the section is doing
  now, from data the app already stores. See DESIGN.md, "What each section leads
  with", and WIRING.md, DATA-SETTINGS-FACTS.
- Desktop: the side rail is a bar across the top with a live line for each
  section, and the cards use the full page in two columns.
- iPhone: the list opens with a green card (who you are, and three figures), and
  each row says what its section holds now.
- Team: a set-up list, the next event's reminder times, the school year drawn
  August to July, and today's light for the course.
- Notifications: the phones push goes to.
- Golf profile: the lead names what the roster still lacks and opens it.
- Preferences: units and time format have a card of their own.
- Brass: the shared brass parts for the lead's frame, every card's mark, the
  figures and the chosen option.

### Corrected

- Event reminders said they go to players who haven't replied. The hourly job
  reminds everyone invited who hasn't declined, and only for events that ask
  players to accept. The words now say that.

### Not changed

- No setting, write, role rule or database object.
