# P011 — Changelog

## 2026-12-23 — Rounds: correct a hole after the round is posted

```text
Design package: none (root cause RND-C18)
PR/commit:      agent/rounds-correct-posted
Contract IDs:   CH-11024, CH-11025, CH-11225, CH-11226, CH-11415, CH-11525,
                CH-11526, CH-11943 to CH-11947, all new
Actions:        CTL-P011-209 to CTL-P011-221, all new
Data impact:    new table golf_round_corrections, two functions, one trigger on
                golf_rounds and one on golf_tournament_player_rounds
                (20261223170000, held). No existing row changes
Held items:     20261223170000_golf_round_corrections.sql
```

### Changed

- A player can correct a hole of their own posted round from its review: change
  a shot, or add a missed penalty. The sheet shows the score it makes before
  anything is saved.
- A practice round changes at once, and its totals, strokes gained and stats
  are worked out again. A round that counts in a team's qualifier or
  tournament waits for the coach, and its score stays as it is until the yes.
  That holds for a round with no team on it, and for a practice round linked to
  a tournament: the qualifier's or the tournament's coach is asked.
- Notes written on the hole's shots stay on those shots. If the correction
  takes a shot away, its note moves to the last shot of the hole.
- When a player deletes their account, their corrections are deleted with it.
  The rounds they corrected keep the corrected score, like every other round.
- A round that no team counts changes at once whatever its type. No team's
  results use it, and there is no coach to ask.
- The round keeps a mark, Corrected after posting, with what each hole was.
  The coach answers there, and the player can take a waiting one back but never
  approve it.
- The coach's Rounds page lists the corrections waiting for them.
- After a player corrects a round on their own, only a coach can turn it into a
  team's qualifier or tournament round, or link it to a tournament round. A
  correction a coach approved never counts as the player's own, even after that
  coach deletes their account.
- A hole posted with more strokes than its saved shots can't lose the missing
  ones: the sheet says how many to add, Save is off until they are on, and the
  database refuses it too.
- A distance nobody recorded stays unknown after a correction. It is never
  saved as 0.

### Not in this change

- Nobody is sent a message or notification about a waiting correction. The list
  on the coach's Rounds page is where it shows.
- The qualifier's own page has no list. Its scores follow the round once the
  coach says yes.
- CoachHelm's written recap is not written again. A sentence the corrected
  round contradicts is already left out when the recap is shown.
- A few old rounds count a penalty that has no record of its own. Those holes
  can't be corrected here, and the player is told why.
- A coach can only change the type of a round of their own team, as before. A
  round with no team that the player corrected can be linked to a tournament by
  the coach, but not moved into a qualifier. The player is told it can't count
  in a team event.

### Until the database change is live

Every page reads as before, and Correct this hole is not shown.

### Verification

- `round-correct-hole`, `round-correction`, `missed-penalty`,
  `waits-for-coach`, `round-type`, `rounds-reads`, `team-rounds-former`.
- `supabase/tests/rls/golf_round_corrections.sql`: 82 checks on a throwaway
  local copy, not on staging or live.
