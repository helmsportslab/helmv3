# P008 Settings — Changelog

## 2026-12-23 — Leaving a team, and one place for CoachHelm updates

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   CH-8514 (new)
Actions:        leaveTeam: refuses while a round is open; tells the coaches
Data impact:    one notice row per coach when a player leaves
Held items:     opening a former player's rounds (Rounds holds those pages)
```

### Changed

- Leave team stops while the player has a round in progress on that team, and
  offers Continue round. Before, they left and the round could not be finished.
- The coaches get a notice that the player left, linked to the roster.
- A player's Email and push list no longer has a CoachHelm row. CoachHelm
  updates, kind by kind, is the only switch for those, and it alone decides
  them. Before, a kind turned on there sent nothing while the other row was off.
- Coaches keep the CoachHelm row. Quiet mode still pauses CoachHelm notices.

### Verification

- `src/app/golf/actions/__tests__/leave-team-tells-coaches.test.ts`,
  `src/clubhouse/__tests__/settings.test.tsx` (CH-8514, SET-C12),
  `src/lib/notifications/__tests__/coachhelm-kind-decides.test.ts`.
