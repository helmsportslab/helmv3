# Feature: Stats And Analytics

<!-- schema-drift-banner -->
> **⚠️ 1 identifier named below does not exist in the database.**
> Verified 2026-08-19 against production. `golf_putting_tendencies`
>
> It is described here as if live. Do not query, type, or build on it —
> check `src/lib/types/database.ts` (or `docs/generated/database/TABLES.md`)
> before trusting any table name in this file. Declared absent
> below so `npm run docs:schema-drift` exempts them structurally
> instead of carrying them in the numeric baseline. Removing this
> reference entirely is a ratchet-down — re-run
> `node scripts/checks/check-doc-schema-drift.mjs --update` after.

<!-- schema-drift-absent: golf_putting_tendencies -->

## Status

- active

## Current State

Stats and analytics aggregate round and shot data into player, team, and profile surfaces. They power GolfHelm stats pages, coach roster views, CoachHelm pattern mining, and development planning.

The current architecture uses cached stats for performance. Cache invalidation marks player stats stale after round completion, and refresh happens lazily on read.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/stats/page.tsx` (Team stats for a
  coach, My stats for a player; the old `/stats/team` is a
  `next.config.mjs` redirect here, its page deleted 2026-11-18)
- Roster player profile stats surfaces under `src/app/golf/(dashboard)/dashboard/roster/**`

### Components

- `src/app/golf/(dashboard)/dashboard/stats/page.tsx` (renders Clubhouse:
  `src/clubhouse/routes/stats.tsx`, `src/clubhouse/screens/stats/**`).
  The Fairway components `src/components/golf/stats/**` are retired and gone
  (stats audit 2026-12-02); there is no `/stats/team` page, the team view is
  `/golf/dashboard/stats` for a coach.

### Actions And Services

- `src/app/golf/actions/stats-data.ts`
- `src/app/golf/actions/stats-data-types.ts`
- `src/app/golf/actions/stats-intelligence.ts`
- `src/app/golf/actions/player-profile-stats.ts`
- `src/lib/cache/golf-stats-calculator.ts`
- `src/lib/coachhelm/core/stats/**`

## Core Data

- `golf_player_stats_cache`
- `golf_round_stats_cache`
- `golf_putting_tendencies`
- Source data from `golf_rounds`, `golf_holes`, and `golf_shots`.

## Data Flow

```txt
Round completion
  -> invalidateOnRoundComplete()
  -> mark golf_player_stats_cache stale
  -> trusted SG recalculation refreshes only derived strokes-gained columns
  -> next stats read refreshes cache lazily
  -> player stats, team stats, roster profile, CoachHelm reads consume cache/source data
```

Player Stats first paint (PERF-R10): `stats/page.tsx` awaits
`getPlayerStatsDashboardCritical` (detailed, trend, standing) and streams
`getPlayerStatsDashboardDeferred` (leak maps, spray, strengths, worst holes,
patterns) to `StatsSpineStage` as a promise. Parts owned by the other half
read `{ ok: false, reason: 'deferred' }`, which is "coming", not "failed". A
failed deferred read makes the client fetch the whole bundle; scope changes
still use `getPlayerStatsDashboardBundle`.

## Business Rules

- Player Stats rounds Fairways, GIR, Scrambling and Sand saves once, from their
  hit and attempt counts (`withExactHeadlineRates`; 61.46% shows 61%, not 62%)
  (2026-10-17). Per-par splits, putt bands, 30-day deltas and the
  cached stat tiles still round twice. Clubhouse strokes gained figures are
  per 18 holes (a nine-hole round weighs half, `stats-weight.ts`); the older
  note here that a 9-hole round counted as a full round is out of date (stats
  audit 2026-12-02). The SQL `sg_*_per_round` helpers are not used by
  Clubhouse.

### Stats audit 2026-12-02 (S1-S10; rules in `docs/clubhouse/pages/P004-stats-team/RULES.md`)

- **S2, one estimate policy. Owner approved `exclude` on 2 Dec 2026.** Strokes gained estimated from a
  scorecard (no usable shots) is left out everywhere (`sgPolicy.estimated =
  'exclude'`, `stats-sg-mix.ts`): Stats, Coach Home (leaderboard, form, parts,
  grid, round cards), Player Home, Roster, CoachHelm's season and player
  figures. Every loader gets its rounds through `loadSgRounds` or
  `applySgPolicy` (`stats-common.ts`). The owner approved leaving estimated
  strokes gained out everywhere on 2 Dec 2026. If the shots read fails the figures
  stay as stored and the split is `SG_BASIS_UNKNOWN` ("SG basis unknown");
  the loaders carry `sgBasisUnknown: true`.
- **S3, coverage.** A round is shot-tracked for strokes gained only with a
  usable shot (the SQL function's filter: type, lie, distance before > 0, an
  end) on at least 14 of 18 holes (7 of 9; `coverageFloor`). A partial round
  keeps its score and counts in scoring; under `exclude` its strokes gained is
  dropped, so it does not count toward the strokes gained averages or the
  three-round minimum. App layer only; the SQL function is unchanged.
  `loadMeasuredRounds` also returns `tracked` (holes per round). Owner
  decision, 2 Dec 2026: a round card whose strokes gained was left out for
  coverage shows a "Tracked N of 18" (or "of 9") chip beside its SG (Coach
  Home's latest rounds, Player Home's latest round; `sgAsCounted` sets
  `sgTracked`), and when the measured-rounds read failed an "SG basis
  unknown" chip sits beside the SG figure on Coach Home's leaderboard, Roster
  and Player Home (`sgBasisUnknown`). Both use the shared `ui/Badge`. Roster's
  table says it once after the page caption (its column is too narrow), and
  the panel, phone rows and phone profile say it as caption words.
- **S4, par-3 tee shot is Approach** in the SQL functions (held migrations
  `20261202120000` and recompute `20261202120100`). The owner approved the fix
  as written on 2 Dec 2026; the team is told beforehand that the Off the tee /
  Approach split moves while SG total stays the same. Still held until applied.
  The TypeScript engine already did this.
- **S6, inactive players.** An inactive player keeps their own Stats page
  (route looks up their inactive membership from the session's player id).
  Coaches read an inactive member's full figures once held migration
  `20261202120200` is applied (round-stats SELECT policy and
  `verify_coach_owns_player`). Team averages read active members only.
- **No-team rounds (owner decision, 2 Dec 2026).** A coach's figures for a
  player count the rounds the player logged with no team (`team_id IS NULL`)
  when the player is an active or inactive member of the coach's team; a
  round on another team stays out. In SQL this is change 3 of held migration
  `20261202120200` (policy `golf_rounds_select_coach_member_no_team` and a
  branch in `golf_readable_round_ids()` for holes and shots). Clubhouse's
  loaders read through RLS and never filter rounds by `team_id`, so they pick
  these rounds up once it is applied (team figures too, for active members).
- **P2-5.** `getDetailedStats` reads the caller's own rounds, or for a coach
  of an active or inactive member the rounds on teams the coach staffs plus
  the player's no-team rounds (`detailedStatsScope`, `stats-data.ts`). It
  stays on the service-role client (RLS timed out for coaches), so that check
  is its whole scope.
- **S9, export.** Team Stats' CSV goes through `lib/csv.ts` / `ExportButton`
  (share sheet on the phone and in the iOS app, a download elsewhere; the
  toast only once the file is out). Columns: Player, From, To, Rounds (every
  round in the window), Scoring avg, Rounds with SG, the four legs, SG total,
  Baseline, Estimated SG.
- **POOLED_SD.** Where a player has fewer than five rounds the ranked plot's
  whiskers use the pooled per-round spread (`POOLED_SD`), not the player's
  own.
- **P3.** Rounds on one day are ordered by `created_at` (newest first), then
  id (`newestFirst` / `oldestFirst`, `season.ts`; the read orders the same
  way). "Most improved" compares to par per 18, first five rounds to latest
  five, rounds with a to-par only. Last 10's twelve-month floor ends on
  today in the team's zone on Stats, Coach Home and Player Home's figures
  (Roster and CoachHelm still use the default zone for that read bound; a
  one-day difference at the twelve-month edge). The profile reads up to 100
  focus areas and goals (`DEV_LIST_CAP`, was 20) and flags a full list
  (`focusAreasCapped`, `goalsCapped`).
- Round and shot data remain the source of truth; cached stats are derived.
- Test data (OD-03, 2026-09-27): rounds with `golf_rounds.is_test = true` are
  QA/demo rows. Every player- and coach-facing stats read in `stats-data.ts`,
  `stats-leak-maps.ts`, `shot-analytics.ts`, `stats.ts`,
  `stats-intelligence.ts`, `player-profile-stats.ts` and the team-stats page
  filters `.eq('is_test', false)`; shots and holes follow the filtered round
  ids. `golf_player_stats_cache` does not read the flag yet, so cached
  aggregates still include flagged rounds (held migration `20260928150000`
  adds the flag to the cache functions; held migration `20260930150000` stores
  NULL strokes gained for test rounds so the cache's SG and Standing's `sg_*`
  skip them). The leak maps, `getWorstHoleAnalysis`, the progress drivers and
  the Intelligence page filter it too, and `isCountableRound` takes an optional
  `is_test` (reason `test_round`) so a loader that selects the flag cannot let a
  test round into an average.
- Rounds posted as a total only (Q-123, Q-128): Stats counts a completed,
  plausible 18-hole total in the score figures and in no hole figure. Held
  migration `20260924120000` (OD-01) follows the same split for the player
  cache and Standing: a score rule feeds the scoring average, to par, best
  and worst round, last 5/10 and the pressure gap; the hole rule (every hole
  scored) stays for hole figures.
- Putt leak-map bands (`stats-leak-maps.ts`) are upper-inclusive: "3-5 ft" is
  (3, 5], the same edges as the cache writer (`putt_make_pct_3_5ft`) and the
  calculator's `getPuttDistanceBucket`, so the chart and the Putting-by-distance
  table agree. Approach bands still use `bandFor`'s [min, max).
- Leak-map buckets (audit rows 9/32, 2026-09-28; pure rules in
  `src/lib/golf/leak-map-buckets.ts`): approach proximity is ALL-SHOT — every
  approach in the band, misses included (`basis: 'all_shot'`), the Tour
  reference's basis and the standing RPC's. Only an on-green finish beyond
  150 ft is dropped as a mis-entry; par-5 175+ yd lay-ups (left 50+ yd out,
  `v3/metrics/layup-intent.ts`) leave the band (`excluded_layups`), and
  `green_hit_pct` rides beside the proximity. A band below 10 attempts
  (`LEAK_BUCKET_MIN_N`) has `team_value: null` and `below_floor: true`
  (`sample_n` still reports what was there); shown values carry a 95%
  `ci_low`/`ci_high` (Wilson for make %, t for mean feet).
- Player shot analytics (`shot-analytics.ts`, audit row 31, 2026-09-28): the
  payload carries `requestedPeriodDays`, `windowWidened` and `windowLabel`
  (the 30 → 90 day widening is labelled, never silent); prior-period fairway
  % / GIR % come from hole rows like the current period (`holeRates`,
  `src/lib/golf/shot-analytics-basis.ts`); threshold rules name a weakness or
  strength only with two rounds of holes (36; 28 fairway opportunities) or 10
  attempts behind the rate.
- Standing's vs-team caption can be direction-aware (StandingBar opt-in
  `cohort_wording: 'direction_aware'`): Closer/Farther for distances in feet,
  Better/Worse for other lower-is-better stats. The default stays Above/Below
  (NUM-13). The stats Standing drill opts in.
- The rounds list's scoring trend uses `computeScoringTrendFromRounds`
  (`src/lib/golf/scoring-trend.ts`), like Team Stats and the CoachHelm Players
  table; its KPI tiles and "Scoring trend" pill read that one verdict.
- `recalculate_round_strokes_gained` is the protected derived-write path for
  completed rounds. It may change only the five stored strokes-gained fields;
  it must never require a general exception to completed-round immutability.
- A completed round's score, identity, status, holes, and shots are immutable;
  only the server-side strokes-gained recalculation may refresh its five derived
  strokes-gained columns.
- Stats shown to coaches must be scoped to their team/player access.
- Player stats pages should show only the authenticated player's allowed data.
- In a coach player profile, an explicit set of completed rounds scopes the
  detailed stat report and shot-pattern charts to that player's selected
  rounds. Qualifier selection is a convenience preset for that player's
  completed rounds in the qualifier; coaches can add or remove rounds before
  reviewing the set. Career-only standing, trends, leak maps, and CoachHelm
  patterns must stay out of this scoped report so two different scopes are
  never presented as one result.
- **Tour only (owner decision Q-93, 2026-09-30: "change it all to PGA moving
  forward").** No golf stats screen renders a D1, division, college or NCAA
  benchmark, target, column, verdict, footnote or grade. Every reference is the
  Tour (`golf_pga_standards`, `pga_tour_value`): the PGA Tour for a men's team,
  the LPGA Tour for a women's team, labelled "PGA Tour" / "LPGA Tour" and never
  the wrong one (neutral "the Tour" when the tour is not known yet).
  `src/lib/golf/benchmarks/tour.ts` is the one cited static mirror (`TOUR_STANDARDS`,
  `tourFor(gender)`, `tourLabel`, `resolveStageTour`); `tour.test.ts` pins it.
  The stage resolves the tour once (leak map `tour`, else the standing rows'
  `is_womens`) and passes it to the bento and the Putting, Approach and Short
  game drills. A comparison the Tour has no value for is dropped, not
  approximated: 0-3 ft putts, fairway %, overall scrambling %, birdies and
  3-putts per round, GIR by distance band or lie, par-5 GIR, scrambling by
  distance or miss direction, strokes to hole out.
- **One definition each (owner decision Q-93, 2026-09-30: "fix putting and
  scrambling"), shared by the current app and Clubhouse.**
  - Putt make %: `src/lib/golf/putt-make.ts`. Start distance =
    `distance_to_hole_before` in feet (clamped to 120, never unit-converted,
    `putt_distance_feet` is not read); made = `result === 'hole'` OR
    `putt_made === true` (a holed putt with a null `putt_made` is a make); a putt
    with no start distance is not banded; bands are (lo, hi], upper-inclusive;
    rounds are real (`is_test = false`) and countable. Used by the calculator
    (`puttMakePct*`, break and leave splits), the leak map (`aggregatePuttBuckets`
    selects `distance_to_hole_before, result, putt_made`; rows with a null
    `putt_made` are no longer dropped), the player shot analytics and the Team
    Intelligence putt list. It is the same rule as the SQL cache writer
    `update_player_putt_make_pct`, which still reads test rounds until held
    migration `20260928120000` is applied and feeds Standing. Not rerouted (own
    bucket edges): the round-review putt buckets (`putt-distance-buckets.ts`,
    `PuttHeatmap`) and the CoachHelm mining and putt-bias generators.
  - Sand save: the `golf_holes.sand_save` flag (attempt = flag non-null, made =
    flag true). `scramblingPctSand`, `scrambleSandAttempts` and
    `scrambleSandMade` carry the same numbers as `sandSavePercentage`,
    `sandSaveAttempts` and `sandSavesMade`; the fairway, rough and fringe
    scrambling split is unchanged.
  - Penalties: `golf_holes.penalty_strokes` (null is 0, like the DB cache). The
    calculator counts `is_penalty` shot rows only for a hole row that does not
    carry the field. The two counts agree on every production hole today.
  - Rounds: the 100-round cap (and "last 5/10/20") applies AFTER the countable
    filter in `getDetailedStats`; `truncated` compares the countable total.
  - Labels: scrambling "20+ yds" (`scramblingPct20_30`, uncapped) and ATG
    efficiency "20-50 yds" (`atgEfficiency20_30`, the 50-yard threshold); the
    field names are kept.
  - `getPlayerPatterns` ranks by absolute `stroke_impact` before taking ten, so
    the biggest leaks (negative) are no longer dropped.
- **Strokes gained rules (Q-89, 2026-09-30; migration
  `20260930150000_golf_sg_penalty_charged_to_earning_shot.sql`, written, not
  applied).** A penalty is charged to the shot that earned it (previous real shot,
  else the next, else the row: `getPenaltyCategory`); a shot ends where the next
  non-penalty shot starts (`withNextShotStart`), so a hole's SG is expected(first
  shot) minus strokes; `is_test` rounds store NULL SG. The TypeScript engine and
  both SQL functions are pinned to the same numbers by
  `src/lib/utils/__tests__/fixtures/sg-shot-rules.json` (vitest and
  `supabase/tests/rls/strokes_gained_shot_rules.sql`). Before and after
  numbers: `docs/operations/2026-09-30-sg-penalty-and-shot-end-before-after.md`.
  The round review's per-hole narrative charges a penalty the same way; its
  per-shot `sg` values are still each shot's own "what this swing did".
- Putting benchmarks (DASH-12, 2026-09-25): `src/lib/golf/benchmarks/putting.ts`
  grades against the `tour.ts` putt-make rows (PGA and LPGA, five bands from
  3 ft; 0-3 ft has no standard) with each row's source cited. The Putting
  drill's benchmark sheet grades the career leak-map buckets against the Tour
  alone (at or above, or N points below), prefers the live reference on the
  bucket, and grades a band only at 10+ putts. `getPlayerLeakMaps` returns
  `windowFrom`/`windowTo` (dates of the same countable rounds as
  `roundsIncluded`) and `tour` (the reference set it routed to), so the sheet
  and LeakMap never guess either. In the drill's make-rate ramp only 3-5, 5-10
  and 10-15 ft are coloured (the bands with an exact Tour band).
- Priorities (`generateStatisticalStrengthsWeaknesses(stats, tour)`, `tour`
  required because GolfStats has no gender): strokes gained stays self-relative
  (each category against the player's own average); the rest is Tour-based:
  putting 3-5, 5-10 and 10-15 ft, penalties per round, sand saves
  (`scrambling_pct_sand`) and double-bogey-or-worse per 100 holes
  (`big_number_rate`). "Est. strokes" = gap to the Tour x the player's own
  events per 18 holes x a lower-bound cost per event (1 stroke); the spine
  prints it with "est.". The Putting drill's cost line is
  `puttingStrokesVsTour` (net over those three bands, priced against the
  team's tour). The qualifying-vs-practice gap was removed from Priorities: its
  raw-score basis does not match the Tour's to-par `practice_tournament_delta`
  (the Standing drill shows that gap on the right basis).
- Strokes-gained and putting tendency gaps should be called out rather than silently treated as complete.
- Team analytics should not mix players across teams or organizations.
- CoachHelm can consume stats but should not own stat calculation truth.
- **Countable rounds (2026-09-23).** A round feeds any average, best, trend,
  strokes-gained figure, percentile, prediction or team rollup only if
  `isCountableRound` (`src/lib/golf/round-countable.ts`) accepts it: it is
  completed, 9 or 18 holes, has every declared hole scored (`front_nine`/
  `back_nine` proxy or `recorded_holes`), clears the stroke floor
  (`MIN_PLAUSIBLE_STROKES_PER_18 = 50`, putts-aware), and has |SG: Total| <=
  `MAX_ABS_SG_TOTAL_PER_ROUND = 15` when SG is known. Totals are the canonical
  hole sums (`withCanonicalRoundTotal`). Headline aggregates over countable
  rounds come from `aggregateCountableRounds`
  (`src/lib/golf/countable-round-stats.ts`), which reads per-round
  `golf_round_stats_cache` rows. The DB-side `golf_player_stats_cache`
  (trigger `update_player_stats_complete`) and `golf_player_standing`
  (`refresh_player_standing_round_metrics`) do NOT apply this rule yet, so
  loaders that need a correct number aggregate per-round rows instead of
  reading those caches. Adopting the rule in SQL is an owner-approved
  migration.
- **One scoring-average definition.** "Scoring average" everywhere (player
  dashboard, coach dashboard Top Performers, roster, Team Stats, Team
  Health) is the mean of countable 18-hole rounds. 9-hole rounds count toward
  per-hole rates (putts/18, birdies/18) only.
- Standing captions from `teamCohortText` describe a RANK (`team_pct`), so
  they read "Upper/Lower half of your team", never "above/below team average".

## UI Contract

- Stats pages should clearly separate scoring, driving, approach, putting, scrambling, strokes-gained, and analysis sections.
- Empty states should distinguish no rounds from no detailed shot data.
- Loading states should use skeletons and keep chart/table dimensions stable.
- Mobile stats views should be dense and scannable; avoid oversized decorative panels.
- Export/share actions must not imply metrics exist when source data is absent.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- Strokes-gained columns exist but are generally null.
- `golf_putting_tendencies` has schema/RLS but no active app write path.
- Lazy-refresh cache behavior can surprise agents expecting stats to update synchronously.
- Some stat calculations rely on detailed shot data; rounds without shot detail need explicit fallback behavior.
- **`golf_shots.distance_unit` is legacy — always `'yards'`, even for putts.
  `distance_unit_before` is the correct unit column** (`'feet'` for putts,
  `'yards'` otherwise); `putt_distance_feet` stores putt distance in feet.
  `golf-stats-calculator-shots.ts` already reads `distance_unit_before`
  correctly. CoachHelm insight generation enforces minimum-sample floors below
  which an insight must not fire: short putt (0-3ft) needs 10 first putts;
  break-type weakness needs 15 putts per break type AND 8 per distance bucket;
  GIR-by-lie gap needs 20 approach attempts from each lie; root-cause chains
  need 20 fairway + 15 rough approach samples. Owning files: the stats
  calculator (`src/lib/utils/golf-stats-calculator-shots.ts`), the insight
  generator (`src/lib/coachhelm/core/mining/stats-insight-generator.ts`), the
  orchestrator (`src/lib/coachhelm/core/orchestrator.ts`), and the two actions
  (`src/app/golf/actions/stats-data.ts`,
  `src/app/golf/actions/shot-analytics.ts`). (STU, source:
  `golf-shot-schema-and-insight-thresholds.md` dated 2026-08-17; verified
  2026-09-05 against `src/lib/types/database.ts` — `golf_shots.distance_unit`,
  `.distance_unit_before` and `.putt_distance_feet` all present — and the five
  files above, all present.)
- **`GolfStats`'s rate fields are null-honest; its raw integer counters are
  not.** Rates (`safePercent`/`safeAverage`) return `null` on a zero
  denominator. Raw counters (`totalBirdies`, `totalPars`, `totalPutts`,
  `threePuttsTotal`, `onePuttsTotal`, `totalPenalties`, `girTotal`,
  `fairwaysHit`, `scrambleAttempts`, …) are plain numbers initialised to 0, so
  0 means both "none happened" and "nothing was logged" — rendering one
  directly for a scorecard-only round (no shot detail) fabricates a zero.
  Gate each counter on something having actually been observed
  (`holesPlayed > 0` for scoring, `totalPutts > 0` for putting) before
  rendering it; `holesPlayed` comes from hole rows, not shots, so it is the
  wrong gate for anything shot-derived. (STU, source:
  `golfstats-raw-counters-fabricate-zeros.md` dated 2026-08-17.)
- **The naive level-vs-downhill putting gap is a distance confound, not a
  slope effect.** Level putts average far shorter than downhill putts in this
  data, so the roster-wide make-rate gap is mostly explained by distance. A
  real, smaller slope effect survives once you control for a distance bucket
  (largest inside 3ft), but it fires for essentially every player, so
  per-player "downhill is your weakness" is only an insight when compared
  against the squad's own spread, never against zero. Any putting insight
  built on the unbucketed split repeats the "basic, not root" mistake.
  (STU, source: `putt-slope-gap-is-a-distance-confound.md` dated 2026-08-18,
  re-verified in source 2026-08-18.)
- **A lookup table or threshold in the CoachHelm insight engine is only as
  good as the distribution it was checked against.** Constants authored
  against an *expected* shape of the data — a metric-name key list, a
  proximity-in-feet gate — can go green in CI forever if the tests share the
  same imagined vocabulary, while the rule silently never fires (or fires
  backwards) in production. Before trusting a threshold or key list under
  `src/lib/coachhelm/`, query the live distribution it selects on
  (`select evidence->>'metric', count(*) from golf_coach_insights group by 1`
  takes seconds) and prefer keying on a closed, populated vocabulary —
  `golf_coach_insights.category` is non-null and maps 1:1 onto
  strokes-gained families, `evidence.metric` is dozens of free-form strings
  and drifts. When a fix changes what a value MEANS (a unit conversion, a
  bug in the underlying measurement), re-derive every constant compared
  against it — a threshold calibrated against the old, wrong values can
  silently stop matching anything once the measurement is corrected, and
  nothing fails loudly. (STU, source:
  `lookup-tables-calibrated-against-imagined-values.md` dated 2026-08-17 and
  `thresholds-outlive-the-bug-they-calibrated-against.md` dated 2026-08-16;
  verified 2026-09-05 that `golf_coach_insights.category` exists in
  `src/lib/types/database.ts`.)
- **`pga-standards.ts` (gender-aware LPGA/PGA tour benchmarks, migration-backed)
  had zero production callers** as of the source note — the live pipeline read
  `cohort-baselines.ts` instead, a smaller hardcoded 12-metric estimate table,
  so women's teams were shown approximated benchmarks while real measured LPGA
  data sat unused. The gap was wiring, not missing domain modelling — SG
  computation, leak-map benchmarks and multi-level tour comparisons already
  exist. Re-verify before relying on this: unverified since 2026-08-15. (STU,
  source: `lpga-standards-loader-is-unwired.md`; verified 2026-09-05 only that
  `src/lib/coachhelm/v3/standing/pga-standards.ts` exists and that the
  hardcoded table lives at `src/lib/coachhelm/v3/counterfactual/cohort-baselines.ts`
  — not that the wiring gap itself still holds.)

## Tests To Prefer

- `src/app/golf/actions/__tests__/stats-data.test.ts`
- `src/test/coachhelm/core/stats/**`
- `src/test/coachhelm/core/shot-analysis/**`
- Browser check for changed stats pages and mobile table/chart behavior.

## Related Docs

- `memory/context/golfhelm-features.md`
- `memory/context/golfhelm-database.md`
- `docs/features/SHOT_TRACKING_DATA_FLOW.md`
- `docs/features/SHOT_TRACKING_VERIFICATION.md`
- `docs/v3-research-golf-domain.md`

## Clubhouse view (the Clubhouse UI flag in `config/feature-flags.yml`, 2026-09-29)

Behind the flag, `/golf/dashboard/stats` renders Clubhouse Stats (`src/clubhouse/routes/stats.tsx`): team stats for
coaches, `?player=<id>` profiles for coaches (team members only), and the player's own profile for players (`?player`
ignored). Windows: `?window=last10|season|qualifiers`; Last N counts 5, 10 (default) or 20 rounds (`?last=5|20`, read only with
`last10`; "vs previous N" compares the N rounds before). Every Last N reads the same rolling year (`lastTenFloor`, Q-122), so Last 20 and its
previous 20 count only the rounds of the last twelve months: a player with fewer than 23 there has no "vs previous 20". Clubhouse putt bands are cut from `lib/golf/putt-make.ts`. Shot-level detail comes from `getDetailedStats` behind its
existing access gate; D1 benchmarks from `golf_pga_standards.div1_avg_value` (LPGA for a women's team, PGA fallback).
Checklists: `docs/clubhouse/screens/stats-team.md`, `stats-player.md`.

`?tab=overview|game|rounds|dev` opens that profile tab, for coaches and players (D-53); any other value, or none,
opens Overview. It is read once on load (`StatsPlayer({ initialTab })`, passed through
`ClubhouseStatsRoute({ tab })`), and switching tabs afterwards doesn't rewrite the URL. Roster's phone profile links
"All N" to `?player=<id>&window=season&tab=rounds`. The season window counts the same countable 18-hole season rounds
as Roster's `rounds`, so the Rounds tab's count matches the N on the link. Tests: `src/clubhouse/__tests__/stats-player.test.tsx`
› "Stats player · opened from a link" (commit 041ef83ee).

## Clubhouse season, time and change rules (lanes C and S2, October 24)

- The season starts on 1 August in the team's own zone (`golf_team_settings.timezone`, `loadTeamZone`; owner decision 9),
  not the server's or New York's: Team and player Stats, Coach and Player Home, Roster, the team's Rounds and CoachHelm's
  track record all turn it there (`seasonStartDate(now, tz)`; the track record asks from midnight in that zone,
  `seasonStartInstant`). The class year turns with it (`classYearLabel(grad, now, tz)`). The SQL readers that use
  `CURRENT_DATE` stay held (C10).
- Dated charts space points by real time (`ui/charts/Line` `at`, `slotPositions`; the round trends, the phone team trend
  and the desktop week chart), but every point keeps a slot of its own: no gap is narrower than half the even one
  (`MIN_SLOT_GAP`), so two rounds on one day are two points the pointer can reach. Every Line, round trend and leg bar
  chart carries its figures as a visually hidden table after its summary (`ChartTable`, AX-17).
- A change word or tone (Improving, Slipping, a green or amber change) is shown only past its standard error: Game
  detail's "Against the one before" (`windowCompare` rows carry `se`), the Deep dive's theme trend (each leg at its own
  within-player spread, `POOLED_LEG_SD`, not the total's or the engine's fixed 0.15), CoachHelm's Momentum word, and the
  phone trend's words; otherwise "No clear change".
- The card at the top of Stats (row 70, `data/stats-insight.ts`, `screens/stats/StatsInsight.tsx`), team and player,
  phone and desktop: the one or two changes that pass that rule, clearest first, each signed and toned as the page tones
  it; "No clear change" when none does; no card with nothing to compare. Team reads the figures' changes, a player's
  strokes gained and the window-against-window rows.
- A toned figure carries a sign or a word (`src/clubhouse/__tests__/_tone-sign.ts`, row 48).
- Player Home's fairways, greens and scrambling, and Coach Home's team greens, hold to the rate floors (two rounds with a
  chance for fairways and greens, ten chances for scrambling); under them the stat says what it needs.

## Clubhouse interaction preferences, October 6

Desktop Game detail section jumps use the canonical Clubhouse reduced-motion
hook, including live Animations off/on updates, rather than only the OS query.
The phone section selection and preserved session state are unchanged. The
premium composition audit is recorded in `docs/clubhouse/PREMIUM_AUDIT.md`.

## Clubhouse team figures drawn, October 7

Each Team stats figure (`ChFigure.gauge`, drawn by `FigureGauge` in
`src/clubhouse/screens/stats/charts.tsx`) is drawn against a reference the data
gives, never an invented benchmark:

- strokes gained from the Tour's zero;
- the scoring average from par (`score_to_par` per 18 holes, over the same
  rounds as the average);
- greens on a 0–100 track with the Tour's `gir_pct` mark, which is drawn only
  when the team's tour is known (CH-4210);
- scrambling on a 0–100 track with no mark;
- putts against two on every green (36);
- birdies as holes out of 18.

A figure with no value draws no gauge. Tests: `strokes-gained.test.tsx` › "every
team figure is drawn against a real reference", and `stats-total-only.test.tsx`
› Season.

## Phone Stats redesign (flag off)

`clubhouse_stats_redesign_v1` is off in every environment. It turns on summary
cards and pushed details for My stats and Team Stats, and player Home's Your game
card. With it off, today's screens render. It has no migration.
