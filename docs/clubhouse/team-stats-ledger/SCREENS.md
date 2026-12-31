# Screens and states

Capture every row at desktop 1440 and iPhone 390, light and dark, before the PR
is called ready. Prototype
addresses are
`prototype/index.html?r=1#o=6&d=<desk|phone>&t=<light|dark>&s=<state>&v=<team|player|pillar>`.

| # | State | When | What shows | Code | Render |
| --- | --- | --- | --- | --- | --- |
| 1 | Data | ≥ 3 shot-tracked rounds in the window | Full ledger | — | `desk-light.png`, `desk-dark.png`, `phone-light.png`, `phone-dark.png` |
| 2 | Loading | First load or window change while reading | Static skeleton in the ledger's own shape: hero 8 + ledger 4, a row of 5, table 9 + tiles 3 (phone: hero, carousel, list). No shimmer, per `useBusy` and `changes/2026-11-15-busy-static-skeletons.md` | — | `loading-desk-light.png`, `loading-phone-dark.png` |
| 3 | First run | No round of either length this season | Today's `StatsTeamFirstRun` ("Strokes gained starts after three shot-tracked rounds", per-player 0–3 progress, scorecard figures) | CH-4310 | `first-desk-light.png`, `first-phone-dark.png` |
| 4 | Empty window | Rounds this season, none in the window | Today's empty state | CH-4301 / CH-4302 | — |
| 5 | Filter empty | Filter leaves no rounds | "No rounds in Last 10 with this filter" + Show the season / Clear filter | today's `TeamFilterEmpty` | `empty-desk-light.png`, `empty-phone-dark.png` |
| 6 | Nine-hole only | Only 9-hole rounds | Today's hint | CH-4319 | — |
| 7 | Early read (team) | Filtered, fewer than 3 effective rounds | Today's early read over the ledger | CH-4314 | — |
| 8 | Early read (player) | A player under 3 SG rounds | Last row, one line, no cells | — | in `desk-*.png` (Luca Ferri) |
| 9 | One section failed | Any one read fails | That section's retry card; the rest render | CH-4220…4224 (proposed), CH-1209 | — |
| 10 | Tournaments read failed | `eventsError` | Chart without pins; Up next tile says "Next event didn't load" with a Try again button that asks for the page again | — | — |
| 11 | No next event | No upcoming tournament | Up next tile hidden; the column holds two tiles | — | — |
| 12 | No movers | No player has both halves: tile hidden. Nobody past their normal swing: tile says so | Movers tile | — | — |
| 13 | Team above the Tour in a leg | `legTotals[i] > 0` | Bar grows right in gain fill; figure in gain ink with + | — | in `desk-*.png` (none in sample at team level; players show it) |
| 14 | LPGA team | `tour = 'lpga'` | Every "PGA Tour" reads "LPGA Tour" | — | — |
| 15 | Estimated SG in window | `sgMix.estimated > 0` | Hero note and footnote say so, as today | — | — |
| 16 | Player drill | Row tap | StatsPlayer for that player | — | `player-desk.png`, `player-desk-dark.png`, `player-phone.png` |
| 17 | Player + pillar drill | Pillar on a player | That player's area | — | `pillar-desk-light.png`, `pillar-phone-light.png` |
| 18 | Motion | First view | MOTION.md sequence | — | `motion-0ms.png`, `motion-300ms.png`, `motion-700ms.png`, `motion-1300ms.png` |
| 19 | Reduce Motion | OS setting | 180 ms fade, no draw or grow | — | capture in build |
| 20 | Animations off | Clubhouse setting | Final frame at once | — | capture in build |

Interactions to check in the build: hover crosshair on the hero chart (desktop),
hover lift on pillar widgets,
keyboard through rows (arrow keys), focus rings on every link, carousel snap and
peek on iPhone, landscape phone
(`changes/2026-11-06-landscape-phone.md`), and the window switch keeping scroll
position.
