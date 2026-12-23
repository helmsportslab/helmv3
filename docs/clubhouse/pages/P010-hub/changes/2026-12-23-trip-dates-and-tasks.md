# P010 — Changelog

## 2026-12-23 — Trip dates can't run backwards, and a task is finished only by a player on it

```text
Design package: none (root causes HUB-C35, C41, EAR-C5, C81; part of HUB-C32)
PR/commit:      agent/people-batch
Contract IDs:   none
Actions:        completeTask refuses a task the player isn't on; create and update a trip refuse a return before the departure
Data impact:    none
Held items:     none
```

### Changed

- Marking a task done no longer adds a player who isn't on it.
- A trip's return before its departure is refused by the server too.
- Edit travelers asks before a change is lost.
- The bar under a figure can be seen against the card (3:1).
- Unticking a task fades the border, the fill and the tick together.
- A post's attachments sit on a line of their own.

### Verification

- `screens/hub/__tests__/hub-plates.test.tsx`, `hub-tab-css.test.ts`,
  `hub-summary.test.ts`, `__tests__/trip-travelers.test.tsx`,
  `src/app/golf/actions/__tests__/travel.test.ts`, `complete-task-unassigned.test.ts`.
