# Tournament cards, a saved plan and last season's changes

## 2026-12-21 — Ask cards and drawings

```text
Design package: docs/clubhouse/coachhelm-ask (option A)
PR/commit:      agent/ask-maximize
Contract IDs:   A41, A42, A43
Actions:        create_tournament, update_tournament, cancel_tournament
Data impact:    none (the cards draw what the plans already carry)
Held items:     none
```

### Changed

- Creating a tournament has its own card: anything to check first, the dates
  and course, every round's start, the lineup and who is invited. Changing,
  cancelling and restoring use the shared before-and-after card.
- Asking what is in a practice draws the saved plan as a run sheet, with a way
  into the builder.
- The distance table says when it is the whole team's, and lists what moved
  since last season when that was asked for.

- What to check first is a warning on the card, said once, under who is told.
- One large figure no longer repeats the count its source line already says.
- A player's Ask home opens with their own golf (last round, what costs shots,
  what to practice) once they have the rounds for it, then the week.

### Checked

- `cards.test.tsx`, `distance-read.test.ts`, `sample-said.test.tsx`,
  `coachhelm-chat-focus.test.ts`.
