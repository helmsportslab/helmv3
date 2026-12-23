# P011 — Changelog

## 2026-12-23 — Rounds: correct a hole after the round is posted

```text
Design package: none (root cause RND-C18)
PR/commit:      agent/rounds-correct-posted
Contract IDs:   CH-11024, CH-11025, CH-11225, CH-11226, CH-11415, CH-11525,
                CH-11526, CH-11943 to CH-11946, all new
Actions:        CTL-P011-209 to CTL-P011-221, all new
Data impact:    new table golf_round_corrections, two functions and one trigger
                on golf_rounds (20261223170000, held). No existing row changes
Held items:     20261223170000_golf_round_corrections.sql
```

### Changed

- A player can correct a hole of their own posted round from its review: change
  a shot, or add a missed penalty. The sheet shows the score it makes before
  anything is saved.
- A practice round changes at once, and its totals, strokes gained and stats
  are worked out again. A qualifier or tournament round waits for the coach,
  and its score stays as it is until the yes.
- The round keeps a mark, Corrected after posting, with what each hole was.
  The coach answers there, and the player can take a waiting one back but never
  approve it.
- The coach's Rounds page lists the corrections waiting for them.
- After a player corrects a practice round on their own, only a coach can turn
  it into a qualifier or tournament round.

### Not in this change

- Nobody is sent a message or notification about a waiting correction. The list
  on the coach's Rounds page is where it shows.
- The qualifier's own page has no list. Its scores follow the round once the
  coach says yes.
- CoachHelm's written recap is not written again. A sentence the corrected
  round contradicts is already left out when the recap is shown.
- A few old rounds count a penalty that has no record of its own. Those holes
  can't be corrected here, and the player is told why.

### Until the database change is live

Every page reads as before. Saving a correction says it is not available yet.

### Verification

- `round-correct-hole`, `round-correction`, `missed-penalty`, `round-type`,
  `rounds-reads`, `team-rounds-former`.
- `supabase/tests/rls/golf_round_corrections.sql`: 48 checks on a throwaway
  local copy, not on staging or live.
