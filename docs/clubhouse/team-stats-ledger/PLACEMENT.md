# Placement

Route and entry stay as they are: `/golf/dashboard/stats` →
`src/app/golf/(dashboard)/dashboard/stats/page.tsx`
→ `ClubhouseStatsRoute` (`src/clubhouse/routes/stats.tsx`) → `<StatsTeam data
initialArea />` for a coach with no
`?player=`. The ledger is a new body inside `StatsTeam`, chosen by the flag.
When the flag is off, nothing changes.

## Desktop (`src/clubhouse/screens/stats/StatsTeam.tsx`, desk branch)

| Today | With the flag on |
| --- | --- |
| `PageHero`, `TeamHeadActions` (window, Filter, Export), `TeamFilter` | **Kept as is** |
| Whole-page read failure (CH-4201, CH-1211), `RetryNotice` group (CH-1209) | **Kept** |
| `EarlyRead` CH-4314, `NineHint` CH-4319, `TeamFilterEmpty`, `StatsTeamFirstRun` CH-4310, empty CH-4301/4302 | **Kept**: these decide whether the ledger renders at all |
| `TeamInsight` "What changed" (CH-4204) | Replaced by the hero's change chip, the ledger note and the tiles |
| `TeamCharts` with `TeamFigures` and `TeamTape` (CH-4204, CH-4202) | Replaced by hero + ledger + pillar widgets + heat table |
| `TeamPutting` (CH-4207) | **Kept, moved below the heat table**, full width (OPEN-DECISIONS #5) |
| `SeasonBests` (CH-4208) | **Kept, moved below Team putting**; the Best round tile links to it (#5) |

Each new section gets its own `SectionBoundary` with a surface name and a CH-
code so one failed part never blanks
the page:

| Section | surface | code (proposed, next free in the 42xx block) |
| --- | --- | --- |
| Hero | `stats.team.ledger.hero` | CH-4220 |
| Where the strokes go | `stats.team.ledger.legs` | CH-4221 |
| Pillar widgets | `stats.team.ledger.pillars` | CH-4222 |
| Heat table | `stats.team.ledger.players` | CH-4223 |
| Tiles | `stats.team.ledger.tiles` | CH-4224 |

Check `docs/clubhouse/catalog/stats-team.md` for the next free numbers before
using these.

New files (proposed):

```text
src/clubhouse/screens/stats/ledger/
  LedgerDesk.tsx        // the 12-column body
  LedgerPhone.tsx       // the phone body
  LedgerHero.tsx        // figure, chips, sentence, trend chart with pins
  LedgerLegs.tsx        // Where the strokes go
  PillarWidget.tsx      // one pillar, desktop card and phone row variants
  PlayerHeat.tsx        // heat table (desktop) and Players list (phone)
  LedgerTiles.tsx       // movers, best round, up next
  ledger-pillars.ts     // LEDGER_PILLARS config (DATA-CONTRACT)
src/clubhouse/data/stats-ledger.ts   // derived fields, pure, unit tested
src/clubhouse/styles/stats-ledger.css
```

Reuse before writing new: `Segmented`, `SectionBoundary`, `RetryNotice`,
`EmptyState`, the existing trend chart
pieces in `TeamTrendChart.tsx` (axis, Tour line, tooltip), `DigitRoll` /
`use-count-up` for the figures,
`useFirstViewGrow` for bars, the avatar and chevron row from today's player
list.

## Phone (`StatsTeamPhoneShs.tsx`)

`StatsTeam` already renders `phone={<StatsTeamPhoneShs … />}`. With the flag on
it renders `<LedgerPhone … />`
instead, inside the same phone shell (top bar "Stats", section menu, bell).
Kept: window switch, filter button and
filter sheet, first-run / empty / nine-hole / filter-empty states, `initialArea`
opening an area's detail.
The phone keeps today's area detail sheets for `?area=` links from production.

## Drills

| From | To |
| --- | --- |
| Heat table row, phone Players row | `?player=<id>` (StatsPlayer, unchanged) |
| Pillar on a player's page | `?player=<id>&area=<area>` (unchanged areas) |
| Team pillar widget | `?area=game` scrolled to that leg (first build); see OPEN-DECISIONS #6 |
| Best round tile | the round's page (existing round link) |
| Up next tile | Tournaments, that event |
| Biggest movers tile, each row | `?player=<id>&area=<leg area>` |

## Page docs to update in the build

`docs/clubhouse/pages/P004-stats-team/` PAGE, DESIGN, CONTRACT, WIRING, VERIFY,
CHANGELOG and a new
`changes/YYYY-MM-DD-strokes-ledger.md`; `docs/clubhouse/catalog/stats-team.md`
(new CH- codes);
`docs/clubhouse/phone/stats-team.md`; `docs/clubhouse/screens/stats-team.md`;
`config/clubhouse/pages/P004-stats-team.json`
if it lists sections. Run the registry sync the repo uses so the generated
Related block stays right.
