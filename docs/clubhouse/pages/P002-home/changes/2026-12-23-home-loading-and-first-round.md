# P002 — Changelog

## 2026-12-23 — Home draws in two parts, and its buttons finish what they start

```text
Design package: none (root causes C2, C12, C30, EAR-C88)
PR/commit:      agent/home-loading-and-first-round
Contract IDs:   CTL-P002-107 to CTL-P002-109 (first round, the newest post)
Actions:        none (the form reads through getEventEditorInputs, as Calendar's does)
Data impact:    fewer reads: no handicap read for the player, twelve fewer rounds sent to the coach
Held items:     folding quiet cards together: with the Home redesign
```

### Changed

- **Loading.** The greeting, the day and the buttons are drawn as soon as the
  team is known. The cards follow when their reads answer.
- **New event** opens its form over Home and leaves the coach on Home. A new
  tab, or a page whose script has not loaded, still gets the calendar's form.
- **No rounds yet.** A player's empty score cards carry one button, Post your
  first round. The newest post they were asked to read opens from Home.
- **Less to send.** Home no longer works out or sends the fields no card shows.

### Verification

- `home-first.test.tsx`, `new-event-link.test.tsx`, `no-rounds-welcome.test.tsx`,
  `home-reads.test.ts` (pins the fields each Home returns), `player-home.test.tsx`.
