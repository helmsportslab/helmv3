# P003 — Changelog

## 2026-12-16 — A roster row's coin grows into the profile's

```text
Design package: none (continuity pass, owner ask 2026-12-16)
PR/commit:      agent/premium-continuity
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/roster/RosterPhoneCrh.tsx`, `RosterProfileCrh.tsx`: the row's coin
  is marked `avatar:<id>` and rides the profile's push into the profile's
  64 px coin, beside the row's figure (MO-11), through `lib/share-morph.ts`.

### Why

- The eye follows the player into their profile instead of losing them under
  the slide.

### Verification

- Unit: `screens/roster/__tests__/row-figure-share.test.tsx`; frames in
  Playwright WebKit at 402 x 874 (PR description).
