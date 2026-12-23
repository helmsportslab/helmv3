# P010 — Changelog

## 2026-12-23 — Finished trips stay for the season, a trip can't be saved twice, and the first post has its button

```text
Design package: none (root causes HUB-C32, C33, C34, C35, C37, C39, C40, C41, C44, EAR-C16, EAR-C72)
PR/commit:      agent/team-hub-tab
Contract IDs:   CH-10016 new
Actions:        completeTask refuses a task the player isn't on; create and update a trip refuse a return before the departure; updateTask is new
Data impact:    none (the trips read goes back to August 1; two more reads say whether a trip has expenses or a budget)
Held items:     none
```

### Changed

- Travel keeps this season's finished trips under Past trips, newest first. With
  none ahead it says "No trips coming up."
- A trip's return shows without a hotel or a return day, and travelers are in
  last-name order.
- Plan a trip fills the return from the event's last day, says when the dates
  miss part of the event, and Publish pressed again after a lost answer finds the
  trip already saved.
- A return before the departure is refused by the server too.
- Edit travelers asks before a change is lost.
- Deleting a trip mentions expenses and budgets only when it has some.
- A player's Done card gives the day, newest first, five at a time. Marking a
  task done no longer adds a player who isn't on it.
- Edit task changes a task's words, day and players after it's given. Players who
  finished it stay on it, and only the ones added are told.
- A Home with nothing posted has a "Post an announcement" button, and the latest
  card is named for what it shows.
- Unticking a task fades the border, the fill and the tick together.
- Document rows leave the way announcements do, the late badge is honest, and
  figures and bars start from their real value.

### Verification

- `screens/hub/__tests__/hub-next.test.tsx`, `hub-plates.test.tsx`, `data/__tests__/hub-trip-days.test.ts`,
  `__tests__/hub.test.tsx`, `hub-trip-manage.test.tsx`, `trip-travelers.test.tsx`,
  `src/app/golf/actions/__tests__/travel.test.ts`, `complete-task-unassigned.test.ts`,
  `update-task.test.ts`, `__tests__/task-edit.test.tsx`.
