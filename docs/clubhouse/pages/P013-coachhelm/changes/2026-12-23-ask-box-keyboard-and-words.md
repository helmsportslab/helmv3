# P013 — Changelog

## 2026-12-23 — The player list over the keyboard, and what a tapped stat writes

```text
Design package: "RD-007 Build: TestFlight fixes" (Doc), fixes 1 and 2
PR/commit:      claude/rd-007-testflight-fixes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the list's head, count, matching letters, rise and closing fade
                (PR 2, after RD-008 and RD-009)
```

### Changed

- With the keyboard up on a phone the box sits 8px over the keys and rides with
  them. The list is measured again when the keyboard's height changes, stops
  under the title bar, and takes up to 292px. The scroll key steps out while it
  is open.
- This is the list a typed @ opens. The phone's @ key opens the sheet from
  RD-010, so its short wait for a keyboard is gone.
- A tapped stat writes "Ask about …" with the stat said in words
  (`studio/ask-words.ts`). Cards keep their own labels.

### Verification

- `ask-words.test.ts`, `keyboard-ride.test.tsx`,
  `coachhelm-ask-picker-room.test.tsx`. Not checked on an iPhone.
