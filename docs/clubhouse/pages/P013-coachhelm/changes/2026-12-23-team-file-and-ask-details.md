# P013 — Changelog

## 2026-12-23 — Team, player file and Ask: 19 details

```text
Design package: none (root causes CH-C13, C16, C17, C20, C21, C22, C28, C38, C40 to C47, C49)
PR/commit:      agent/coachhelm-polish
Contract IDs:   CTL-P013-352, CH-13954
Actions:        coachhelm-ask (saveCoachFact with an id), insight-delivery (getInsightsForPlayer)
Data impact:    none
Held items:     a tone for every chat (needs a place to keep it)
```

### Changed

- Team: every bar on a card is drawn on one ruler, a row says since when its
  last ten rounds run, and long words are no longer cut.
- Player file: a dismissed read says who dismissed it and when. The goal's
  words stand outside its drawing, so they no longer stretch.
- The plan shown is the focus the player accepted. A newer proposal waits
  beside it and can be answered there.
- A page that did not load keeps its own title.
- Ask, coach: a fact in CoachHelm knows is changed by tapping it. Remove
  offers Undo, and nothing is deleted until Undo is gone (CH-13954). A save
  that fails keeps the words.
- Ask: a saved draft says so at once, not after the page has flown to its
  folder. The `+` menu is in two groups with icons, and Choose dates opens the
  dates. On the phone, what will be read shows in the page's own line, so the
  box no longer jumps.
- Ask, player: it says the chat isn't saved. It used to say coaches could see
  it, and that past answers were still open. Neither is true.
- Ask names a player's reads from the same feed as their CoachHelm page, so one
  they set aside there is not offered back.
- The Program Pulse reads replies for the events it shows. It read the first
  1,000 replies of the whole team, so players who had replied could be called
  out as not having.

### Verification

- `team/__tests__/one-ruler-and-stretch.test.tsx`, `file/__tests__/goal-block.test.tsx`,
  `file/__tests__/your-week-states.test.tsx`, `chat/parts/__tests__/knows-tone.test.tsx`,
  `__tests__/saved-draft-link.test.tsx`, `coachhelm-ask.test.tsx`,
  `coachhelm-file-loader.test.ts`, `program-pulse-rsvp.test.ts`,
  `own-reads-wiring.test.ts`.
