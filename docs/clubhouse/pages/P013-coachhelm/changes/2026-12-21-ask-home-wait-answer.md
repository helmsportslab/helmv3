# P013 — Changelog

## 2026-12-21 — CoachHelm Ask: the home leads with what changed, the wait shows its work, one place for the answer

```text
Design package: docs/clubhouse/coachhelm-ask (option A)
PR/commit:      agent/ask-ui
Contract IDs:   CTL-P013-338 to -341 and -343 to -345 new; -315 and -318 (the folded pill and its sheet) gone
Actions:        none
Data impact:    none (home reads the pulse, digest and chats it already had)
Held items:     none
```

### Changed

- Home: the greeting is one line and what the pulse found is open under it,
  each line a question about itself. The heading is "3 things worth a look",
  with the time of the read: the lines cover different spans, so "since
  Monday" was not true of them. The digest shows three lines and "N more".
- Home's questions are whole lines on the phone, none cut by the edge. Up to
  two come from this team's own players and events in the pulse; one that the
  page already asks is left out. The newest chat under a week old is offered
  below them on the phone.
- Home says when the pulse did not load, when part of it did not, and when it
  loaded and nothing stands out, as three different things.
- Desktop: the team label is out of the top bar, where it ran under the search
  field. The chats rail is the chats: New chat is a quiet key, the row menu
  shows on the pointed row, and settings are one key that opens the sheet.
- The loading shape is the new home's. On the phone it drew the desk's shape
  and its own at once.
- The wait: one status line from send to settled, the finished steps with what
  each found, and the first read's figures as soon as they land.
- The answer: verdict, why and this week together, then one figure, then the
  reads as numbered rows. The down key has its own strip, off the figures.
- Marks on too few attempts or rounds are hollow and carry their count.

### Why

- The best content on the home was folded shut, the wait said the same words
  three times, and a two-putt round read as a collapse.

### Verification

- `ask-a-home.test.tsx`, `home-a.test.ts`, `ask-a-desktop.test.tsx`,
  `coachhelm-ask.test.tsx`, `turn-island-a.test.tsx`, `ask-a-asking-thread.test.tsx`,
  `answer-figures.test.tsx`, `few-sample.test.ts`.
- Playwright WebKit at 402 x 874 and 1440 x 900, light and dark. Not seen on a
  real iPhone.
