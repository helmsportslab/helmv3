# Data contract

Every figure on the ledger comes from a read the page already makes
(`loadTeamStats` in
`src/clubhouse/data/stats-team.ts`) or is derived from one. **No migrations, no
new columns, no change to what shot
tracking collects.** A widget with no data shows its empty line; nothing is
invented.

Strokes gained is always against the team's Tour (`ChTeamStats.tour`: PGA Tour,
or LPGA Tour for a women's team).
Never D1, never "college".

## New optional fields on `ChTeamStats`

All derived in `src/clubhouse/data/stats-ledger.ts` (pure, unit tested). Each is
optional: absent means the widget
that reads it hides or shows its empty line.

| Field | Derived from | Rule | Hidden when |
| --- | --- | --- | --- |
| `fairwaysRate` | `ChRoundCache` `fairways_hit` / `fairways_total`, summed over the window | whole percent | no fairways recorded |
| `doublesPerRound` | `(double_bogeys + triple_plus) / rounds` over the window | one decimal | no scoring rounds |
| `sgUsual` | `team.sg` over the weeks with 3 whole rounds or more: the mean, one spread either side | low and high, strokes gained | fewer than 4 such weeks, or no spread |
| `sgWeekRounds` | whole rounds behind each point of `weeks` | a count a week | never |
| `biggestGap` | argmin of `legTotals` | the leg index losing most to the Tour | every leg is null |
| `gapShare` | `legTotals[biggestGap] / sum of negative legs` | whole percent | `biggestGap` absent, or no leg loses |
| `movers` | each player's newer-half-minus-older-half change in each leg, kept when `deltaTone` calls it past 2 standard errors; one leg a player, slipping first | up to 3 of player, leg, change; empty when nobody moved | no player has both halves |

## `LEDGER_PILLARS`

One array in `src/clubhouse/screens/stats/ledger/ledger-pillars.ts` holds the
five pillars, so the set can change
without touching layout code: Off the tee, Approach, Around the green, Putting
(each an SG leg of `legTotals`), and
Scoring (scoring average, not SG). Each entry names its leg index or figure, its
token (`--ch-leg-*`), its key stat
and its area for drills.

## Tournaments

A new read of the team's tournaments: names and dates, those inside the window
plus the next one. It has its own
`eventsError`. A failed read **never** fails the page: the chart draws without
event pins, the Up next tile shows its
quiet line, and the footnote says "Tournaments didn't load, so the chart has no
event dots."

## Widget map

| Widget | Reads |
| --- | --- |
| Hero figure, change chip | team SG total and `team.sgHalves` (today's figures) |
| Coverage line | `sgMix` and round counts (today's) |
| Change sentence, usual band, open dots | `weeks`, `sgUsual`, `sgWeekRounds` |
| Trend chart | `team.sg` by `weeks` / week starts, tournaments for pins |
| Where the strokes go | `legTotals`, `biggestGap`, `gapShare` (the 125-yard sentence is dropped) |
| Pillar widgets | `legTotals`, per-leg weeks and halves, `fairwaysRate`, `doublesPerRound`, scoring average |
| Heat table | today's per-player grid (`teamGrid`) and leg figures |
| Biggest movers | `movers` |
| Best round | today's season bests |
| Up next | tournaments (next event), `biggestGap` for the focus line |
