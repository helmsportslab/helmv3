# P013 — Changelog

## 2026-12-21 — CoachHelm Ask: the player's Ask in the coach's look, and an access pass

```text
Design package: docs/clubhouse/coachhelm-ask (option A)
PR/commit:      agent/ask-ui
Contract IDs:   CTL-P013-342 (a player's focus line) and -346 new
Actions:        none
Data impact:    none (the player's page reads what it already read)
Held items:     none
```

### Changed

- A player's Ask wears option A: the greeting, "I read your rounds and shots.
  Only you and your coaches see this.", their focus, the week's Ask word, and
  the one question the loader offers. Nothing of the team's is drawn there,
  even when the data holds it, and a live thinking title is not read at all.
- Out of the week's Ask, the card that says so follows the greeting (it was
  under the fold), and nothing offers a question that would be refused.
- The loading screen draws the page that follows it, for both roles. The phone
  no longer shows the old green bar first.
- Desktop: a trend uses the width of its card, Ask's own keys are 40 tall (44
  on touch), and "New chat" shows once when there are no chats.
- A worked-out stat's definition has its own space on every card.

### Access

- The page reads in the order it is seen. Questions, answers and cards are
  headings; the busy line and the turn are groups with names.
- While Ask works, each finished step is said once, politely. A Confirm card
  says its hold and its result once, never the countdown. A failure is an alert.
- Every control shows the shared focus ring. Undone, focus moves to the result.
- Text at 200% wraps instead of being cut, on the home, an answer, chat
  settings and a Confirm card. A chat's name in the desktop list still ends in
  an ellipsis.

### Why

- The player's page was the last one in the old look, and five guard tests on
  the Clubhouse's focus, elevation, hover and selection rules failed on Ask's
  stylesheet.

### Verification

- `ask-a-player.test.tsx`, `ask-a-home.test.tsx`, `home-a.test.ts`,
  `coachhelm-ask-a-wiring.test.tsx`, `task-card.test.tsx`, `task-card-a.test.tsx`,
  `ask-home-question-first.test.tsx`, `coachhelm-ask.test.tsx`.
- axe and measured contrast in WebKit on every Ask preview state, light and
  dark, phone and desktop. VoiceOver and a real iPhone were not used.
