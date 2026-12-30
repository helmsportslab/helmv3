# P017 — Changelog

## 2026-12-23 — Practice says what is next

```text
Design package: rootcause PRAC-C33, C34, C45, C46, C47, C52, EAR-C33, C51, C60, C73
PR/commit:      see the pull request that adds this file
Contract IDs:   CTL-P017-273 to 275
Actions:        publishing refreshes Home, Team Hub, Practice, the plan's page and Calendar
Data impact:    none; the coach's week also reads the team's trips
Held items:     none
```

### Changed

- Up next leads with the plan's next step: Add blocks when it has none, Finish
  the plan when something stops it from publishing, Review and publish when it
  is ready.
- Time left open at the end of a practice is a row of its own from 10 minutes
  up, with Add a block.
- With no practice coming, one New plan button shows, not two.
- A day the team is away says Away on the week.
- A player's times say AM or PM once for a range, or on both ends when they
  differ.
- A player's empty Practice names the next practice, or says there is none
  coming.
- A plan a player can't open has a page that says it isn't up right now. A draft
  and a wrong address read the same.
- A player in no group sees the Stations block with "You're not in a group yet.
  Ask your coach." and is not offered other groups' scores.
- A group's name is never said twice ("Group Group A"), and the player's plan no
  longer has a Documents row that opened the whole library.
- Two stops at the same time and place both draw.
- Publishing refreshes every page that shows the plan. It refreshed an old
  address before.
