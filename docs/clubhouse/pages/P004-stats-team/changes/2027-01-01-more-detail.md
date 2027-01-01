# P004 — Changelog

## 2027-01-01 — More detail, more brass, one clear intention

The page keeps its structure and charts. What it is for: which part of the game
costs the most strokes, and which players to work with on it. Every figure comes
from rounds the page already read (`data/stats-ledger-detail.ts`); no new read.

- **Start here.** One green plaque: the part costing most, its strokes a round,
  its share of the gap and the three players losing most. Opens the team game at
  that part; focus comes back to it.
- **Trend.** Latest, best and usual week under the chart, the best marked in
  brass on the line. First and last week are dated. Tournaments are flags.
- **Pillars** name the best player. Without strokes gained a pillar shows what
  its holes say (fairways, greens, scrambling, putts). Players level at one
  decimal share the best, and three nines are not three rounds.
- **Every player** rings the best in each part, and the legend says so. The
  phone's rows print the four parts as signed figures, not shades alone.
- **Scoring row** (`LedgerScoring.tsx`, CH-4225): to par by round type and
  course, drawn from the team's average, each row narrowing the page; the
  scoring mix; three-putts, doubles and
  penalties with who has the most.
- **Team game** gains Who to work with (`LegWork.tsx`).
- **Team putting** on a desk lists each distance beside the rings. **Season
  bests** are plaques on a desk.
- **No rounds with shots yet.** The page leads with the scoring average and its
  weeks to par, lists players by scoring, and shows who still needs rounds with
  shots. No card only waits.

Brass comes from the shared parts (`ui/Brass.tsx`, `styles/brass.css`): the
hero's
frame, each card's seat, the Tour line, the best week and the best on the team,
a
marker on a bar, and the plaque's figure. It never says good or bad: a loss
stays
amber with its sign.

New controls CTL-P004-043 to 049.
