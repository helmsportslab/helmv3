# 2027-01-01: the season told around the player's Rounds list

What the page is for: is my scoring getting better, what changed, and what is my
best so far.

| Card | Source | Opens | Control |
| --- | --- | --- | --- |
| What changed (fairways, greens, putts, birdies or better, doubles or worse) | last five counted rounds against the season's counted rounds before them, from eight rounds on; under eight, the season's best round beside the others | My stats, game tab, that part | CTL-P011-301, 308 (phone: the other two) |
| Last rounds | the newest counted rounds | that round | CTL-P011-302 |
| Season best | best counted round by score to par (`seasonFrom`'s rule); the review's "Season low" is by score | that round | CTL-P011-303 |
| Your usual 18 | `golf_round_stats_cache` counts of the season's counted rounds | My stats, scoring | CTL-P011-304 |
| By event | this season's 18-hole rounds by type; practice says it is not in the average | My stats, that type | CTL-P011-305 |
| Courses | all seasons, 18-hole rounds, as course history counts them | that course; all of them in the list | CTL-P011-306, 307 |
| Event name on a row | `golf_rounds.qualifier_id` and `qualifier_round_number`, or `golf_tournament_player_rounds`; a tournament wins | the row's round | CTL-P011-055 |

- The maths is `src/clubhouse/data/rounds-story.ts` (pure). The reads are
  `src/clubhouse/data/rounds-extras.ts`: three, side by side
  with the list's own, the player's own rows only. Each fails alone, and a
  refresh that loses one keeps its last good answer.
- A change is called one only past the shared noise rule
  (`lib/stats-signal.ts`). With under five values on a side there is no
  spread to judge by, and both figures stand without a verdict.
- No counted round: no cards. One: a plaque for it. Two to seven: the best
  beside the others, and how many rounds are still needed.
- Brass marks the best round (plaque, chart bar, row) and the icon seats; the
  last-rounds card takes the shared lead frame.
