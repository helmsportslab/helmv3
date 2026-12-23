import 'server-only';
import { readTeamForRequest, readTeamStaffForRequest } from '@/lib/golf/dashboard-request-cache';
import { createClient } from '@/lib/supabase/server';
import { getDetailedStats } from '@/app/golf/actions/stats-data';
import type { GolfStats } from '@/lib/utils/golf-stats-calculator-shots';
import type { MetricId } from '@/lib/coachhelm/v3/metrics/registry';
import { chLogServer } from '../lib/track-server';
import { loadFocusLoops } from './focus-loop';
import type { ChFocusLoop } from './focus-loop-shape';
import type { ChSgTour } from '../lib/sg';
import { classYearLabel, countsForScoring, displayHandicap, fullName, groupByPlayer, lastTenFloor, loadSeasonRounds, loadTeamZone, MIN_SG_ROUNDS, seasonStartDate, shortDate, summarizePlayer, type ChPlayerSeason, type ChRound } from './season';
import {
  bandPutts,
  cachedPutts,
  earlierInFilter,
  filterOptions,
  loadPutts,
  loadRoundCache,
  loadSince,
  loadTourBenchmarks,
  practiceCut,
  previousInFilter,
  PUTT_BANDS_NINE,
  rate,
  rateCount,
  rateSample,
  roundsInFilter,
  seasonOnly,
  sgChange,
  teamTour,
  type ChPuttBand,
  type ChRoundCache,
  type ChSgChange,
  type ChWindow,
  sgAsCounted,
  sgPolicyAtSource,
  sgSourceFor,
  type ChSgTracked,
  loadSgRounds,
} from './stats-common';
import { sgMixOf, type ChSgMix } from './stats-sg-mix';
import { holeRounds } from './round-scope';
import { floorRate } from '../lib/stats-signal';
import { effectiveWindow, filterFor, roundKind, type ChFilter, type ChFilterOptions, type ChLast } from './stats-filter';
import { bigNumberRate, effectiveCount, perEighteen, summarizeWindow, weightedMean, windowChangeSe, withRoundRates, type ChWindowSeason } from './stats-weight';
import { figureSetOver, playerStrokesGained, roundRate } from './figure-window';
import { sgWindowOf } from './sg-window';
import type { ChSgWindow } from '../lib/sg-window-line';
import { approachBands, inStatsContext, loadApproachShots, loadHoles, loadSpray, statsActionContext, type ChApproachBand, type ChSpray } from './stats-detail';
import {
  holeSplits,
  splitByType,
  type ChHoleSplits,
  type ChSgCompare,
  type ChTypeSplit,
  openingDelta,
  perRoundSeries,
  personalBests,
  pressureGap,
  toughestHoles,
  courseKeyOf,
  triplePlusCount,
  windowCompare,
  type ChBests,
  type ChCompare,
  type ChPressure,
  type ChSeries,
  type ChToughest,
} from './stats-figures';

/** The most rounds the shot-level reads take: getDetailedStats' own bound (an explicit round list is cut to it). */
export const DETAIL_MAX_ROUNDS = 100;

/**
 * Player profile (Clubhouse Stats). Shared by coaches and players with the
 * permissions they already have:
 *   coach  - any active player on their team, with team comparisons and
 *            previous/next navigation
 *   player - only themselves (the route never takes a player id from a
 *            player), compared against the Tour only, never against teammates
 * Shot-level detail comes from getDetailedStats, which enforces the same
 * access rule server-side (the player, or a coach in the player's org).
 */

export type ChViewer = 'coach' | 'player';

/** A made-over-attempted count as a percentage; null with no attempts (never a zero for a round that had none). */
function pct(made: number | null | undefined, total: number | null | undefined): number | null {
  return typeof made === 'number' && typeof total === 'number' && total > 0 ? (made / total) * 100 : null;
}

/**
 * Every comparison row's label, with its canonical metric id (`src/lib/coachhelm/v3/metrics/registry.ts`), or null where the registry has
 * none. A row's label must be one of these (the row builders take this type), so a new row cannot reach Ask without an id decision;
 * Ask's own table (`readers.ts`, `metricIdOf`) is held to this one by `stats-row-metric-ids.test.ts`.
 */
export const STATS_ROW_METRIC = {
  'SG total': 'sg_total',
  'SG off the tee': 'sg_ott',
  'SG approach': 'sg_approach',
  'SG around green': 'sg_around_green',
  'SG putting': 'sg_putting',
  'Scoring avg': null,
  'Par 3 scoring': 'scoring_par_3',
  'Par 4 scoring': 'scoring_par_4',
  'Par 5 scoring': 'scoring_par_5',
  'Big numbers': 'big_number_rate',
  'Fairways hit': null,
  'Greens in regulation': 'gir_pct',
  'Proximity 50–125 yd': 'approach_proximity_50_125ft',
  'Proximity 125–175 yd': 'approach_proximity_125_175ft',
  'Proximity 175+ yd': 'approach_proximity_175_plus_ft',
  Scrambling: null,
  'Scrambling from the fairway': 'scrambling_pct_fairway',
  'Scrambling from the rough': 'scrambling_pct_rough',
  'Sand saves': 'scrambling_pct_sand',
  'Putts per round': null,
  '3-putts per round': null,
  'Make 3–5 ft': 'putts_made_3_5ft_pct',
  'Make 5–10 ft': 'putts_made_5_10ft_pct',
  'Make 10–15 ft': 'putts_made_10_15ft_pct',
  'Make 15–25 ft': 'putts_made_15_25ft_pct',
  'Make 25+ ft': 'putts_made_25_plus_ft_pct',
  'Penalty strokes': 'penalty_rate_per_round',
  'Pressure gap': 'practice_tournament_delta',
  'Opening hole': 'opening_hole_delta',
} as const satisfies Record<string, MetricId | null>;
export type StatsRowLabel = keyof typeof STATS_ROW_METRIC;
const rowMetric = (label: StatsRowLabel): { metric?: string } => {
  const id = STATS_ROW_METRIC[label];
  return id ? { metric: id } : {};
};

const countPair =(p: { made: number; total: number } | null): { made: number; of: number } | null => (p ? { made: p.made, of: p.total } : null);

/** Strokes gained a round over two windows, as each window's summary holds it (the same figures the hero chip and the comparisons read). */
function sgCompareOf(last: ChPlayerSeason, previous: ChPlayerSeason): ChSgCompare {
  const of = (w: ChPlayerSeason) => ({ total: w.sgPerRound, tee: w.sgLegs.tee, approach: w.sgLegs.approach, around: w.sgLegs.around, putting: w.sgLegs.putting, rounds: w.sgRounds });
  return { last: of(last), previous: of(previous) };
}

export interface ChProfileRound {
  id: string;
  course: string;
  date: string;
  /** The round's date as stored (YYYY-MM-DD), for charts that space rounds by real time. */
  iso?: string;
  /** practice, qualifier or tournament (a legacy "qualifying" reads as qualifier); null where the round has no type. */
  type: 'practice' | 'qualifier' | 'tournament' | null;
  /** 9 or 18. */
  holes: number;
  score: number;
  toPar: number | null;
  gir: string | null;
  /** The round's own fairways, greens and scrambling as percentages, from the round cache; null for a round with none to count (a total only, or no attempts). */
  fairwaysPct: number | null;
  girPct: number | null;
  scramblePct: number | null;
  putts: number | null;
  sg: number | null;
  /** S3: the round's strokes gained was left out because too few holes were shot-tracked ("Tracked N of 18", as on Home). */
  sgTracked?: ChSgTracked;
  /** Off the tee, approach, around the green, putting; null where the round has none. */
  sgLegs: [number | null, number | null, number | null, number | null];
  /** The round's greens, fairways and scrambles as counts from its stats row (null: none to count), for Ask's pooled splits. Not drawn. */
  counts?: { gir: { made: number; of: number } | null; fairways: { made: number; of: number } | null; scrambling: { made: number; of: number } | null };
}

export interface ChComparison {
  label: string;
  /** The heading the row sits under in the table (Strokes gained, Scoring, Putting ...). */
  group: string;
  you: number | null;
  team: number | null;
  /** The Tour's average for the stat where golf_pga_standards has one; null draws no column value. */
  bench: number | null;
  unit: '' | '%' | ' ft';
  digits: number;
  lowerIsBetter: boolean;
  /** Strokes gained: shown with a sign, gain green and loss amber, against the Tour (there is no D1 strokes gained). */
  sg?: boolean;
  /** Shown with a sign and coloured by better or worse against its reference (the pressure gap, the opening hole). */
  signed?: boolean;
  /** What the row needs before it has a value, said under its label while it has none (CH-5318). */
  floor?: string;
  /** An early read: the value is shown muted with this tag ("Early read · 3 rounds"), under its steady floor (A7). */
  early?: string;
  /**
   * The canonical metric id (`src/lib/coachhelm/v3/metrics/registry.ts`) where the row has one; absent where it has none. Not drawn:
   * Ask names the row by it, so a figure, a goal and a visual mean the same metric.
   */
  metric?: string;
  /** What the value rests on, counted the way the value was: the attempts behind a rate, the holes, shots or rounds behind an average. Not drawn. */
  sample?: ChRowSample;
}

/** The count behind one comparison row. `made` with a rate: the value is made over `n`. `noun` names one of `n` ("bunker chances"). */
export interface ChRowSample {
  n: number;
  unit: 'rounds' | 'holes' | 'attempts' | 'shots';
  noun: string;
  made?: number;
}

/** What the profile's Game detail and Rounds tab show beyond the shot-level figures (the parity pass, PARITY.md). */
export interface ChProfileExtra {
  /** Personal bests over the window's 18-hole rounds (the best score and to par count a round posted as a total only; greens and putts do not). */
  bests: ChBests;
  /** ...and over its 9-hole rounds, listed on their own (a 9-hole score and an 18-hole score are not the same best); null when the window has none. */
  bests9: ChBests | null;
  /** How many of the window's rounds are 9 holes: the score and putt lines draw those per 18 and say so. */
  nineRounds: number;
  series: ChSeries;
  /** This window against the one before it; null for Season and Qualifiers (no earlier window by design) and when there are fewer than three earlier rounds. */
  compare: ChCompare | null;
  pressure: ChPressure;
  /** Hole 1 against holes 2 to 18; null when the hole read failed. */
  opening: { delta: number | null; rounds: number } | null;
  toughest: ChToughest | null;
  holesError: boolean;
  /** Approach proximity against the Tour in the production's three bands; null when the read failed or there are no approaches. */
  approach: ChApproachBand[] | null;
  approachError: boolean;
  spray: ChSpray | null;
  sprayError: boolean;
  /** The nine putting bands (the calculator's), each graded against the Tour where it publishes a standard; null when there are no putts or the read failed. */
  puttBandsNine: ChPuttBand[] | null;
  /** The putt read failed: the make-rate curve stops at 20 feet and says so. */
  puttsError: boolean;
  /** The window has more rounds than the shot-level reads take (the newest 100 are read). */
  truncated: boolean;
  /**
   * How many of the window's rounds have their holes scored: every hole-level figure (birdies, greens, fairways, putts, scrambling, strokes
   * gained, scoring by par, putting) reads these, not the rounds posted as a total only (Q-123). Fewer than `win.rounds` means the cards
   * say so ("Hole stats from 3 of 5 rounds"). Absent: every round has its holes.
   */
  holeRounds?: number;
  /** Holes at triple bogey or worse in the detail read's rounds (a part of double or worse); null when the hole read failed. Absent: not read. */
  triplePlus?: number | null;
  /**
   * For Ask, not drawn: strokes gained a round, total and by area, against the same previous window as `compare` (null where
   * `compare` has none); the window's rounds by kind, practice included (`splitByType`); and the hole conversions (`holeSplits`, null
   * when the hole read failed).
   */
  sgCompare?: ChSgCompare | null;
  byType?: ChTypeSplit[];
  holeSplits?: ChHoleSplits | null;
}

/** A goal CoachHelm suggests: the stat (a metric id), the target it proposes and how many days the goal would run. */
export interface ChGoalSuggestion {
  id: string;
  metric: string;
  target: number | null;
  days: number;
}

/**
 * How many focus areas (active or proposed) and goals the profile reads, newest first (stats audit 2026-12-02, P3). It was 20, which
 * a player with a long goal history could pass, dropping their oldest without a word; 100 is well past any real list. A list that
 * fills it says so (`focusAreasCapped`, `goalsCapped`).
 */
export const DEV_LIST_CAP = 100;

export interface ChPlayerProfile {
  viewer: ChViewer;
  /**
   * Roster's strokes gained for this player, the last ten counted rounds across the season start, with the rounds it reads: given only when
   * the page was opened from Roster, whose figure then stands beside this window's (REC-C20). Null when Roster shows none, or its read failed.
   */
  rosterSg?: { value: number; window: ChSgWindow } | null;
  /**
   * Of the window's rounds with strokes gained, how many were shot-tracked and how many estimated from the scorecard
   * (stats-sg-mix.ts). Null when that read failed, absent on data built elsewhere: the screen then says nothing.
   */
  sgMix?: ChSgMix | null;
  window: ChWindow;
  /** How many rounds Last N counts (read with `window: 'last10'`). */
  last: ChLast;
  /** The round filter in force (the address's), and what its sheet can list: this player's loaded rounds only. */
  filter: ChFilter;
  filterOptions: ChFilterOptions;
  id: string;
  name: string;
  firstName: string;
  classYear: string | null;
  gradYear: number | null;
  hometown: string | null;
  status: 'active' | 'inactive';
  handicap: number | null;
  season: ChPlayerSeason;
  /** Window-scoped summary: per 18 holes (a nine-hole round counts as half a round), and in whole rounds for the floors. */
  win: ChWindowSeason;
  teamAvg: number | null;
  /** A coach's view: the team's list didn't load, so the rest of the team is unknown, not empty (CH-5216). Absent on a profile built elsewhere. */
  teamError?: boolean;
  /** What the strokes gained here is measured against; null when the team's own row didn't load. */
  tour: ChSgTour;
  /** The window's strokes gained a round against the previous 10 (the hero chip). */
  sgChange: ChSgChange;
  /** Make rate by distance from the shots in the window (the team page's bands); null when there are none or the read failed. */
  puttBands: ChPuttBand[] | null;
  extra: ChProfileExtra;
  rounds: ChProfileRound[];
  comparisons: ChComparison[];
  stats: GolfStats | null;
  statsError: boolean;
  /** The round cache didn't load: fairways, greens, putts, scrambling and the standing's cache rows are missing, not empty (C-24f, CH-5213). */
  cacheError: boolean;
  /** The Tour's averages by metric id (the team's own tour). */
  bench: Record<string, number>;
  /** `loop`: the focus area's target, progress and verdict (CoachHelm chs-11), only with a prescription stamped. */
  focusAreas: Array<{ id: string; title: string; baseline: number | null; current: number | null; target: number | null; metric: string | null; status: string | null; loop?: ChFocusLoop }>;
  goals: Array<{ id: string; title: string; metric: string | null; state: string | null; current: number | null; target: number | null; baseline: number | null }>;
  /** The focus-area or goal read filled `DEV_LIST_CAP`: older rows may be missing. Absent otherwise. */
  focusAreasCapped?: true;
  goalsCapped?: true;
  /** The goals CoachHelm suggests to the player, newest first (the player's own view only; none for a coach). */
  goalSuggestions?: ChGoalSuggestion[];
  /** The suggestions read failed: they are missing, not absent. */
  goalSuggestionsError?: boolean;
  devError: boolean;
  nav: { index: number; total: number; prev: string; next: string } | null;
  roundsError: boolean;
  /** The team's primary coach by name, for the personal-best card's attesting line (P005-C2); null when unknown or unread. */
  attestingCoach?: string | null;
}

/**
 * getDetailedStats' round-level fallback (stats-data `buildFallbackDetailedStats`, after a failed or timed-out shot read):
 * it counts the rounds but scores no hole, so every hole-level figure (birdies, pars, scrambling, putting by distance,
 * proximity) reads zero. `windowRounds` is the window's rounds with their holes scored (a round posted as a total only has none to
 * read, and is not given to the shot read), so a real answer always counts some. Exported for the tests.
 */
export function isRoundLevelFallback(stats: GolfStats | null | undefined, windowRounds: number): boolean {
  if (!stats || windowRounds === 0 || !(stats.roundsPlayed > 0)) return false;
  return stats.totalEagles + stats.totalBirdies + stats.totalPars + stats.totalBogeys + stats.totalDoublePlus === 0;
}

/** The by-type row's Practice cell from the uncut window, on figures that otherwise leave practice rounds out. */
function withPracticeRow(s: GolfStats, uncut: ChRound[]): GolfStats {
  const practice = uncut.filter((r) => r.total_score != null && !countsForScoring(r));
  return { ...s, practiceScoringAvg: weightedMean(practice, (r) => r.total_score), practiceRounds: practice.length };
}

export async function loadPlayerProfile(input: {
  viewer: ChViewer;
  teamId: string;
  playerId: string;
  window: ChWindow;
  /** The round filter; omitted, it is the window alone. */
  filter?: ChFilter;
  /**
   * S6 (stats audit 2026-12-02): the player's own membership, already resolved by the route from the session (`resolveOwnStatsTeam`).
   * Given for an INACTIVE player's own page: RLS shows a player only their active memberships, so the read below would find none.
   * Omitted: the membership is read here, as before.
   */
  ownMembership?: { status: 'active' | 'inactive' };
  /** Teammates to leave out of the team's averages: CoachHelm's Ask passes those who said no to its AI. A page passes none. */
  excludePlayerIds?: readonly string[];
  /** The page was opened from Roster: read the figure Roster shows too (`rosterSg`). */
  fromRoster?: boolean;
}): Promise<ChPlayerProfile | null> {
  const f = input.filter ?? filterFor(input.window);
  // With the redesign on, the figures leave practice rounds out unless the filter asks for a type or picks rounds by hand (data/season.ts).
  // All time (span.ts) is Fairway's basis: practice in, and no round posted as a total only (Fairway's isCountableRound reads none).
  const counted = (rounds: ChRound[]) => (practiceCut(f) ? rounds.filter(countsForScoring) : f.span === 'all' ? holeRounds(rounds) : rounds);
  const supabase = await createClient();
  const now = new Date();
  const coach = input.viewer === 'coach';

  // Every read starts the moment what it needs is known, not when its siblings have answered (the profile used to be three round trips
  // deep before the heavy reads began; now they begin one round trip in):
  //   first, together: the player, their membership, the team, the team's list (a coach), the player's own rounds, what is theirs alone
  //     (focus areas, goals), and the viewer's identity and access for the shot-level actions;
  //   at once after the player's own rounds: the shot-level reads and the player's own round cache (nothing else is needed for them);
  //   as the team list answers (a coach): the teammates' rounds, then their cache, which only the comparisons read.
  const teamRead = readTeamForRequest(supabase, input.teamId);
  const playerRead = Promise.resolve(
    supabase.from('golf_players').select('id, first_name, last_name, graduation_year, hometown, state, handicap, handicap_index').eq('id', input.playerId).maybeSingle(),
  );
  // Active and inactive members are on the roster; a pending or removed row is not (the same rule as Roster).
  const memberRead = input.ownMembership && input.viewer === 'player'
    ? Promise.resolve({ data: { status: input.ownMembership.status as string }, error: null })
    : Promise.resolve(
        supabase.from('golf_team_members').select('status').eq('team_id', input.teamId).eq('player_id', input.playerId).in('status', ['active', 'inactive']).maybeSingle(),
      );
  // Coaches compare against the active team and page through it; players see only themselves.
  const teamMembersRead = coach ? Promise.resolve(supabase.from('golf_team_members').select('player_id').eq('team_id', input.teamId).eq('status', 'active')) : null;
  // The season turns on 1 August in the team's zone (owner decision 9). The rounds don't wait for the zone: they are read from the
  // earliest the season can start anywhere (UTC−12) and trimmed to the team's own start once the zone is in (below).
  const tzRead = loadTeamZone(supabase, input.teamId, 'stats');
  const wide = seasonStartDate(now, 'Etc/GMT+12');
  // Estimated strokes gained (stats-sg-mix.ts): the policy is applied to the rounds as they load, the player's and the teammates',
  // so every figure below follows it. Under today's policy this reads nothing and changes nothing.
  const withSgPolicy = <T extends { rounds: ChRound[] }>(read: PromiseLike<T>) =>
    Promise.resolve(read).then(async (res) => {
      const policy = await sgPolicyAtSource(supabase, res.rounds, 'stats');
      return { ...res, rounds: policy.rounds, sgEarly: policy.early };
    });
  const ownRoundsRead = withSgPolicy(loadSeasonRounds(supabase, [input.playerId], { surface: 'stats', since: loadSince(f, wide) }));
  // Roster's own read and figure (data/roster.ts), so the two pages print one number for the same rounds.
  const rosterSgRead = input.fromRoster
    ? loadSgRounds(supabase, [input.playerId], { surface: 'stats', since: lastTenFloor(now) }).then(
        ({ rounds, error }) => {
          const value = error ? null : playerStrokesGained(rounds).total;
          const window = value == null ? null : sgWindowOf(rounds);
          return value != null && window ? { value, window } : null;
        },
        (err: unknown) => {
          chLogServer('stats', 'rosterSg', err);
          return null;
        },
      )
    : null;
  // The personal-best card's attesting coach (P005-C2): the team's primary coach on staff. A failed read only drops the line.
  const coachRead = attestingCoachName(supabase, input.teamId);
  const focusRead = Promise.resolve(
    supabase
      .from('golf_player_focus_areas')
      .select('id, title, baseline_value, current_value, target_value, target_metric, status')
      .eq('player_id', input.playerId)
      .in('status', ['active', 'proposed'])
      .order('created_at', { ascending: false })
      .limit(DEV_LIST_CAP),
  );
  const goalsRead = Promise.resolve(
    supabase
      .from('golf_goals')
      .select('id, title, metric_id, state, current_value, target_value, baseline_value')
      .eq('player_id', input.playerId)
      .order('created_at', { ascending: false })
      .limit(DEV_LIST_CAP),
  );
  // The player's pending suggested goals (par-19), their own view only; the table's policy shows a coach none.
  const suggestionsRead = coach
    ? null
    : Promise.resolve(
        supabase
          .from('golf_goal_suggestions')
          .select('id, metric_id, suggested_target_value, suggested_window_days')
          .eq('player_id', input.playerId)
          .eq('state', 'pending')
          .gt('expires_at', now.toISOString())
          .order('suggested_at', { ascending: false })
          .limit(3),
      );
  // CH-5208: without the team's row its tour is unknown, so no benchmark is claimed (a women's team is never graded against the men's).
  // An unreadable team row (an inactive player's own page: RLS shows a player active teams only) is no tour either, never the men's by default.
  const benchRead = teamRead.then((t) => (t.error || !t.data ? null : loadTourBenchmarks(supabase, teamTour(t.data), 'stats')));
  const sharedContext = statsActionContext(supabase, input.playerId);
  // The team's ids, the player first, then the list's order. A list that didn't load leaves the player alone, flagged: the rest of the
  // team is unknown, not empty (CH-5216).
  const teamIdsRead = (teamMembersRead ?? Promise.resolve(null)).then((res) => {
    if (!res) return { ids: [input.playerId], error: false };
    if (res.error) chLogServer('stats', 'teamMembers', res.error, 'teams');
    return { ids: [...new Set([input.playerId, ...(res.data ?? []).map((m) => m.player_id).filter((id) => !input.excludePlayerIds?.includes(id))])], error: !!res.error };
  });
  const othersRoundsRead = withSgPolicy(
    teamIdsRead.then(({ ids }) => {
      const others = ids.filter((id) => id !== input.playerId);
      return others.length ? loadSeasonRounds(supabase, others, { surface: 'stats', since: loadSince(f, wide) }) : { rounds: [] as ChRound[], error: false };
    }),
  );
  // The teammates' cache rows: the window's rounds of every other player on the team (the comparisons' team column).
  const othersCacheRead = Promise.all([teamIdsRead, othersRoundsRead, tzRead]).then(([{ ids }, others, tz]) => {
    if (!coach || others.error) return { byRound: new Map<string, ChRoundCache>(), error: false };
    const grouped = groupByPlayer(others.rounds);
    const teamHole = holeRounds(ids.filter((id) => id !== input.playerId).flatMap((id) => roundsInFilter(grouped.get(id) ?? [], f, seasonStartDate(now, tz))));
    return loadRoundCache(supabase, teamHole.map((r) => r.id), 'stats');
  });

  // These are awaited a little later; a rejection in the meantime is theirs to raise there, not an unhandled one here.
  for (const pending of [tzRead, ownRoundsRead, othersRoundsRead, othersCacheRead, benchRead, focusRead, goalsRead, sharedContext]) pending.catch(() => undefined);
  suggestionsRead?.catch(() => undefined);

  const [teamRes, playerRes, memberRes, tz] = await Promise.all([teamRead, playerRead, memberRead, tzRead]);
  const start = seasonStartDate(now, tz);
  // What a read from the team's own start would have returned: the wide read less the days before it.
  const since = loadSince(f, start, tz);
  const trim = <T extends { rounds: ChRound[] }>(res: T): T => (since ? { ...res, rounds: res.rounds.filter((r) => r.round_date.slice(0, 10) >= since) } : res);
  if (playerRes.error) chLogServer('stats', 'player', playerRes.error);
  if (teamRes.error) chLogServer('stats', 'team', teamRes.error, 'teams');
  if (memberRes.error) chLogServer('stats', 'membership', memberRes.error, 'teams');
  // A read that failed says nothing about the roster: the route error view offers Try again, never "not on your team" (CH-5306).
  if (playerRes.error || memberRes.error) throw new Error('Clubhouse: the player profile read failed');
  const p = playerRes.data;
  // Not on this team (or not readable): the page shows not-found, never another team's player.
  if (!p || !memberRes.data) return null;

  // CH-5208 again: the tour is the team’s. A team row that did not come back is no tour, never the men’s default (as benchRead).
  const tour = teamRes.error || !teamRes.data ? null : teamTour(teamRes.data);
  const [ownRead, { ids: teamIds, error: teamError }] = await Promise.all([ownRoundsRead, teamIdsRead]);
  const ownRes = trim(ownRead);

  // The heavy reads need only the player's own rounds (the window's ids), so they start now; the teammates' rounds, the Tour's
  // averages and the player's focus areas and goals are still on their way and are awaited after.
  const ownByPlayer = groupByPlayer(ownRes.rounds);
  const ownWin = roundsInFilter(counted(ownByPlayer.get(input.playerId) ?? []), f, start);
  const ownHole = holeRounds(ownWin);
  // The window before this one, for My stats' compare card: its greens, fairways and putts read the same stats rows (DF-P-01).
  const ownPrevHole = holeRounds(previousInFilter(counted(ownByPlayer.get(input.playerId) ?? []), f, start) ?? []);
  // Ask's split by kind of round sets practice beside tournament play, so its rows are the uncut window's (practice included).
  const ownUncutHole = holeRounds(roundsInFilter(ownByPlayer.get(input.playerId) ?? [], f, start));
  // Every shot-level figure counts exactly the window's own rounds with their holes (the ones the Rounds table lists, of the lengths the filter chose),
  // newest 100 at most: the detail read is given these ids instead of a date preset, which would count a different set.
  const scopeIds = ownHole.slice(0, DETAIL_MAX_ROUNDS).map((r) => r.id);
  const [detailRead, cacheOwnRead, puttsRead, holesRead, approachRead, sprayReadRaw, sgSourceRead] = await Promise.all([
    scopeIds.length
      ? inStatsContext(sharedContext, () => getDetailedStats(input.playerId, scopeIds)).then(
          (s) => ({ stats: s, error: false }),
          (e: unknown) => {
            chLogServer('stats', 'detailedStats', e, 'stats_analytics');
            return { stats: null, error: true };
          },
        )
      : Promise.resolve({ stats: null, error: false }),
    loadRoundCache(supabase, [...new Set([...ownHole, ...ownPrevHole, ...ownUncutHole].map((r) => r.id))], 'stats'),
    // The same shot-level bands as Team stats, so the make-rate curve reaches 25+ feet with exact counts.
    loadPutts(supabase, scopeIds),
    loadHoles(supabase, scopeIds),
    loadApproachShots(supabase, scopeIds),
    scopeIds.length ? inStatsContext(sharedContext, () => loadSpray(input.playerId, scopeIds)) : Promise.resolve({ spray: null, error: false }),
    // Which of the window's rounds were shot-tracked and which estimated from the scorecard: two rows a round at most.
    sgSourceFor(supabase, ownRes.sgEarly, ownHole, 'stats'),
  ]);
  const [othersRead, cacheOthers, benchRes, focusRes, goalsRes, suggestionsRes] = await Promise.all([othersRoundsRead, othersCacheRead, benchRead, focusRead, goalsRead, suggestionsRead]);
  const othersRes = trim(othersRead);
  const bench = benchRes ?? new Map<string, number>();
  if (focusRes.error) chLogServer('stats', 'focusAreas', focusRes.error, 'development');
  if (goalsRes.error) chLogServer('stats', 'goals', goalsRes.error, 'development');
  // CoachHelm chs-11: each focus area's prescription and verdict loop.
  const loops = await loadFocusLoops(
    supabase,
    input.playerId,
    (focusRes.data ?? []).filter((f) => f.status === 'active').map((f) => f.id),
    input.viewer === 'coach' ? { role: 'coach', first: p.first_name || fullName(p) } : { role: 'player' },
  );
  if (suggestionsRes?.error) chLogServer('stats', 'goalSuggestions', suggestionsRes.error, 'development');
  // One failed rounds read (the player's or a teammate's) is a failed read: no rounds, flagged, and nothing read for them, as one combined
  // read always was. (A round is one row: a round both reads returned is counted once.)
  const roundsFailed = ownRes.error || othersRes.error;
  const seasonRes = { rounds: roundsFailed ? [] : [...new Map([...ownRes.rounds, ...othersRes.rounds].map((r) => [r.id, r])).values()], error: roundsFailed };
  const detail = roundsFailed ? { stats: null, error: false } : detailRead;
  const cacheOwn = roundsFailed ? { byRound: new Map<string, ChRoundCache>(), error: false } : cacheOwnRead;
  const putts = roundsFailed ? { rows: [], error: false } : puttsRead;
  const holes = roundsFailed ? { rows: [], error: false } : holesRead;
  const approachShots = roundsFailed ? { rows: [], error: false } : approachRead;
  const sprayRead = roundsFailed ? { spray: null, error: false } : sprayReadRaw;

  const byPlayer = groupByPlayer(seasonRes.rounds);
  const allMine = byPlayer.get(input.playerId) ?? [];
  const mine = counted(allMine);
  const winRounds = roundsInFilter(mine, f, start);
  // A custom range, and Last 10, can read rounds from before the season: the season's own figures count this season only.
  // The "This season" block and the Next/Previous order stay the season's own on All time (practice out): only the window's figures change basis.
  const seasonBasis = (rounds: ChRound[]) => (f.span === 'all' ? rounds.filter(countsForScoring) : counted(rounds));
  const season = summarizePlayer(seasonOnly(seasonBasis(allMine), start));
  const win = summarizeWindow(winRounds);
  // Q-123: a round posted as a total only is a score and nothing else. Every hole-level figure reads the window's rounds with their holes.
  const holeWin = holeRounds(winRounds);

  // The rest of the team's rounds in the same window, for coach comparisons only (scores: all of them; hole-level: those with their
  // holes). DF-C-17 (owner, 16 Nov: take the recommendation): the player is left out, so the line is "Rest of team", never an
  // average that includes the player it is set against.
  const teamWin = coach ? teamIds.filter((id) => id !== input.playerId).flatMap((id) => roundsInFilter(counted(byPlayer.get(id) ?? []), f, start)) : [];
  const teamHole = holeRounds(teamWin);
  // The player's own cache rows and the teammates' (the comparisons' team column), one lookup as before.
  const cache = { byRound: new Map([...cacheOwn.byRound, ...cacheOthers.byRound]), error: cacheOwn.error || cacheOthers.error };
  const rows = (ids: string[]) => ids.map((id) => cache.byRound.get(id)).filter((x): x is ChRoundCache => !!x);
  const mineCache = rows(holeWin.map((r) => r.id));
  const teamCache = rows(teamHole.map((r) => r.id));
  const teamAvg = input.viewer === 'coach' ? weightedMean(teamWin, (r) => r.total_score) : null;
  // Per-round figures are per 18 holes (a nine-hole round is half a round); the rates pool the holes and shots.
  const cacheNum = (r: ChRound, key: keyof ChRoundCache): number | null => {
    const v = cache.byRound.get(r.id)?.[key];
    return typeof v === 'number' ? v : null;
  };
  const t = input.viewer === 'coach';

  // CH-5208: without Tour benchmarks the Tour column reads "—"; nothing is compared with a benchmark it doesn't have.
  // Strokes gained against the Tour (its benchmark is zero by definition), with the team's pooled mean for a coach; a player is never compared with teammates.
  // A4, as the Team page: only teammates with three whole rounds with strokes gained count, so this column reads the
  // Team page's "Team SG per round" (audit 2026-10-31: one player's first round or two swung it here but not there).
  const sgTeam = (() => {
    const by = new Map<string, ChRound[]>();
    for (const r of teamHole) by.set(r.player_id, [...(by.get(r.player_id) ?? []), r]);
    const ready = new Set([...by].filter(([, rs]) => effectiveCount(rs, (r) => r.strokes_gained_total) >= MIN_SG_ROUNDS).map(([id]) => id));
    return teamHole.filter((r) => ready.has(r.player_id));
  })();
  const sgPool = (pick: (r: ChRound) => number | null) => (effectiveCount(sgTeam, pick) >= MIN_SG_ROUNDS ? weightedMean(sgTeam, pick) : null);
  const sgRow = (label: StatsRowLabel, you: number | null, pick: (r: ChRound) => number | null): ChComparison => ({
    label,
    group: 'Strokes gained',
    you,
    team: t ? sgPool(pick) : null,
    bench: null,
    unit: '',
    digits: 1,
    lowerIsBetter: false,
    sg: true,
    ...rowMetric(label),
    sample: { n: holeWin.filter((r) => pick(r) != null).length, unit: 'rounds', noun: 'rounds' },
  });

  // getDetailedStats answers a failed read with zeroed stats. Rounds in the
  // window with their holes and no rounds in the detail means the detail read failed; so does its
  // round-level fallback (C-14: a timed-out shot read), which counts the rounds but
  // scores no hole, though every round given to it has its holes. A window of totals only gave it
  // no round (nothing to read, not a failure): Game detail says there are no shot-by-shot rounds (CH-5301).
  const detailFallback = isRoundLevelFallback(detail.stats, holeWin.length);
  const detailFailed = detail.error || (holeWin.length > 0 && (detail.stats?.roundsPlayed ?? 0) === 0) || detailFallback;
  if (detailFailed && !detail.error) chLogServer('stats', detailFallback ? 'detailedStatsFallback' : 'detailedStatsEmpty', `no detail for ${holeWin.length} rounds`, 'stats_analytics');
  // The calculator's per-round counts and scoring average are not per 18 when a nine-hole round is in the window, and its scoring leaves out
  // a round posted as a total only: restated (stats-weight).
  const perRoundStats = detailFailed || !detail.stats ? null : perEighteen(detail.stats, winRounds);
  // GameMore's by-type row compares practice with tournament play, so its Practice cell keeps the uncut window on purpose.
  const practiceRow = perRoundStats && practiceCut(f) ? withPracticeRow(perRoundStats, roundsInFilter(allMine, f, start)) : perRoundStats;
  // DF-C-02: the rates every layout prints (desktop comparisons, phone tiles, Game detail) are the round stats rows', one source.
  const s = practiceRow ? withRoundRates(practiceRow, figureSetOver(winRounds, cacheOwn.byRound)) : null;

  // Strokes gained against the previous 10 matching rounds; only the newest-ten cut has one (not a range, not picked rounds).
  const prevList = previousInFilter(mine, f, start);
  // The change is painted only when it clears its standard error, from both windows' per-18 rounds with strokes gained (Q4).
  const sgOf = (r: ChRound) => r.strokes_gained_total;
  const sgSe = prevList ? windowChangeSe(holeWin, holeRounds(prevList), sgOf, 'sg') : null;
  const sgDelta = sgChange(win.sgPerRound, prevList ? summarizeWindow(prevList).sgPerRound : null, effectiveWindow(f), earlierInFilter(mine, f, start), sgSe, f.last);
  const puttBands = putts.error || !putts.rows.length ? null : bandPutts(putts.rows, bench);
  const puttBandsNine = putts.error || !putts.rows.length ? null : bandPutts(putts.rows, bench, PUTT_BANDS_NINE);
  const approach = approachShots.error || !approachShots.rows.length ? null : approachBands(approachShots.rows, bench);
  // The pressure gap sets practice against tournament play, so it keeps the uncut window on purpose.
  const pressure = pressureGap(roundsInFilter(allMine, f, start));
  const opening = holes.error ? null : openingDelta(holes.rows);
  // Toughest holes rank each course's own holes: a hole number is a different hole at each course.
  const courseByRound = new Map(allMine.map((r) => [r.id, courseKeyOf(r)]));
  const toughest = holes.error ? null : toughestHoles(holes.rows, (id) => courseByRound.get(id) ?? null);

  // Standing, in the window: the same metrics production grades against the Tour (and, for a coach, against the team where the window's own
  // round cache has the figure). A figure with no sample or no Tour value is null, never a zero.
  const teamRate = (made: keyof ChRoundCache, total: keyof ChRoundCache) => (t ? rate(teamCache, made, total) : null);
  const per = (rs: ChRound[], key: keyof ChRoundCache) => weightedMean(rs, (r) => cacheNum(r, key));
  const teamPer = (key: keyof ChRoundCache) => (t ? per(teamHole, key) : null);
  // Putts and three-putts a round over the rounds with putts recorded (cachedPutts), as the calculator and the Fairway pages count them.
  const perPutts = (rs: ChRound[], key: 'total_putts' | 'three_putts') => weightedMean(rs, (r) => cachedPutts(cache.byRound.get(r.id), key));
  const teamPerPutts = (key: 'total_putts' | 'three_putts') => (t ? perPutts(teamHole, key) : null);
  const bigNumbersPct = (rs: ChRound[]) =>
    bigNumberRate(
      rs.flatMap((r) => {
        const c = cache.byRound.get(r.id);
        return c ? [{ holes_played: r.holes_played, doubles: c.double_bogeys, triples: c.triple_plus }] : [];
      }),
    );
  const parAvg = (p: 3 | 4 | 5) => {
    const d = s?.scoringByPar?.[`par${p}` as const];
    return d && d.total > 0 && d.avgToPar != null ? p + d.avgToPar : null;
  };
  const band = (label: string) => puttBands?.find((b) => b.label === label);
  const makeRate = (label: string) => {
    const b = band(label);
    return b && b.attempts >= 10 ? (b.made / b.attempts) * 100 : null;
  };
  // A band's Tour rate at the distances its putts were from (SC-08, bandPutts); with no putts read, the row's own value.
  const bandBench = (label: string) => band(label)?.bench ?? undefined;
  const prox = (label: string) => approach?.find((b) => b.label === label)?.value ?? null;
  const row = (
    group: string,
    label: StatsRowLabel,
    you: number | null,
    team: number | null,
    benchMetric: string | null,
    unit: ChComparison['unit'],
    digits: number,
    lowerIsBetter: boolean,
    opts: { signed?: boolean; floor?: string; early?: string; bench?: number | null; sample?: ChRowSample | null } = {},
  ): ChComparison => ({
    label,
    group,
    you,
    team,
    bench: opts.bench !== undefined ? opts.bench : benchMetric ? (bench.get(benchMetric) ?? null) : null,
    unit,
    digits,
    lowerIsBetter,
    ...(opts.signed ? { signed: true } : {}),
    ...(opts.floor ? { floor: opts.floor } : {}),
    ...(opts.early ? { early: opts.early } : {}),
    ...rowMetric(label),
    ...(opts.sample ? { sample: opts.sample } : {}),
  });
  // The counts behind a rate, over the same rows the rate pools (made over chances, never a mean of percentages).
  const countOf = (rs: ChRoundCache[], made: keyof ChRoundCache, total: keyof ChRoundCache, unit: ChRowSample['unit'], noun: string): ChRowSample => rateCount(rs, made, total, unit, noun);
  const roundsWith = (rs: ChRound[], pick: (r: ChRound) => number | null): ChRowSample => ({ n: rs.filter((r) => pick(r) != null).length, unit: 'rounds', noun: 'rounds' });
  const bigNumberSample = (): ChRowSample => {
    let big = 0;
    let n = 0;
    for (const r of holeWin) {
      const c = cache.byRound.get(r.id);
      if (!c || c.double_bogeys == null || c.triple_plus == null) continue;
      big += c.double_bogeys + c.triple_plus;
      n += r.holes_played ?? 18;
    }
    return { n, made: big, unit: 'holes', noun: 'holes' };
  };
  const parSample = (p: 3 | 4 | 5): ChRowSample | null => {
    const d = s?.scoringByPar?.[`par${p}` as const];
    return d ? { n: d.total, unit: 'holes', noun: `par ${p} holes` } : null;
  };
  const bandSample = (label: string): ChRowSample | null => {
    const b = band(label);
    return b ? { n: b.attempts, made: b.made, unit: 'attempts', noun: 'putts' } : null;
  };
  const proxSample = (label: string): ChRowSample | null => {
    const b = approach?.find((x) => x.label === label);
    return b ? { n: b.shots, unit: 'shots', noun: 'approaches' } : null;
  };
  const lieSample = (made: number | undefined, of: number | undefined): ChRowSample | null => (s && typeof of === 'number' ? { n: of, made: made ?? 0, unit: 'attempts', noun: 'scramble chances' } : null);
  // Fairways and greens need two rounds with a chance at them, scrambling and sand saves ten chances (FLOORS, A7).
  const floored = (kind: 'fraction' | 'scramble', made: keyof ChRoundCache, total: keyof ChRoundCache) => {
    const f = floorRate(kind, rateSample(mineCache, total, kind === 'fraction' ? 'round' : 'chance'), rate(mineCache, made, total));
    return { value: f.value, opts: { floor: f.needs, early: f.early } };
  };
  const fw = floored('fraction', 'fairways_hit', 'fairways_total');
  const gir = floored('fraction', 'greens_hit', 'greens_total');
  const scr = floored('scramble', 'scrambles_converted', 'scramble_attempts');
  const sand = floored('scramble', 'sand_saves', 'sand_attempts');
  const PROX_FLOOR = 'Needs 10 approaches from the range.';
  const BAND_FLOOR = 'Needs 10 putts in the band.';
  const comparisons: ChComparison[] = [
    sgRow('SG total', win.sgPerRound, (r) => r.strokes_gained_total),
    sgRow('SG off the tee', win.sgLegs.tee, (r) => r.strokes_gained_tee),
    sgRow('SG approach', win.sgLegs.approach, (r) => r.strokes_gained_approach),
    sgRow('SG around green', win.sgLegs.around, (r) => r.strokes_gained_around_green),
    sgRow('SG putting', win.sgLegs.putting, (r) => r.strokes_gained_putting),
    row('Scoring', 'Scoring avg', win.avg, teamAvg, null, '', 1, true, { sample: roundsWith(winRounds, (r) => r.total_score) }),
    row('Scoring', 'Par 3 scoring', parAvg(3), null, 'scoring_par_3', '', 2, true, { sample: parSample(3) }),
    row('Scoring', 'Par 4 scoring', parAvg(4), null, 'scoring_par_4', '', 2, true, { sample: parSample(4) }),
    row('Scoring', 'Par 5 scoring', parAvg(5), null, 'scoring_par_5', '', 2, true, { sample: parSample(5) }),
    row('Scoring', 'Big numbers', bigNumbersPct(holeWin), t ? bigNumbersPct(teamHole) : null, 'big_number_rate', '%', 1, true, { sample: bigNumberSample() }),
    row('Driving', 'Fairways hit', fw.value, teamRate('fairways_hit', 'fairways_total'), null, '%', 0, false, { ...fw.opts, sample: countOf(mineCache, 'fairways_hit', 'fairways_total', 'attempts', 'fairways') }),
    row('Approach', 'Greens in regulation', gir.value, teamRate('greens_hit', 'greens_total'), 'gir_pct', '%', 0, false, { ...gir.opts, sample: countOf(mineCache, 'greens_hit', 'greens_total', 'holes', 'greens') }),
    row('Approach', 'Proximity 50–125 yd', prox('50-125 yd'), null, 'approach_proximity_50_125ft', ' ft', 0, true, { floor: PROX_FLOOR, sample: proxSample('50-125 yd') }),
    row('Approach', 'Proximity 125–175 yd', prox('125-175 yd'), null, 'approach_proximity_125_175ft', ' ft', 0, true, { floor: PROX_FLOOR, sample: proxSample('125-175 yd') }),
    row('Approach', 'Proximity 175+ yd', prox('175+ yd'), null, 'approach_proximity_175_plus_ft', ' ft', 0, true, { floor: PROX_FLOOR, sample: proxSample('175+ yd') }),
    row('Short game', 'Scrambling', scr.value, teamRate('scrambles_converted', 'scramble_attempts'), null, '%', 0, false, { ...scr.opts, sample: countOf(mineCache, 'scrambles_converted', 'scramble_attempts', 'attempts', 'scramble chances') }),
    row('Short game', 'Scrambling from the fairway', s?.scramblingPctFairway ?? null, null, 'scrambling_pct_fairway', '%', 0, false, { sample: lieSample(s?.scrambleFairwayMade, s?.scrambleFairwayAttempts) }),
    row('Short game', 'Scrambling from the rough', s?.scramblingPctRough ?? null, null, 'scrambling_pct_rough', '%', 0, false, { sample: lieSample(s?.scrambleRoughMade, s?.scrambleRoughAttempts) }),
    row('Short game', 'Sand saves', sand.value, teamRate('sand_saves', 'sand_attempts'), 'scrambling_pct_sand', '%', 0, false, { ...sand.opts, sample: countOf(mineCache, 'sand_saves', 'sand_attempts', 'attempts', 'bunker chances') }),
    row('Putting', 'Putts per round', perPutts(holeWin, 'total_putts'), teamPerPutts('total_putts'), null, '', 1, true, { sample: roundsWith(holeWin, (r) => cachedPutts(cache.byRound.get(r.id), 'total_putts')) }),
    row('Putting', '3-putts per round', perPutts(holeWin, 'three_putts'), teamPerPutts('three_putts'), null, '', 2, true, { sample: roundsWith(holeWin, (r) => cachedPutts(cache.byRound.get(r.id), 'three_putts')) }),
    row('Putting', 'Make 3–5 ft', makeRate('3–5 ft'), null, 'putts_made_3_5ft_pct', '%', 0, false, { floor: BAND_FLOOR, bench: bandBench('3–5 ft'), sample: bandSample('3–5 ft') }),
    row('Putting', 'Make 5–10 ft', makeRate('5–10 ft'), null, 'putts_made_5_10ft_pct', '%', 0, false, { floor: BAND_FLOOR, bench: bandBench('5–10 ft'), sample: bandSample('5–10 ft') }),
    row('Putting', 'Make 10–15 ft', makeRate('10–15 ft'), null, 'putts_made_10_15ft_pct', '%', 0, false, { floor: BAND_FLOOR, bench: bandBench('10–15 ft'), sample: bandSample('10–15 ft') }),
    row('Putting', 'Make 15–25 ft', makeRate('15–25 ft'), null, 'putts_made_15_25ft_pct', '%', 0, false, { floor: BAND_FLOOR, bench: bandBench('15–25 ft'), sample: bandSample('15–25 ft') }),
    row('Putting', 'Make 25+ ft', makeRate('25+ ft'), null, 'putts_made_25_plus_ft_pct', '%', 0, false, { floor: BAND_FLOOR, bench: bandBench('25+ ft'), sample: bandSample('25+ ft') }),
    row('Course management', 'Penalty strokes', per(holeWin, 'penalty_strokes'), teamPer('penalty_strokes'), 'penalty_rate_per_round', '', 1, true, { sample: roundsWith(holeWin, (r) => cacheNum(r, 'penalty_strokes')) }),
    row('Pressure', 'Pressure gap', pressure.gap, null, 'practice_tournament_delta', '', 1, true, { signed: true, floor: 'Needs 3 tournament or qualifier rounds and 3 practice rounds.', sample: { n: pressure.pressureRounds + pressure.practiceRounds, unit: 'rounds', noun: 'rounds' } }),
    row('Pressure', 'Opening hole', opening?.delta ?? null, null, 'opening_hole_delta', '', 1, true, { signed: true, floor: 'Needs 5 rounds scored hole by hole.', sample: opening ? { n: opening.rounds, unit: 'rounds', noun: 'rounds scored hole by hole' } : null }),
  ];

  let nav: ChPlayerProfile['nav'] = null;
  if (input.viewer === 'coach') {
    const order = teamIds
      .map((id) => ({ id, avg: summarizePlayer(seasonOnly(seasonBasis(byPlayer.get(id) ?? []), start)).avg }))
      // The same order whichever player is open: ties (and every player with no average yet) break on the id, so Next
      // walks the whole team instead of bouncing between the viewed player and a tie (audit 2026-10-31).
      .sort((a, b) => (a.avg ?? 999) - (b.avg ?? 999) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const i = order.findIndex((o) => o.id === input.playerId);
    if (order.length > 1 && i >= 0) {
      nav = {
        index: i + 1,
        total: order.length,
        prev: order[(i - 1 + order.length) % order.length]!.id,
        next: order[(i + 1) % order.length]!.id,
      };
    }
  }

  const attestingCoach = await coachRead;
  return {
    attestingCoach,
    viewer: input.viewer,
    ...(rosterSgRead ? { rosterSg: await rosterSgRead } : {}),
    sgMix: roundsFailed ? null : sgMixOf(ownHole, sgSourceRead),
    window: f.window,
    last: f.last,
    filter: f,
    filterOptions: filterOptions(allMine, undefined, start),
    id: p.id,
    name: fullName(p),
    firstName: p.first_name || fullName(p),
    classYear: classYearLabel(p.graduation_year, now, tz),
    gradYear: p.graduation_year,
    hometown: [p.hometown, p.state].filter(Boolean).join(', ') || null,
    status: memberRes.data.status === 'inactive' ? 'inactive' : 'active',
    handicap: displayHandicap(p),
    season,
    win,
    teamAvg,
    teamError,
    tour,
    sgChange: sgDelta,
    puttBands,
    extra: {
      // An 18-hole score and a 9-hole score are not the same best: each length is listed on its own.
      bests: personalBests(winRounds.filter((r) => (r.holes_played ?? 18) === 18), cacheOwn.byRound),
      bests9: winRounds.some((r) => r.holes_played === 9) ? personalBests(winRounds.filter((r) => r.holes_played === 9), cacheOwn.byRound) : null,
      nineRounds: winRounds.filter((r) => r.holes_played === 9).length,
      series: perRoundSeries(winRounds, cacheOwn.byRound),
      compare: windowCompare(winRounds, prevList, cacheOwn.byRound),
      sgCompare: prevList ? sgCompareOf(win, summarizeWindow(prevList)) : null,
      byType: splitByType(roundsInFilter(allMine, f, start), cacheOwn.byRound),
      holeSplits: holes.error ? null : holeSplits(holes.rows),
      pressure,
      opening,
      toughest,
      holesError: holes.error,
      approach,
      approachError: approachShots.error,
      spray: sprayRead.spray,
      sprayError: sprayRead.error,
      puttBandsNine,
      puttsError: putts.error,
      truncated: holeWin.length > DETAIL_MAX_ROUNDS,
      holeRounds: holeWin.length,
      triplePlus: holes.error ? null : triplePlusCount(holes.rows),
    },
    // A round whose strokes gained the coverage policy dropped carries how many holes were tracked (sgAsCounted, as Home's cards).
    rounds: sgAsCounted(winRounds.map((r): ChProfileRound => {
      const c = cache.byRound.get(r.id);
      // A round posted as a total only has no greens or putts to show, whatever its row holds (Q-123).
      const total = !!r.total_only;
      return {
        id: r.id,
        course: r.course_name ?? 'Course not recorded',
        date: shortDate(r.round_date),
        iso: r.round_date.slice(0, 10),
        type: roundKind(r.round_type),
        holes: r.holes_played ?? 18,
        score: r.total_score as number,
        toPar: r.score_to_par,
        gir: total ? null : c?.greens_total ? `${c.greens_hit ?? 0}/${c.greens_total}` : r.total_gir != null && r.total_gir_possible ? `${r.total_gir}/${r.total_gir_possible}` : null,
        fairwaysPct: total ? null : pct(c?.fairways_hit, c?.fairways_total),
        girPct: total ? null : c?.greens_total ? pct(c.greens_hit, c.greens_total) : pct(r.total_gir, r.total_gir_possible),
        scramblePct: total ? null : pct(c?.scrambles_converted, c?.scramble_attempts),
        // No putt recorded is no putts figure, never "0 putts" (cachedPutts).
        putts: total ? null : c ? cachedPutts(c) : r.total_putts != null && r.total_putts > 0 ? r.total_putts : null,
        sg: r.strokes_gained_total,
        sgLegs: [r.strokes_gained_tee, r.strokes_gained_approach, r.strokes_gained_around_green, r.strokes_gained_putting],
        counts: { gir: countPair(roundRate(r, cache.byRound, 'gir')), fairways: countPair(roundRate(r, cache.byRound, 'fairways')), scrambling: countPair(roundRate(r, cache.byRound, 'scrambling')) },
      };
    }), winRounds, ownRes.sgEarly),
    comparisons,
    stats: s,
    statsError: detailFailed,
    cacheError: cache.error,
    bench: Object.fromEntries(bench),
    ...((focusRes.data ?? []).length >= DEV_LIST_CAP ? { focusAreasCapped: true as const } : {}),
    ...((goalsRes.data ?? []).length >= DEV_LIST_CAP ? { goalsCapped: true as const } : {}),
    focusAreas: (focusRes.data ?? []).map((f) => ({
      id: f.id,
      title: f.title,
      baseline: f.baseline_value,
      current: f.current_value,
      target: f.target_value,
      metric: f.target_metric,
      status: f.status,
      ...(loops.has(f.id) ? { loop: loops.get(f.id) } : {}),
    })),
    // Two goals on the same stat, target, state and baseline are one goal said twice (L-016): the first stands.
    goals: (goalsRes.data ?? [])
      .map((g) => ({
        id: g.id,
        title: g.title,
        metric: g.metric_id,
        state: g.state,
        current: g.current_value,
        target: g.target_value,
        baseline: g.baseline_value,
      }))
      .filter((g, i, all) => all.findIndex((o) => o.metric === g.metric && o.title === g.title && o.target === g.target && o.baseline === g.baseline && o.state === g.state) === i),
    ...(suggestionsRes
      ? {
          goalSuggestions: suggestionsRes.error
            ? []
            : (suggestionsRes.data ?? []).map((g) => ({ id: g.id, metric: g.metric_id, target: g.suggested_target_value, days: g.suggested_window_days })),
          goalSuggestionsError: !!suggestionsRes.error,
        }
      : {}),
    devError: !!focusRes.error || !!goalsRes.error,
    nav,
    roundsError: seasonRes.error,
  };
}

/** The team's primary coach's name (else any coach on its staff), or null; never throws. */
async function attestingCoachName(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string): Promise<string | null> {
  try {
    const staff = await readTeamStaffForRequest(supabase, teamId);
    // A failed read draws no attesting coach's name: reported, then the same null as "no coach".
    if (staff.error) chLogServer('stats', 'attestingCoach', staff.error, 'teams');
    if (staff.error || !staff.data?.length) return null;
    const lead = [...staff.data].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary))[0]!;
    const coach = await supabase.from('golf_coaches').select('full_name').eq('id', lead.coach_id).maybeSingle();
    if (coach.error) chLogServer('stats', 'attestingCoach', coach.error, 'teams');
    return coach.error ? null : coach.data?.full_name?.trim() || null;
  } catch (err) {
    chLogServer('stats', 'attestingCoach', err, 'teams');
    return null;
  }
}
