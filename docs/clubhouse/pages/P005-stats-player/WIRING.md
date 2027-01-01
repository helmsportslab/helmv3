# P005 — Stats (player): wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/stats`. The AST inventory found 21 source files,
4 overlay/control sites and 1 motion nodes. Player Stats periods, development
proposals and filters.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p005-stats-player). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/stats?player=<golf_players.id> (coach) and /golf/dashboard/stats (player)
Page:                    src/app/golf/(dashboard)/dashboard/stats/page.tsx (always ClubhouseStatsRoute; the flag and the
                         Fairway branch were removed on 2026-11-14)
Address:                 ?player= ?tab= ?area= (production's stats-board areas, opened as the phone's detail) and the
                         round filter: window, type, holes, from, to, course (repeated), only, skip.
                         `parseFilter` (data/stats-filter.ts) keeps only what is usable: a type that is a kind, a date that
                         is a calendar day, a round id shaped like one; the page passes the address through `query`
Clubhouse route adapter: src/clubhouse/routes/stats.tsx ClubhouseStatsRoute (session, resolveClubhouseTeam;
                         no team -> StatsNoTeam, CH-4309; a player -> loadPlayerProfile as viewer player for
                         their own id; a coach with ?player= -> loadPlayerProfile as viewer coach, or NotOnTeam,
                         CH-5306, when the loader finds nobody or the id is not shaped like one).
                         Beside the profile: Game detail's CoachHelm counts,
                         loadStatsReads (DATA-STATS-READS); for a coach only
                         after loadCoachPlayerScope answers ok (readsForScope),
                         for a player for the session's own id
Server loader:           src/clubhouse/data/stats-player.ts loadPlayerProfile (with data/stats-common.ts and
                         data/season.ts; a failed rounds, shot detail, benchmark, focus area or goal read logs
                         through chLogServer('stats', …) and never throws; a failed player or membership read
                         throws, so the route error view shows)
Screen:                  src/clubhouse/screens/stats/StatsPlayer.tsx (client; rendered on the server as desktop)
                         -> OverviewZones, PlayerStage, StatsInsight, GameDetail.tsx, Goals | StatsPlayerPhoneShs.tsx
                         (useChPhone, 820px; the Stats v2 phone, which replaced StatsPlayerPhone.tsx when its flag was
                         removed on 2026-11-11, #2497); a phone area's detail is StatsDetailScreen.tsx
Skeleton:                src/clubhouse/screens/stats/StatsBentoSkeleton.tsx (CH-5403 on a desk, in the bento's shape)
                         and ShsSkeleton.tsx (phone), picked by StatsRouteSkeleton.tsx; StatsSkeleton.tsx's
                         StatsProfileSkeleton is the tabs layout's
Route error:             stats/error.tsx (RouteErrorBoundary, the shell's route error view)
```

## End-to-end graph

```text
UI (StatsPlayer: hero, tabs, window switch, Overview, Game detail, Rounds, Development, Goals, FocusAreaSheet;
    StatsPlayerPhoneShs)
↓
Action (changeWindow, tab change, Previous / Next, Message, Add focus area, Share, Try again)
↓
Client controller: changeWindow (offline refusal CH-5901, slow notice CH-5902, busy CH-5402, chTrail) with
                   router.push inside useTransition; useAction('stats.addFocusArea') for the write
                   (offline refusal CH-1903, slow notice CH-1902, error toast, haptic, chReport)
↓
Server: stats/page.tsx -> ClubhouseStatsRoute -> loadPlayerProfile (one pass, RLS-scoped client)
        and the server action createFocusArea (coach only)
↓
Data: golf_teams, golf_players, golf_team_members, golf_rounds, golf_round_stats_cache, golf_pga_standards,
      golf_player_focus_areas, golf_goals, and shot-level stats through getDetailedStats
↓
Contract outcomes: CONTRACT.md (Bridge IDs 5ccii, catalog CH-5xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/stats-player.test.tsx
```

## Actions

Each action's record is in `config/clubhouse/pages/P005-stats-player.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. The window switch has the
page's own offline and slow rows (50701, 50702; CH-5901, CH-5902); adding a
focus area is refused offline by the shell (10703). The tab strip, the Game
detail chips and the phone's All N rounds are local state and have no action
record.

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P005-CHANGE-WINDOW | The Last 10, Season, Qualifiers switch (desktop and phone) | `changeWindow` in `StatsPlayer` | `loadPlayerProfile` (the server render the new address triggers) | the tables above | address 50102 · busy 50302 · offline 50701 · slow 50702 |
| ACT-P005-PAGE-PLAYERS | Previous player, Next player (coach) | a link from `href` (keeps the window) | `loadPlayerProfile` | the tables above | ready 50103 · busy 50302 · not on the team 50804 |
| ACT-P005-MESSAGE-PLAYER | Message (coach; the phone header icon) | a link to `/golf/dashboard/messages?player=<id>` | none (Messages opens the thread) | none | 50104 |
| ACT-P005-SCHEDULE-PLAYER | Schedule 1:1 (coach, desktop hero) | a link to `/golf/dashboard/calendar?new=1&with=<id>` (D-52) | none (Calendar opens its editor) | none | Calendar 60103 |
| ACT-P005-ADD-FOCUS-AREA | Add focus area, Propose focus area (coach) | `submit` in `FocusAreaSheet` → `save.run` | `createFocusArea` (`actions/development.ts`) | golf_player_focus_areas | name 50501 · lands 50901 · fails 50601 · adding 50301 · text kept 51201 · page read again 51501 · coach only 50806 · offline 10703 |
| ACT-P005-SHARE-PLAYER | Share (coach, phone) | `share` in `StatsPlayerPhoneShs` | none (`navigator.share`, else the clipboard) | none | fails 50610 |
| ACT-P005-RETRY-READ | Try again on a failed-read notice | `router.refresh` | `loadPlayerProfile` | the tables above | recovery 51401 · rounds 50602 · shot detail 50603 · development 50604 |
| ACT-P005-SET-GOAL | Set a goal (player, Development) | `submit` in `GoalSheet` (useAction `stats.setGoal`) | `createGoal` (`actions/v3/goals.ts`) | golf_goals | validation 50503 · fails 50620 · loading 50204 · pending 50203 · empty 50423 |
| ACT-P005-ANSWER-GOAL-SUGGESTION | Accept or dismiss a suggested goal (player) | `accept.run`, `dismiss.run` in `Goals.tsx` `SuggestionRow` | `acceptGoalSuggestion` (`actions/v3/goals.ts`) | golf_goal_suggestions, golf_goals | fails 50621 · dismiss fails 50622 · didn't load 50624 · pending 50203 |
| ACT-P005-CHANGE-GOAL | Pause, resume or abandon a goal (coach) | `pause.run`, `resume.run`, `abandon.run` in `Goals.tsx` `GoalStatus` | `pauseGoal` and its siblings (`actions/v3/goals.ts`) | golf_goals | fails 50623 · confirm 51101 · pending 50203 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/stats/StatsPlayer.tsx` | The container: hero, tabs, window switch, `Overview`, `RoundsTable`, `Development`, `FocusAreaSheet`, `formNote` | 50101 to 50104, 50301, 50302, 50401 to 50405, 50501, 50601 to 50608, 51601, 51602, 51701, 51702, CH-5901, CH-5902 |
| `screens/stats/GameDetail.tsx` | Game detail's five sections (chips on the phone): lead, four figures, the rule line, the panels, More detail | 51701, CH-5211, CH-5316, CH-5319 |
| `screens/stats/GameMore.tsx` | The five sections' More detail panels (scoring, off the tee, approach, short game, putting) | CH-5209, CH-5210, CH-5212, CH-5311, CH-5312, CH-5314, CH-5315, CH-5317 |
| `screens/stats/detail.tsx` | `Panel`, `Empty`, `Rule`, `More` (a native disclosure), `Tiles`, `DataTable`, `RoundLine`, `SectorGrid` | CH-5317 |
| `screens/stats/RoundsExtra.tsx` | The Rounds tab's score by round, personal bests and this window against the one before (a card on the desktop, a panel on the phone) | CH-5313, CH-5314 |
| `screens/stats/StatsPlayerPhoneShs.tsx` | The phone profile (Stats v2; was `StatsPlayerPhone.tsx` until 2026-11-11): header, figures, scoring, rounds, development, Share | 50610, 51901, 51807 |
| `screens/stats/PlayerWidgets.tsx`, `player-widgets.ts` | The Strokes gained page's board facts, part facts and round facts (`SgFacts`, `partFacts`, `SgRoundFacts`). The overview's own cards (Start here, Taking the chances, By par, Toughest holes, By kind of round, the newest rounds), the round columns in At a glance, and Each part, round by round on the Strokes gained page. Pure figures in the `.ts`, from the loaded profile only; the team's figure is drawn for a coach only | — |
| `screens/stats/OverviewZones.tsx`, `PlayerStage.tsx`, `StatsInsight.tsx` | The Overview's seven zones, the scoring-form ribbon, and the insight-first card (the one or two changes that clear their standard error) | — |
| `screens/stats/Goals.tsx`, `GoalSheet.tsx` | Goals on the Development tab: Set a goal (player), suggested goals, and a coach's Pause, Resume and Abandon | 50203, 50204, 50423, 50503, 50620 to 50624, 51101 |
| `screens/stats/FocusLoop.tsx`, `ProposalAnswer.tsx` | A focus area's prescription and verdict loop; the player's Accept or Decline of a coach's proposed focus area (Q-77) | — |
| `screens/stats/StatsDetailScreen.tsx`, `use-stats-detail.ts`, `detail-route.ts` | A phone area's pushed detail (`?area=`) | — |
| `screens/stats/charts.tsx` | `YardagePage`, `FigureGauge`, `SgChangeChip`, the ladders and compares (shared with Team stats; `FigureCards`, `FieldTable`, `LegRoute` and `ScoreBoardTrend` were removed 2026-10-21) | 51803 |
| `screens/stats/StatsFilter.tsx` | The round filter: Filter button, chips, count line, the sheet (`FilterSheet`), `FilterEmpty` and `EarlyRead` (shared with Team stats; each page gives it its own codes), the per-18 note and `NineHint` | CH-5102, CH-5320 to CH-5324 |
| `screens/stats/StatsBentoSkeleton.tsx`, `StatsSkeleton.tsx` | The route skeleton on a desk, in the bento's shape (shared with Team stats); `StatsSkeleton.tsx` is the tabs and board layouts' | CH-5403, CH-4401 |
| `routes/stats.tsx` | `ClubhouseStatsRoute`, `NotOnTeam`, `StatsNoTeam` | 50801, 50802, 50803, 50804, CH-4309 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `isOffline`, `CH_SLOW_SAVE_AFTER`) | Clubhouse | `FocusAreaSheet`, `changeWindow` |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`), `lib/reduced-motion.ts`, `lib/haptics.ts`, `lib/track.ts` | Clubhouse | throughout |
| `src/clubhouse/shell/crumbs.tsx` (`usePageCrumbs`), `shell/phone-chrome.tsx` (`PhoneTop`, `useBackFromMore`) | Clubhouse | `StatsPlayer`, `StatsPlayerPhoneShs` |
| `next/navigation` `useRouter`, React `useTransition` | framework | `StatsPlayer` |

There are no realtime hooks: the page is read once per render, and again after a
write or Try again.

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| loadPlayerProfile | `src/clubhouse/data/stats-player.ts` | Existing | the profile, in the coach or player view |
| createFocusArea | `src/app/golf/actions/development.ts` | Existing | a coach proposes a focus area (status proposed) |
| getDetailedStats | `src/app/golf/actions/stats-data.ts` | Existing | shot-level detail for exactly the window's round ids (not a date preset); answers empty unless the caller is the player or their coach |
| getSprayChartData | `src/app/golf/actions/stats-data.ts` | Existing | where tee shots and approaches finish, by sector, for the window's round ids (the dots are dropped; only counts and averages pass on) |
| loadHoles, loadApproachShots, approachBands, loadSpray | `src/clubhouse/data/stats-detail.ts` | New | the window's scored holes, its approach shots (aggregated by the production leak map's own `aggregateApproachBuckets`), and the spray counts |
| personalBests, perRoundSeries, windowCompare, pressureGap, openingDelta, toughestHoles | `src/clubhouse/data/stats-figures.ts` | New (pure) | the figures computed from round rows and hole scores, with production's formulas (`getTrendAnalysis`, `getWorstHoleAnalysis` with `rankHoleAnalyses`, the standing refresh's floors) |
| loadSeasonRounds, summarizePlayer | `src/clubhouse/data/season.ts` | Existing (shared with Home, Roster, Team stats) | the season's countable rounds |
| roundsInWindow, loadRoundCache, loadTourBenchmarks, parseWindow, bandPutts | `src/clubhouse/data/stats-common.ts` | Existing (shared with Team stats) | windows, per-round figures, Tour benchmarks, the putt bands (upper edge inclusive: (3, 5], as the calculator cuts them; six for Team stats, nine for the player page) |
| resolveClubhouseTeam | `src/clubhouse/routes/team.ts` | Existing | the caller's own team |

## Data resources

### DATA-PLAYER-PROFILE

```text
Tables:   golf_teams (gender), golf_players (id, names, graduation_year, hometown, state, handicap),
          golf_team_members (the roster check: this team, this player, active or inactive; for a coach also
          the active team), golf_rounds (the player's season, and for a coach the active team's),
          golf_round_stats_cache (the window's rounds: greens, fairways, putts, scrambles, sand saves, three-putts,
          penalty strokes, doubles and triples; a round with 0 putts has none recorded and no putts figure), golf_pga_standards, golf_shots (putt distance and result, for
          the make-rate bands; every approach with a distance before and after, for proximity against the Tour),
          golf_holes (hole, par and score of the window's rounds, for the toughest holes and the opening hole),
          golf_player_focus_areas (active and proposed, 20),
          golf_goals (20); shot-level tables through getDetailedStats
RPCs:     none from this page (getDetailedStats checks access through the verify_coach_owns_player RPC)
Storage:  none
Realtime: none
Cache:    none; the page is read again after a write and on Try again
RLS:      the caller's own database session for every read but the shot-level detail, which getDetailedStats
          authorises itself and then reads on the service role
Read path:  loadPlayerProfile on the server, one pass. golf_rounds is read from the season's first day, or from a
            custom range's start when that is earlier (no lower bound when the range has no start): `loadSince`.
            The window's rounds are `roundsInFilter(rounds, filter)`; "this season", the hero's Rounds and the pager's
            order count this season's rounds only. The round cache, putts, holes, approach shots, spray and
            getDetailedStats are read for the filtered rounds' ids (newest 100), including rounds before the season.
            The sheet's list (`filterOptions`) is this player's loaded rounds: a player's read never loads a
            teammate's, so a teammate's round id in the address is not there to pick (Q-91)
Write path: createFocusArea (a coach's insert into golf_player_focus_areas, status proposed)
```

### DATA-STATS-READS

```text
Loader:   src/clubhouse/data/stats-reads.ts loadStatsReads (spec D build A,
          2026-10-21), never throws
Input:    a coach: the branded ChCoachPlayerScope only
          (data/coachhelm-player.ts; a raw id does not compile); a player: the
          session's own golf_players.id (the route's team.playerId), never the
          address
Gates:    a coach's: both, inside loadCoachPlayerScope (not-member and either
          gate off read nothing, `off`); a player's: loadPlayerHelmGate (off ->
          `off`, a failed lookup -> `failed`)
Tables:   golf_coach_insights (loadVisible: the Board's visible-rows read,
          deduplicated, no exposure recorded), golf_teams + golf_pga_standards
          (coachTour; a player's through playerTeam), golf_rounds (newestRounds
          from earliestStaleFloor), golf_insight_player_feedback (a player's own
          dismissals, loadPlayerDismissed)
Count:    countReads (data/coachhelm-classify.ts), per section by readAreaOf:
          tee, approach, short_game -> short, putting, scoring and
          course_management -> scoring; pressure and notes are not counted; a
          read older than the newest countable round is not counted. The coach's
          Game profile line (readSeen) and the roster's CoachHelm block use the
          same function
Answer:   { status: 'ready', byArea } (only sections with a read; each with
          costing, working and the Deep dive href, `&insight=<id>` when the
          section has exactly one read) | { status: 'off' } |
          { status: 'failed' } (a failed gate, visible, dismissal or
          newest-rounds read; CH-5215)
Screen:   GameDetail `reads` -> ReadsLine under each section's Rule; the failed
          line under .ch-gd__nav
```

## Held dependencies

None.

## Impact notes

- The round filter (2026-09-30): `data/stats-filter.ts` is pure (no server-only)
  and shared by both loaders, the route and the sheet. `roundsInFilter`,
  `previousInFilter` and `earlierInFilter` (stats-common) replace
  `roundsInWindow` and `previousWindow`, so a missed call site does not compile.
  `StatsFilter.tsx`, `WindowSwitch.tsx` (a Custom pill, `changeWords`) and
  `links.ts` are shared with Team stats (P004). The page file also passes the
  address through (`src/app/golf/(dashboard)/dashboard/stats/page.tsx`);
  the old address `/stats/team` is a redirect to `/stats` (`next.config.mjs`;
  its page file was deleted on 2026-11-18).
- Holes (2026-09-30): the filter carries `holes` (18, 9 or all).
  `data/stats-weight.ts` is pure and shared with Team stats: `weightedMean` (a
  round weighs holes over 18), `effectiveRounds` / `effectiveCount` (the floors
  in whole rounds), `summarizeWindow` (`ChWindowSeason`: `ChPlayerSeason` plus
  `effRounds` and `effSgRounds`; `season.ts`'s `summarizePlayer`,
  `MIN_SG_ROUNDS` and `isFull18` are unchanged because Home and Roster share
  them) and `perEighteen`, the adapter that restates the calculator's per-round
  counts, average to par and scoring by round type per 18 when a nine-hole round
  is in the window (the shared calculator is not edited, Q-93).
  `loadPlayerProfile` returns `win: ChWindowSeason`, `extra.bests` (18-hole),
  `extra.bests9`, `extra.nineRounds` and each round's `holes`. A player's read
  is still only their own rounds (Q-91): `teamIds` is the player alone, and
  `stats-filter-data.test` asserts no other player's rounds, round figures or
  shots are asked for under any holes choice. No new table or column.

- `charts.tsx`, `WindowSwitch.tsx`, `ScoreLine` (in `StatsTeamPhone.tsx`),
  `StatsSkeleton` and `StatsBentoSkeleton` are shared with Team stats (P004): a
  change there changes both pages.
- `createFocusArea` (`src/app/golf/actions/development.ts`) also served the
  Fairway development screens until their retirement on 2026-11-14. It writes
  the signed-in coach's id (the `coach_id` the page sends is ignored) and always
  runs its roster check: no team, or a player not active on the coach's team,
  refuses. Fixed 2026-10-08.
- The Message link and the "All N" link from Roster (`window=season&tab=rounds`)
  are addresses other pages build; a change to `?player=`, `?tab=` or `?window=`
  breaks them (D-53, Messages' 70102).
- `loadPlayerProfile` throws on a failed player or membership read: the stats
  route has no catch, so the route error view is what shows.
- Strokes gained (2026-09-30): `loadPlayerProfile` adds `tour`, `sgChange`,
  `puttBands` (via `loadPutts` and `bandPutts` in `stats-common.ts`, shared with
  Team stats), each round's `sgLegs` and the strokes gained rows of
  `comparisons` (`sg: true`; a player's `team` is always null). `lib/sg.ts`
  holds the baseline label, the bar scale and the tint. No new table or column.
- Parity with the production page (2026-09-30, PARITY.md): `loadPlayerProfile`
  now asks `getDetailedStats` for the window's round ids (the same rounds the
  Rounds table lists, of the lengths the filter chose, newest 100 at most)
  instead of a date preset, reads the window's holes, approach shots and spray
  in the same pass (each failing on its own: `extra.holesError`,
  `approachError`, `puttsError`, `sprayError`), and returns `extra` (bests, the
  per-round series, this window against the one before, the pressure gap, the
  opening hole, the toughest holes, approach proximity against the Tour, where
  shots finish, the nine putt bands). `comparisons` gains `group`, `signed` and
  `floor` and the standing rows (par scoring, big numbers, proximity, scrambling
  by lie, sand saves, three-putts, make rates, penalty strokes, pressure gap,
  opening hole). The shot-level reads add golf_holes and two golf_shots reads
  (putts, approaches) and one `getSprayChartData` call per page; no new table or
  column. The team figures on the new rows are pooled from the window's round
  cache for a coach only.
- `bandPutts` changed its edges from [3, 5) to (3, 5], the calculator's own cut,
  so Team stats' bands move a little too (a putt of exactly 3 or 5 feet is
  common). `windowFilter` is gone: nothing passes a date preset to
  `getDetailedStats` any more.
- `ApproachDrill` in production shades its efficiency matrix with hard-coded
  college targets, `PuttingBenchmarkSheet` carries a D1 column and
  `COLLEGE_BENCHMARKS` ranks the weaknesses: none of them is reproduced here
  (Q-88).
