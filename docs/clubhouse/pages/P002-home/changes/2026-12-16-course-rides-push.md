# P002 — Changelog

## 2026-12-16 — Latest round's course rides Open recap's push

```text
Design package: none (continuity pass, owner ask 2026-12-16)
PR/commit:      agent/premium-continuity
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/home/PlayerHomePhone.tsx`: the player's latest-round card marks its
  course `round-course`; Open recap takes it from the card's scope with the
  score (MO-13) and it flies into the review's title.

### Why

- The push keeps the round's name in view, not only its score.

### Verification

- Unit: `lib/__tests__/share-morph.test.ts`; frames in Playwright WebKit at
  402 x 874 (PR description).
