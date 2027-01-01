# P004 — Changelog

## 2027-01-01 — More detail, more brass, one clear intention

The page keeps its structure and charts. What it is for: which part of the game
costs the most strokes, and which players to work with on it. Every figure comes
from rounds the page already read (`data/stats-ledger-detail.ts`); no new read.

- **Start here.** One green plaque: the part costing most, its strokes a round,
  its share of the gap and the three players losing most. Opens the team game at
  that part; focus comes back to it.
- **Trend.** Latest, best and usual week under the chart. Tournaments are flags.
- **Pillars** name the best player. Without strokes gained a pillar shows what
  its holes say (fairways, greens, scrambling, putts).
- **Every player** rings the best in each part, and the legend says so.
- **Scoring row** (`LedgerScoring.tsx`, CH-4225): to par by round type and
  course, each row narrowing the page; the scoring mix; three-putts, doubles and
  penalties with who has the most.
- **Team game** gains Who to work with (`LegWork.tsx`).
- **Team putting** on a desk lists each distance beside the rings. **Season
  bests** are plaques on a desk.
- **No rounds with shots yet.** The page leads with the scoring average and its
  weeks to par, lists players by scoring, and shows who still needs rounds with
  shots. No card only waits.

Brass marks a card's seat, the best on the team, a marker on a bar and the
plaque's figure. It is never a value's color on a light card: a loss stays amber
with its sign.

New controls CTL-P004-043 to 049.
