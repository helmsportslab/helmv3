# P002 — Changelog

## 2026-12-22 — A round that isn't posted stays on Home

```text
Design package: none (root cause home-02)
PR/commit:      claude/project-thread-es15cx
Contract IDs:   CH-16686, CH-16687, CH-16688 (docs/clubhouse/catalog/tournaments.md)
Actions:        none
Data impact:    none (one more read of the player's own open rounds and their holes)
Held items:     a reminder to the player: not built, it waits for the owner
```

### Changed

- The player's own card came from the live rounds alone, which hold today and
  yesterday. A finished round nobody posted left Home after a day. Home now
  reads the player's open rounds with no date limit (`loadOpenRound`, the same
  read as the Rounds page's cards) and keeps one card until the round is posted
  or discarded.
- Every hole in: "Ready to post" and Post round. Some holes in: "Round not
  finished" and Continue. Both name the course, the day and the holes scored.
- Today's live card says "Ready to post" and Post round once every hole is in,
  not "Round in progress" and Resume round.
- The live card never offers Post round for a finished round whose course and
  day already has a posted one. It says Resume round, as the Rounds page's
  check already does for saved rounds.
- One card, never two: the round being played comes first, then a round that
  only needs posting, then the last one touched. A round with no hole scored,
  and one on a course and day already posted, are left to the Rounds page.
- When the read fails, the page's notice names it. It is never "no round".

### Verification

- `src/clubhouse/data/__tests__/player-home-open-round.test.ts`,
  `src/clubhouse/screens/home/__tests__/open-round-card.test.tsx`,
  `src/clubhouse/__tests__/home-reads.test.ts` (still two round trips).
