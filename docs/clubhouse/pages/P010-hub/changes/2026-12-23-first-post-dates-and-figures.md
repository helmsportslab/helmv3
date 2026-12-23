# P010 — Changelog

## 2026-12-23 — The first post has its button, dates can't run backwards, figures start true

```text
Design package: none (root causes HUB-C35, C39, C41, EAR-C5, C15, C16, C17, C81; parts of HUB-C32, C37)
PR/commit:      agent/people-batch
Contract IDs:   CTL-P010-114 (new)
Actions:        completeTask refuses a task the player isn't on; create and update a trip refuse a return before the departure
Data impact:    none
Held items:     none
```

### Changed

- A coach's Home with nothing posted has a "Post an announcement" button, and the
  latest card is named for what it shows: a post, updates or a file.
- Marking a task done no longer adds a player who isn't on it.
- A trip's return before its departure is refused by the server too.
- Edit travelers asks before a change is lost.
- Figures and bars start from their real value; they counted up from 0.
- A tab rises the first time it is opened, not every time.
- The bar under a figure can be seen against the card (3:1).
- The Tasks badge is amber only when something is late.
- Unticking a task fades the border, the fill and the tick together.
- A post's attachments sit on a line of their own.

### Verification

- `screens/hub/__tests__/hub-next.test.tsx`, `hub-plates.test.tsx`, `hub-tab-css.test.ts`,
  `hub-summary.test.ts`, `__tests__/hub.test.tsx`, `trip-travelers.test.tsx`,
  `src/app/golf/actions/__tests__/travel.test.ts`, `complete-task-unassigned.test.ts`.
