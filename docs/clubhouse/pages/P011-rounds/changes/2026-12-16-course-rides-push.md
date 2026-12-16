# P011 — Changelog

## 2026-12-16 — A round row's course flies into the review's title

```text
Design package: none (continuity pass, owner ask 2026-12-16)
PR/commit:      agent/premium-continuity
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/rounds/TeamRounds.tsx`: a phone row's course (its title, or its
  meta when grouped by month) is marked `round-course`.
- `screens/rounds/RoundReview.tsx`, `CarriedRoundHero.tsx`: the hero's course
  title is where it lands, scaled by its type size, as the score lands on the
  hero score (E-6).

### Why

- The push keeps the round's name in view, not only its score.

### Verification

- Unit: `lib/__tests__/share-morph.test.ts`; frames in Playwright WebKit at
  402 x 874 (PR description).
