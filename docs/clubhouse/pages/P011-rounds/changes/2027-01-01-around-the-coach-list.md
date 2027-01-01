# 2027-01-01: how the team is scoring, around the coach's Rounds list

What the page is for: how is the team scoring, who is moving, what made the last
score, and who hasn't played.

| Part | Source | Opens | Control |
| --- | --- | --- | --- |
| Season line (masthead) | `seasonLine`: average to par of the counted rounds at each event with two or more, the season dashed | that event | CTL-P011-320 |
| Who's moving (Events) | `movers`: each player's last five counted rounds against the five before | that player's Rounds | CTL-P011-321, 322 |
| Behind the score (Events) | `behindTheScore`: score, greens, fairways, putts, rounds under par, each only over rounds that have it | team stats, or the player's | CTL-P011-323 |
| Courses (Events) | `courseScoring`: counted rounds by course, hardest first | every round there, or the player's history there | CTL-P011-324 to 326 |
| Who's been out (Practice) | `weeksOut`: rounds a week, practice and counted, longest away first | that player's Rounds | CTL-P011-327 |
| Lowest rounds (All) | `lowestRounds`: lowest counted to par | the round | CTL-P011-328 |
| Team average under each board and on earlier events | `roundAverages`, `seasonLine` | | |

- The maths is `src/clubhouse/data/team-rounds-insight.ts` (pure), over the
  rounds the page already loads: no new query.
- Under three rounds a part says "From 2 rounds" in place of better or worse,
  and a part with too little to say is not drawn.
- The list writes its own address, then tells the router (`router.replace` with
  the same address), so a later Back keeps its place.
