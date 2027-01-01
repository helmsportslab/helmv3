import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { loadCourseNames } from '@/lib/golf/course-same-names';
import { filterUnderSameCourse, underSameCourse } from './same-course';
import { chLogServer } from '../lib/track-server';
import { formatFixed, formatSigned } from '../lib/format';
import { sgBaseline, type ChSgTour } from '../lib/sg';
import { figureOver, figureWindowDates, figureWindowLabel } from './figure-window';
import { printedDelta } from '../lib/format';
import { countsForScoring, currentSeasonLabel, fullName, groupByPlayer, loadSeasonRounds, loadTeamZone, mean, MIN_SG_ROUNDS, oldestFirst, seasonStartDate, shortDate, type ChRound } from './season';
import {
  bandPutts,
  cachedPutts,
  earlierInFilter,
  filterOptions,
  loadLongestPutt,
  loadTourBenchmarks,
  loadPutts,
  loadRoundCache,
  loadSince,
  previousInFilter,
  rate,
  rateCount,
  rateSample,
  practiceCut,
  roundsInFilter,
  seasonOnly,
  sgChange,
  teamTour,
  TEAM_TOUR_COLUMNS,
  weekLabel,
  weekOf,
  type ChRoundCache,
  type ChSgChange,
  type ChWindow,
  sgPolicyAtSource,
  sgSourceFor,
} from './stats-common';
import { sgMixOf, sgMixShort, sgPolicy, type ChSgMix } from './stats-sg-mix';
import { holeCoverage, holeRounds } from './round-scope';
import { effectiveWindow, filterFor, hasPrevious, isDefaultLastTen, previousWords, type ChFilter, type ChFilterOptions, type ChLast } from './stats-filter';
import { effectiveCount, effectiveRounds, roundHalves, roundValues, summarizeWindow, weightedMean, windowChangeSe, type ChHalves } from './stats-weight';
import { teamLastTenStrokesGained, teamStrokesGained } from './stats-team-sg';
import { doublesOf, ledgerFields, legHalfChange, type ChTeamLedgerFields } from './stats-ledger';
import { ledgerDetail } from './stats-ledger-detail';
import { loadLedgerEvents } from './stats-ledger-events';
import { isoDay } from '../lib/dates';

export type { ChHalves } from './stats-weight';
import { changeSe, floorRate, halvesTone, meanSe, needsText, type DeltaTone, type SpreadKind } from '../lib/stats-signal';
import { plural } from '../lib/plural';

/**
 * Team Stats (Clubhouse). Trends and strokes gained first; the owner removed
 * the team stat sheet. Every figure states its window and sample, and a
 * failed read is flagged per section, never shown as zero.
 */

export const LEGS = ['Off the tee', 'Approach', 'Around green', 'Putting'] as const;
export type ChLeg = (typeof LEGS)[number];

export interface ChFigure {
  /** Which figure this is, so a view finds it by name and never by its place in the list. */
  key: 'sg' | 'score' | 'gir' | 'putts' | 'scramble' | 'birdies';
  /** The figure on each week of `weeks`, the line drawn under it; null where a week has no rounds for it. */
  series: Array<number | null>;
  label: string;
  value: number | null;
  unit: '' | '%';
  digits: number;
  /** Change against the previous window; null when there is no previous window. */
  delta: number | null;
  /**
   * The change's standard error (both windows' round values, Q4): the change is green or amber only when it clears it, else neutral
   * ink and "No clear change". Null when it cannot be measured (no previous window, or a figure under five rounds with no pooled spread).
   */
  se?: number | null;
  /** Lower is better (scoring, putts). Drives the chip colour. */
  lowerIsBetter: boolean;
  context: string;
  /** Shown with a sign and green or amber (strokes gained). */
  signed?: boolean;
  /** A second line under the context: what the figure is measured against. */
  note?: string;
  /** `empty`: no value (strokes gained needs rounds with shots). `no-comparison`: a value, with no earlier rounds to set it against. Drives the catalog states. */
  state?: 'empty' | 'no-comparison';
  /**
   * How the figure is drawn under its value, against a reference the data gives (owner, 2026-10-07: no bare numbers):
   * strokes gained from the Tour's zero, the scoring average from par, a rate on its 0 to 100 track (with the Tour's
   * mark when there is one; scrambling has no Tour figure overall, so its mark is the previous window's rate), putts against two on every green (36), birdies as holes out of 18.
   */
  gauge?: ChGauge;
  /** For a rate, the counts it pools over the window's rounds: `made` of `n` (greens, scramble chances). For Ask; not drawn. */
  sample?: { n: number; made: number; unit: 'holes' | 'attempts'; noun: string };
  /** The early-read tag of a rate under its steady floor (A7), apart from `note`, which also carries the shared coverage line. For Ask; not drawn. */
  early?: string;
}

/** One figure's sample: whole rounds (a nine-hole round is half) and the standard error of the mean; null with no round values. */
export interface ChRankSample {
  n: number;
  se: number | null;
}

/** A grid row's samples: strokes gained total, each leg in `LEGS` order, and the scoring average. */
export interface ChRankSpread {
  sg: ChRankSample;
  legs: ChRankSample[];
  score: ChRankSample;
}

export type ChGauge =
  | { kind: 'sg'; tour?: ChSgTour }
  | { kind: 'par'; toPar: number | null }
  // `tone`: when the mark is the team's own earlier period, the bar is coloured by the tested change (A1), not by which side of
  // the mark it ends; a benchmark mark (Tour) has none and colours by side.
  | { kind: 'rate'; ref?: number | null; refLabel?: string; tone?: DeltaTone }
  | { kind: 'putts' }
  | { kind: 'holes' };

/**
 * `ChTeamLedgerFields` (stats-ledger.ts): the Strokes ledger's derived figures and tournaments, read only while
 * clubhouse_team_stats_ledger is on (`loadTeamStats({ ledger: true })`), each absent without data.
 */
export interface ChTeamStats extends ChTeamLedgerFields {
  teamName: string;
  /**
   * The current season ("2026–27", from 1 August in the team's zone, F-0002), beside its name in the head's eyebrow as Roster's. Null
   * when the window reaches back past 1 August: its rounds are then two seasons', and `windowLabel` says which dates they are.
   */
  season?: string | null;
  /** The window's own name and dates ("Last 10 · Mar 9 to Oct 5"); the dates alone for a range or picked rounds, null with no rounds. */
  windowLabel?: string | null;
  window: ChWindow;
  /** How many rounds Last N counts (read with `window: 'last10'`). */
  last: ChLast;
  /** The round filter in force (the address's), and what its sheet can list: every loaded round of the active players, of either length. */
  filter: ChFilter;
  filterOptions: ChFilterOptions;
  activeCount: number;
  roundCount: number;
  /**
   * Of the window's rounds, how many have their holes scored: greens, putts, scrambling, birdies and strokes gained read these, not the
   * rounds posted as a total only (Q-123). Fewer than `roundCount` and each of those cards says "Hole stats from 8 of 10 rounds". Absent: every round has its holes.
   */
  holeRoundCount?: number;
  /** The window's rounds in whole rounds (a nine-hole round is half), which the early-read note counts. */
  roundsEffective: number;
  figures: ChFigure[];
  weeks: string[];
  /** Each week's first day (YYYY-MM-DD), beside `weeks`, so the week chart spaces weeks by real time (row 119). */
  weekStarts?: string[];
  /** The phone's scoring trend (m-stats.jsx: "Team avg · 10 rounds"): the team's average on each of its last ten round days, oldest first. */
  days: Array<{ label: string; score: number | null; n?: number; date?: string; toPar?: number | null }>;
  /**
   * The round days' newer half against their older half (A1), from the rounds behind each half (`roundHalves`), never one round's
   * spread set on a day's mean. Null under three days; absent, unmeasured, so no change is claimed.
   */
  daysHalves?: ChHalves | null;
  /**
   * Weekly averages, and the window's own mean (strokes gained per round, scoring average), which is what the headline and the sort read.
   * `sgHalves` and `scoreHalves`: the weeks' newer half against their older half, from the rounds behind each half (A1); null under
   * three weeks, absent when unmeasured (no change is then claimed).
   */
  team: { sg: Array<number | null>; score: Array<number | null>; sgMean: number | null; scoreMean: number | null; sgHalves?: ChHalves | null; scoreHalves?: ChHalves | null; toPar?: Array<number | null>; toParMean?: number | null; /** The par the window's rounds were played against, per 18, from rounds with a to-par (DF-C-21). */ parMean?: number | null };
  players: Array<{ id: string; name: string; first: string; sg: Array<number | null>; score: Array<number | null>; sgMean: number | null; scoreMean: number | null; sgHalves?: ChHalves | null; scoreHalves?: ChHalves | null; toPar?: Array<number | null>; toParMean?: number | null }>;
  legWeeks: Record<ChLeg, Array<number | null>>;
  /** Each leg's weeks, newer half against older half, from the rounds behind each half (A1), as `team.sgHalves`. */
  legHalves?: Partial<Record<ChLeg, ChHalves | null>>;
  grid: Array<{
    id: string;
    name: string;
    rounds: number;
    legs: Array<number | null>;
    total: number | null;
    change: number | null;
    /** The standard error of `change` (the two halves' per-18 spreads combined); the grid paints the change only past it (A1). */
    changeSe?: number | null;
    /** Scoring average over the window's rounds, per 18 holes (the phone's player list). */
    avg: number | null;
    /** S9 (stats audit 2026-12-02): of `rounds`, how many carry strokes gained (the rounds the SG columns average). Absent on a row built elsewhere. */
    sgRounds?: number;
    /**
     * How sure each of the row's figures is, for the ranked dot plot (TeamRank): the whole rounds behind it and the standard error
     * of its mean, from the player's own per-18 round values (their spread from five rounds, the pooled one below). Absent on a
     * row built elsewhere; the plot then falls back on the pooled spread over `rounds`.
     */
    spread?: ChRankSpread;
    /** The player's newest scored round (the hover card's "Last round"); null with none. */
    last?: { score: number; toPar: number | null; label: string } | null;
    /** Where this player's strokes gained rounds came from: shot-tracked or estimated (stats-sg-mix.ts). */
    sgMix?: ChSgMix | null;
  }>;
  /** The team's strokes gained per round in each leg over the window, against the baseline; null with no strokes gained (the phone's leg bars). */
  legTotals: Array<number | null>;
  /**
   * S9 (stats audit 2026-12-02): what the export says about the figures: the window's first and last round dates, the strokes gained
   * baseline, and whether estimated (scorecard-only) strokes gained is counted. Absent on a page built elsewhere.
   */
  exportMeta?: { from: string | null; to: string | null; baseline: string; estimated: 'include' | 'exclude' };
  putting: { bands: Array<{ label: string; made: number; attempts: number; bench: number | null }>; putts: number } | null;
  /** `roundId`: the one round a best is about; absent on a best that spans rounds (Most improved). */
  bests: Array<{ label: string; playerId: string; name: string; value: string; meta: string; under?: boolean; roundId?: string }>;
  /** What the strokes gained here is measured against; null when the team's own row didn't load. */
  tour: ChSgTour;
  /** The team's strokes gained a round against the previous window (the headline chip). */
  sgChange: ChSgChange;
  /** Rounds in the window with strokes gained (the headline's sample). */
  sgRounds: number;
  /**
   * Who the team figure counts: of the players with a round in the window (`of`), how many have the three rounds with shots a
   * player needs (`counted`). Absent on a page built elsewhere.
   */
  sgPlayers?: { counted: number; of: number };
  /**
   * Of those rounds, how many were shot-tracked and how many estimated from the scorecard (stats-sg-mix.ts). Null when that read
   * failed, absent on data built elsewhere: the screen then says nothing.
   */
  sgMix?: ChSgMix | null;
  roundsError: boolean;
  cacheError: boolean;
  puttsError: boolean;
  /** The season's longest putt did not load: Season bests says so instead of leaving the line out (CH-4211). */
  longestError: boolean;
}

/**
 * Which rounds each of the page's figures reads. It looks only at the rounds' ids, dates and kinds, never at their strokes gained, so
 * the loader can start its reads from the rounds as loaded and work the same sets out again once the estimates are left out.
 */
function teamWindows(rounds: readonly ChRound[], players: ReadonlyArray<{ id: string }>, f: ChFilter, start: string) {
  // With the redesign on, the team's figures leave practice rounds out unless the filter asks for a type or picks rounds by hand (data/season.ts).
  // All time (span.ts) is Fairway's basis: practice in, and no round posted as a total only (Fairway's isCountableRound reads none).
  const scoringRounds = practiceCut(f) ? rounds.filter(countsForScoring) : f.span === 'all' ? holeRounds([...rounds]) : [...rounds];
  const byPlayer = groupByPlayer(scoringRounds);

  const windowRounds: ChRound[] = [];
  const prevRounds: ChRound[] = [];
  // Q-112: a change compares the same players: the window's rounds of those who also have a previous ten, against that ten.
  const windowPaired: ChRound[] = [];
  for (const p of players) {
    const list = byPlayer.get(p.id) ?? [];
    const cur = roundsInFilter(list, f, start);
    windowRounds.push(...cur);
    const prev = previousInFilter(list, f, start);
    if (prev && prev.length) {
      prevRounds.push(...prev);
      windowPaired.push(...cur);
    }
  }

  // Q-123: a round posted as a total only is a score and nothing else; every hole-level figure reads the rounds with their holes.
  const holeWindow = holeRounds(windowRounds);
  const holePrev = holeRounds(prevRounds);

  // One cache read serves the window, the previous window and the season bests (either length, and earlier ones when Last 10 or a range
  // reaches before the season): only the rounds with their holes, and only the ones a figure reads, so Last 10's wider read does not
  // pull a year of putts. The season's bests are 18-hole rounds (`seasonFull`).
  // DF-C-20: the bests read the season's countable rounds, practice out, whatever the filter, as their caption says ("the filter does
  // not apply here"); they read `scoringRounds` before, so a Practice or All time filter could make a practice round the low round.
  const bestsBasis = rounds.filter(countsForScoring);
  const seasonRounds = seasonOnly(bestsBasis, start);
  const days = windowRounds.map((r) => r.round_date.slice(0, 10)).sort();
  return {
    scoringRounds,
    byPlayer,
    windowRounds,
    prevRounds,
    hasPrev: hasPrevious(f) && prevRounds.length > 0,
    holeWindow,
    holePrev,
    windowPaired,
    holePaired: holeRounds(windowPaired),
    seasonFull: bestsBasis.filter((r) => (r.holes_played ?? 18) === 18),
    seasonRounds,
    figureIds: [...new Set([...holeWindow, ...holePrev, ...holeRounds(seasonRounds)].map((r) => r.id))],
    /** The window's first and last round days, YYYY-MM-DD. */
    from: days[0] ?? null,
    to: days.at(-1) ?? null,
  };
}

/** What the head says about the window: its name and real dates, and the dates alone where the filter is a range or picked rounds. */
function teamWindowLabel(f: ChFilter, set: { from: string | null; to: string | null; n: number }): string | null {
  if (!set.n) return null;
  if (f.pick || f.from || f.to || f.window === 'qualifiers') return figureWindowDates(set);
  return figureWindowLabel({ ...set, holeN: set.n }, f.span === 'all' && f.window === 'season' ? 'all' : f.window === 'season' ? 'season' : { last: f.last });
}

/** A round's strokes gained in each leg, in `LEGS` order. */
export function sgLegs(r: ChRound): Array<number | null> {
  return [r.strokes_gained_tee, r.strokes_gained_approach, r.strokes_gained_around_green, r.strokes_gained_putting];
}

export async function loadTeamStats(input: {
  teamId: string;
  window: ChWindow;
  filter?: ChFilter;
  /** clubhouse_team_stats_ledger: derive the ledger's fields and read its tournaments. Off, the read is today's. */
  ledger?: boolean;
  /** Players to leave out of everything read here: CoachHelm's Ask passes those who said no to its AI. A page passes none. */
  excludePlayerIds?: readonly string[];
}): Promise<ChTeamStats> {
  const supabase = await createClient();
  const [teamRes, membersRes, tz, names] = await Promise.all([
    supabase.from('golf_teams').select(`name, ${TEAM_TOUR_COLUMNS}`).eq('id', input.teamId).maybeSingle(),
    supabase
      .from('golf_team_members')
      .select('player:golf_players(id, first_name, last_name)')
      .eq('team_id', input.teamId)
      .eq('status', 'active'),
    loadTeamZone(supabase, input.teamId, 'stats'),
    loadCourseNames(supabase, input.teamId, (err) => chLogServer('stats', 'course-names', err)),
  ]);
  const f = filterUnderSameCourse(input.filter ?? filterFor(input.window), names.lines);
  // The season turns on 1 August in the team's zone (owner decision 9), never the server's.
  const start = seasonStartDate(new Date(), tz);
  if (teamRes.error) chLogServer('stats', 'team', teamRes.error, 'teams');
  if (membersRes.error) chLogServer('stats', 'members', membersRes.error, 'teams');

  type P = { id: string; first_name: string | null; last_name: string | null };
  const players = ((membersRes.data ?? []) as Array<{ player: P | null }>).map((m) => m.player).filter((p): p is P => !!p && !input.excludePlayerIds?.includes(p.id));
  // CH-4210: without the team's row its tour is unknown, so no benchmark or baseline is claimed
  // (a women's team must never be graded against the men's Tour values; Q-88: the Tour is the only benchmark).
  const tour = teamRes.error ? null : teamTour(teamRes.data);
  const benchPromise = tour ? loadTourBenchmarks(supabase, tour, 'stats') : Promise.resolve(new Map<string, number>());

  // The rounds read. Estimated strokes gained (stats-sg-mix.ts) is left out where the rounds are loaded, so every figure below follows
  // it. That read, the rounds' stats, the putts and the tournaments need only which rounds there are, so all of them start together
  // the moment the rounds land, and no read waits on another it does not use (EAR-C40).
  const seasonRead = players.length
    ? await loadSeasonRounds(supabase, players.map((p) => p.id), { surface: 'stats', since: loadSince(f, start, tz) })
    : { rounds: [], error: !!membersRes.error };
  // A course under two spellings is one course here before any round is picked, so the shot reads and the figures pick the same rounds (RND-C23).
  const named = underSameCourse(seasonRead.rounds, names.lines);
  const loaded = teamWindows(named, players, f, start);
  const policyRead = sgPolicyAtSource(supabase, named, 'stats');
  const today = isoDay(new Date(), tz);
  const eventsRead = input.ledger ? loadLedgerEvents(supabase, input.teamId, { from: loaded.from, today, zone: tz }) : null;
  const [cache, putts, longest, bench, sgPolicyRead, sgSource] = await Promise.all([
    loadRoundCache(supabase, loaded.figureIds, 'stats'),
    // Only the window's putts, for its bands (the previous window's and the season's were read for nothing: the bands count the window).
    loadPutts(supabase, loaded.holeWindow.map((r) => r.id)),
    // The season's longest made putt is one row from the database, not every putt of the season to find it.
    loadLongestPutt(supabase, holeRounds(loaded.seasonRounds).map((r) => r.id)),
    benchPromise,
    policyRead,
    // Which of the window's rounds were shot-tracked and which estimated from the scorecard: two rows a round at most, and nothing
    // more to read when the policy's own read already holds it.
    policyRead.then((p) => sgSourceFor(supabase, p.early, loaded.holeWindow, 'stats')),
  ]);
  const season = { ...seasonRead, rounds: sgPolicyRead.rounds };
  const { byPlayer, scoringRounds, windowRounds, prevRounds, hasPrev, holeWindow, holePrev, windowPaired, holePaired, seasonFull, seasonRounds, from, to } = teamWindows(season.rounds, players, f, start);
  const rowsFor = (rs: ChRound[]) => rs.map((r) => cache.byRound.get(r.id)).filter((x): x is ChRoundCache => !!x);
  const cur = rowsFor(holeWindow);
  const prev = rowsFor(holePrev);
  const curPaired = rowsFor(holePaired);

  // Per-round figures are per 18 holes (a nine-hole round counts as half a round); the rates pool the holes and shots.
  const cacheNum = (r: ChRound, key: keyof ChRoundCache): number | null => {
    const v = cache.byRound.get(r.id)?.[key];
    return typeof v === 'number' ? v : null;
  };
  // Birdies are holes one under par, eagles not folded in: production's definition (the Fairway Team stats page counts
  // `score === par - 1`, and the round cache's `birdies` is the same holes), so a round with an eagle reads the same here.
  const birdiesOf = (r: ChRound): number | null => cacheNum(r, 'birdies');
  // A round with no putt recorded has no putts figure (cachedPutts), as on the Fairway pages.
  const puttsOf = (r: ChRound): number | null => cachedPutts(cache.byRound.get(r.id));
  // Scoring counts every round (a total-only one included); greens, putts, scrambling, birdies and strokes gained the rounds with their holes.
  const scoring = weightedMean(windowRounds, (r) => r.total_score);
  // Per 18 holes, as the scoring average is: what the gauge draws from par.
  const toPar = weightedMean(windowRounds, (r) => r.score_to_par);
  const prevScoring = hasPrev ? weightedMean(prevRounds, (r) => r.total_score) : null;
  // Rates held to their floors (A7): greens need two rounds with a green to hit, scrambling ten chances.
  const gir = floorRate('fraction', rateSample(cur, 'greens_total', 'round'), rate(cur, 'greens_hit', 'greens_total'));
  const puttsPer = weightedMean(holeWindow, puttsOf);
  const scramble = floorRate('scramble', rateSample(cur, 'scramble_attempts', 'chance'), rate(cur, 'scrambles_converted', 'scramble_attempts'));
  const birdies = weightedMean(holeWindow, birdiesOf);
  const d = (a: number | null, b: number | null) => (hasPrev && a != null && b != null ? a - b : null);
  // Each change's standard error (Q4), over the same rounds its two means read: per 18 for a per-round figure, a round's own rate for
  // greens and scrambling. Scores and strokes gained fall back on the pooled spread; the rest need five rounds to measure one.
  const seOf = (pick: (r: ChRound) => number | null, cur: ChRound[], before: ChRound[], kind: 'sg' | 'score' | null) => (hasPrev ? windowChangeSe(cur, before, pick, kind) : null);
  const roundRates = (rows: ChRoundCache[], made: keyof ChRoundCache, total: keyof ChRoundCache) =>
    rows.flatMap((r) => {
      const m = r[made];
      const t = r[total];
      return typeof m === 'number' && typeof t === 'number' && t > 0 ? [(m / t) * 100] : [];
    });
  const rateSe = (made: keyof ChRoundCache, total: keyof ChRoundCache) => (hasPrev ? changeSe(roundRates(curPaired, made, total), roundRates(prev, made, total), null) : null);
  const benchGir = bench.get('gir_pct');
  const count = (n: number) => `${plural(n, 'round')}`;
  const sample = count(windowRounds.length);
  // The hole-level cards rest on the rounds with their holes: their own count, and when it is fewer than the window's, a line saying so.
  const holeSample = count(holeWindow.length);
  const coverage = holeCoverage(holeWindow.length, windowRounds.length) ?? undefined;
  // An early-read rate (A7) says so on its second line. The coverage line it would carry is the one every hole-level card shares,
  // which the page draws once under them, so the tag takes its place rather than joining it.
  const withEarly = (early: string | undefined) => early ?? coverage;
  // A rate under its floor or still an early read has no change to colour (A7): no value or an untoned one, so no chip.
  const steady = (r: { state: string }) => r.state === 'steady';
  // Strokes gained per round: the window's mean over its rounds with strokes gained, against the previous 10 when there is one.
  // A4: only the players with three whole rounds with shots in the window count, as each player's own figure and the previous
  // stretch do, so one player's first round or two never swings the headline or the leg totals.
  const sgOf = (r: ChRound) => r.strokes_gained_total;
  const atFloor = (rs: ChRound[]) => new Set(players.filter((p) => effectiveCount(rs.filter((r) => r.player_id === p.id), sgOf) >= MIN_SG_ROUNDS).map((p) => p.id));
  // The headline and the leg totals are the one team figure (`teamStrokesGained`), which CoachHelm Team reads too over its own window.
  // #2863: on the default Last 10, the rounds are chosen by the one function CoachHelm Team uses (`teamLastTenRounds`: completed,
  // score-countable, 18-hole, newest ten a player), so the two pages print the same team figure. Other windows keep the filter's rounds.
  const teamSg = isDefaultLastTen(f) ? teamLastTenStrokesGained(season.rounds, players.map((p) => p.id)) : teamStrokesGained(holeWindow, players.map((p) => p.id));
  const sgReady = teamSg.ready;
  const sgWindow = holeWindow.filter((r) => sgReady.has(r.player_id));
  const sgNow = sgWindow.map(sgOf).filter((v): v is number => v != null);
  const sgTotal = teamSg.total;
  // The headline's rounds, split by where their strokes gained came from. "With shots" is said only of rounds known to have them.
  const sgMix = sgMixOf(sgWindow, sgSource);
  const sgRoundsWords = (n: number) => (sgMix && sgMix.estimatedCounted && sgMix.estimated > 0 ? plural(n, 'round') : `${plural(n, 'round')} with shots`);
  const earlier = players.reduce((a, p) => a + earlierInFilter(byPlayer.get(p.id) ?? [], f, start), 0);
  // The change is like for like (A4, Q-112): the same players on both sides, each at the floor in the window and in their own
  // previous stretch, so a floored window is never set against an unfloored one (a player's two earlier rounds count nowhere).
  const sgBoth = new Set([...atFloor(holePrev)].filter((id) => sgReady.has(id)));
  const sgPairedWindow = holePaired.filter((r) => sgBoth.has(r.player_id));
  const sgPrevWindow = holePrev.filter((r) => sgBoth.has(r.player_id));
  const sgPrev = weightedMean(sgPrevWindow, sgOf);
  // The reason (or "vs previous 10") reads the whole window; the number compares the same players (Q-112).
  const sgBase = sgChange(sgTotal, sgPrev, effectiveWindow(f), earlier, null, f.last);
  const sgPaired = weightedMean(sgPairedWindow, sgOf);
  const sgDelta =
    sgBase.delta != null
      ? { ...sgBase, delta: sgPaired != null && sgPrev != null ? sgPaired - sgPrev : null, se: windowChangeSe(sgPairedWindow, sgPrevWindow, sgOf, 'sg') }
      : sgBase;
  const baseline = sgBaseline(tour);
  // Weekly trend: team and each player, strokes gained and scoring. Every week of the window (DF-C-10): the line and the
  // newer-half-vs-older-half verdicts read the window the page is filtered to, not its last ten weeks, which on a full season
  // cut the fall off; the chart labels at most ten of them.
  const weekKeys = [...new Set(windowRounds.map((r) => weekOf(r.round_date)))].sort();
  const inWeek = (rs: ChRound[], wk: string) => rs.filter((r) => weekOf(r.round_date) === wk);
  const avgOf = (rs: ChRound[], pick: (r: ChRound) => number | null) => weightedMean(rs, pick);
  // The score lens of the trends is judged against par, per 18 (prod audit 2026-11-15, CH-01): a week at a par-72 course drew two
  // strokes worse than the same golf at a par-70, so a run of easier courses read as the team improving. Raw strokes stay beside it
  // (`score`, `scoreMean`) for the tooltip and the scoring average; `toPar`, `toParMean` and every score halves read this.
  const toParOf = (r: ChRound) => r.score_to_par;
  const weekRows = (wk: string) => rowsFor(inWeek(holeWindow, wk));
  // Scrambling's mark is the team's own earlier period, not a Tour figure: it is named so, and the bar is coloured only when the
  // change clears its standard error (review of #2361), as the change chip beside it is.
  // The chip is the printed rate less the printed "Previous" (prod audit 2026-11-15, STATS-TS-06: 33% against "Previous 29%" with a
  // "+2" chip, because the chip set the paired players' rate against it). One comparison, the one the card shows.
  const scrambleRef = hasPrev ? rate(prev, 'scrambles_converted', 'scramble_attempts') : null;
  const scrambleDelta = steady(scramble) ? d(scramble.value, scrambleRef) : null;
  const scrambleSe = steady(scramble) && hasPrev ? changeSe(roundRates(cur, 'scrambles_converted', 'scramble_attempts'), roundRates(prev, 'scrambles_converted', 'scramble_attempts'), null) : null;
  const scrambleGauge: ChGauge = {
    kind: 'rate',
    ref: scrambleRef,
    refLabel: 'Previous',
    tone: scrambleDelta == null ? '' : halvesTone({ delta: scrambleDelta, se: scrambleSe }, false, 0),
  };
  const figures: ChFigure[] = [
    {
      key: 'sg',
      // The weekly line reads the same players as the headline (A4): a one-round player's week never moves it.
      series: weekKeys.map((wk) => avgOf(inWeek(sgWindow, wk), sgOf)),
      label: 'Team SG per round',
      value: sgTotal,
      unit: '',
      digits: 1,
      signed: true,
      delta: sgDelta.delta,
      se: sgDelta.se ?? null,
      lowerIsBetter: false,
      // With rounds with shots but no player at the floor yet, the card says what it needs (A4), never a number from one round.
      context: sgDelta.context || (sgNow.length ? sgRoundsWords(sgNow.length) : holeWindow.some((r) => sgOf(r) != null) ? `${needsText('sgLong')} with shots from one player` : 'Needs rounds with shots'),
      state: sgTotal == null ? 'empty' : sgDelta.delta == null && sgDelta.context ? 'no-comparison' : undefined,
      // Always drawn, so the card is as tall as its loading skeleton (CH-4401).
      // The board and print layouts draw this line, so the split is said here too (short form; the phone and desk cards say it in full).
      note: `${baseline.vs}${sgNow.length && sgDelta.context ? ` · ${sgRoundsWords(sgNow.length)}` : ''}${sgTotal != null && sgMixShort(sgMix) ? ` · ${sgMixShort(sgMix)}` : ''}`,
      gauge: { kind: 'sg', tour },
    },
    { key: 'score', series: weekKeys.map((wk) => avgOf(inWeek(windowRounds, wk), (r) => r.total_score)), label: 'Scoring average', value: scoring, unit: '', digits: 1, delta: d(weightedMean(windowPaired, (r) => r.total_score), prevScoring), se: seOf((r) => r.total_score, windowPaired, prevRounds, 'score'), lowerIsBetter: true, context: hasPrev ? previousWords(f.last) : sample, gauge: { kind: 'par', toPar } },
    // CH-4209: without Tour benchmarks, greens read against the sample instead of "Tour averages".
    { key: 'gir', sample: rateCount(cur, 'greens_hit', 'greens_total', 'holes', 'greens'), series: weekKeys.map((wk) => rate(weekRows(wk), 'greens_hit', 'greens_total')), label: 'Greens in regulation', value: gir.value, unit: '%', digits: 0, delta: steady(gir) ? d(rate(curPaired, 'greens_hit', 'greens_total'), rate(prev, 'greens_hit', 'greens_total')) : null, se: steady(gir) ? rateSe('greens_hit', 'greens_total') : null, lowerIsBetter: false, context: gir.needs ?? (benchGir != null ? `Tour averages ${Math.round(benchGir)}%` : holeSample), ...(gir.needs ? { state: 'empty' as const } : {}), note: withEarly(gir.early), ...(gir.early ? { early: gir.early } : {}), gauge: { kind: 'rate', ref: benchGir ?? null } },
    { key: 'putts', series: weekKeys.map((wk) => avgOf(inWeek(holeWindow, wk), puttsOf)), label: 'Putts per round', value: puttsPer, unit: '', digits: 1, delta: d(weightedMean(holePaired, puttsOf), weightedMean(holePrev, puttsOf)), se: seOf(puttsOf, holePaired, holePrev, null), lowerIsBetter: true, context: hasPrev ? previousWords(f.last) : holeSample, note: coverage, gauge: { kind: 'putts' } },
    { key: 'scramble', sample: rateCount(cur, 'scrambles_converted', 'scramble_attempts', 'attempts', 'scramble chances'), series: weekKeys.map((wk) => rate(weekRows(wk), 'scrambles_converted', 'scramble_attempts')), label: 'Scrambling', value: scramble.value, unit: '%', digits: 0, delta: scrambleDelta, se: scrambleSe, lowerIsBetter: false, context: scramble.needs ?? (hasPrev ? previousWords(f.last) : holeSample), ...(scramble.needs ? { state: 'empty' as const } : {}), note: withEarly(scramble.early), ...(scramble.early ? { early: scramble.early } : {}), gauge: scrambleGauge },
    {
      key: 'birdies',
      series: weekKeys.map((wk) => avgOf(inWeek(holeWindow, wk), birdiesOf)),
      label: 'Birdies per round',
      value: birdies,
      unit: '',
      digits: 1,
      delta: d(weightedMean(holePaired, birdiesOf), weightedMean(holePrev, birdiesOf)),
      se: seOf(birdiesOf, holePaired, holePrev, null),
      lowerIsBetter: false,
      context: 'Eagles not counted',
      note: coverage,
      gauge: { kind: 'holes' },
    },
  ];

  const playerSeries = players
    .map((p) => {
      const mine = roundsInFilter(byPlayer.get(p.id) ?? [], f, start);
      const mineHoles = holeRounds(mine);
      return {
        id: p.id,
        name: fullName(p),
        first: p.first_name || fullName(p),
        sg: weekKeys.map((wk) => avgOf(inWeek(mineHoles, wk), (r) => r.strokes_gained_total)),
        score: weekKeys.map((wk) => avgOf(inWeek(mine, wk), (r) => r.total_score)),
        toPar: weekKeys.map((wk) => avgOf(inWeek(mine, wk), toParOf)),
        // The note on a chosen player's line (A1): their weeks' halves, from the rounds behind them, judged against par (CH-01).
        sgHalves: roundHalves(weekKeys.map((wk) => inWeek(mineHoles, wk)), sgOf, 'sg'),
        scoreHalves: roundHalves(weekKeys.map((wk) => inWeek(mine, wk)), toParOf, 'score'),
        // The window's own mean (what the list is sorted by), not the last week's: strokes gained needs three rounds, as in the grid.
        sgMean: figureOver(mineHoles, (r) => r.strokes_gained_total).value,
        scoreMean: weightedMean(mine, (r) => r.total_score),
        toParMean: weightedMean(mine, toParOf),
      };
    })
    .filter((s) => s.score.some((v) => v != null));
  // Each leg's weeks read the players at the floor, as the leg totals do (A4).
  // A team trend compares each player with themselves (NP-01, `roundHalves`).
  const byPlayerId = (r: ChRound) => r.player_id;
  const legWeeks = Object.fromEntries(
    LEGS.map((leg, i) => [leg, weekKeys.map((wk) => avgOf(inWeek(sgWindow, wk), (r) => sgLegs(r)[i] ?? null))]),
  ) as Record<ChLeg, Array<number | null>>;
  const legHalves = Object.fromEntries(LEGS.map((leg, i) => [leg, roundHalves(weekKeys.map((wk) => inWeek(sgWindow, wk)), (r) => sgLegs(r)[i] ?? null, 'sg', byPlayerId)])) as Record<ChLeg, ChHalves | null>;
  // The round days: every day in the window with a round, and the rounds behind each. The headline averages the whole window, so the
  // line and its round-day mean draw the whole window too (prod audit 2026-11-15, STATS-P-04: "75.7" beside "Round-day avg 75.3"
  // when the line kept only the last ten days).
  const dayKeys = [...new Set(windowRounds.map((r) => r.round_date))].sort();
  const onDay = (d: string) => windowRounds.filter((r) => r.round_date === d);

  // Player x leg grid.
  // Each row carries its own split, so a player whose figure is all estimate is marked on the row, not only in the team's line.
  const grid = teamGrid(players, scoringRounds, f, start).map((row) => ({ ...row, sgMix: sgMixOf(holeWindow.filter((r) => r.player_id === row.id), sgSource) }));

  // Putting make rate by distance.
  let putting: ChTeamStats['putting'] = null;
  if (!putts.error && putts.rows.length) {
    putting = { bands: bandPutts(putts.rows, bench), putts: putts.rows.length };
  }

  // Season bests stay season-wide whatever the filter (and a custom range that reads earlier rounds): the section says so.
  const bests = seasonBests(seasonOnly(seasonFull, start), players, cache.byRound, longest.error ? null : { longest: longest.longest, rounds: seasonRounds });

  // The Strokes ledger (flag on only): figures derived from the rounds and cache rows read above, and the tournaments read,
  // whose failure is its own (`eventsError`) and never the page's. Off, nothing below runs and no field is added.
  let ledger: ChTeamLedgerFields = {};
  if (input.ledger) {
    ledger = {
      ledgerToday: today,
      detail: ledgerDetail({ rounds: windowRounds, holesOf: (id) => cache.byRound.get(id), players: players.map((p) => ({ id: p.id, name: fullName(p) })) }),
      ...ledgerFields({
        fairwayRows: cur,
        doubleRounds: holeWindow.map((r) => ({ holes_played: r.holes_played, doubles: doublesOf(cache.byRound.get(r.id)) })),
        teamSgWeeks: weekKeys.map((wk) => avgOf(inWeek(sgWindow, wk), sgOf)),
        sgWeekRounds: weekKeys.map((wk) => effectiveCount(inWeek(sgWindow, wk), sgOf)),
        legTotals: teamSg.legs,
        playerLegChanges: players.map((p) => {
          // Oldest first, as the grid's change reads a player's rounds.
          const mine = holeRounds(roundsInFilter(byPlayer.get(p.id) ?? [], f, start)).slice().sort((a, b) => a.round_date.localeCompare(b.round_date));
          return { playerId: p.id, name: fullName(p), legs: LEGS.map((_, i) => legHalfChange(mine, (r) => sgLegs(r)[i], i)) };
        }),
      }),
      ...(await eventsRead),
    };
    const fairwaysTour = bench.get('fairway_pct');
    if (ledger.fairwaysRate != null && fairwaysTour != null) ledger.fairwaysTour = Math.round(fairwaysTour);
  }

  return {
    ...ledger,
    teamName: teamRes.data?.name ?? 'Your team',
    // Computed from 1 August in the team's zone, never the stored free text (F-0002).
    // Rounds from before 1 August are another season's: the dates in `windowLabel` speak then, and no season is named.
    ...(from != null && from < start.slice(0, 10) ? { season: null } : { season: currentSeasonLabel(new Date(), tz) }),
    windowLabel: teamWindowLabel(f, { from, to, n: windowRounds.length }),
    window: f.window,
    last: f.last,
    filter: f,
    filterOptions: filterOptions(season.rounds, new Map(players.map((p) => [p.id, fullName(p)])), start),
    activeCount: players.length,
    roundCount: windowRounds.length,
    holeRoundCount: holeWindow.length,
    roundsEffective: effectiveRounds(windowRounds),
    // DF-C-15: each change is the change as printed, at the figure's own digits, so the chip's sign, arrow, colour and words agree
    // with the number on it (a 0.04 change printed "0.0" no longer reads as up, or green).
    figures: figures.map((x) => (x.delta == null ? x : { ...x, delta: printedDelta(x.delta, x.digits) })),
    weeks: weekKeys.map(weekLabel),
    weekStarts: weekKeys,
    days: dayKeys.map((d) => {
      const on = onDay(d);
      // `n`: the whole rounds the day's average rests on, so the phone's mean weighs a day of six rounds above a day of one (A8.10).
      return { label: shortDate(d), date: d.slice(0, 10), score: avgOf(on, (r) => r.total_score), n: effectiveCount(on, (r) => r.total_score), toPar: avgOf(on, toParOf) };
    }),
    daysHalves: roundHalves(dayKeys.map(onDay), toParOf, 'score', byPlayerId),
    team: {
      sg: weekKeys.map((wk) => avgOf(inWeek(sgWindow, wk), sgOf)),
      score: weekKeys.map((wk) => avgOf(inWeek(windowRounds, wk), (r) => r.total_score)),
      sgMean: sgTotal,
      scoreMean: scoring,
      sgHalves: roundHalves(weekKeys.map((wk) => inWeek(sgWindow, wk)), sgOf, 'sg', byPlayerId),
      scoreHalves: roundHalves(weekKeys.map((wk) => inWeek(windowRounds, wk)), toParOf, 'score', byPlayerId),
      toPar: weekKeys.map((wk) => avgOf(inWeek(windowRounds, wk), toParOf)),
      toParMean: toPar,
      // DF-C-21: par for the chart's reference line, from the rounds with both a score and a to-par. The average score less the
      // average to par read two different sets of rounds whenever a round had no to-par, and drew par off by their difference.
      parMean: weightedMean(windowRounds, (r) => (r.total_score != null && r.score_to_par != null ? r.total_score - r.score_to_par : null)),
    },
    players: playerSeries,
    legWeeks,
    legHalves,
    grid,
    exportMeta: {
      from,
      to,
      baseline: baseline.noun,
      estimated: sgPolicy.estimated,
    },
    legTotals: [...teamSg.legs],
    putting,
    bests,
    tour,
    sgChange: sgDelta,
    sgRounds: sgNow.length,
    sgPlayers: { counted: sgReady.size, of: new Set(windowRounds.map((r) => r.player_id)).size },
    sgMix,
    roundsError: season.error || !!membersRes.error,
    cacheError: cache.error,
    puttsError: putts.error,
    longestError: longest.error,
  };
}

/**
 * The player x leg grid (Team Stats' TeamRank and grid, and Coach Home's "The team's game"): for each player with a round
 * in the filter, their strokes gained per round in each leg (three or more whole rounds with it, else null), in total,
 * the late-half against early-half change, the scoring average and each figure's sample. Pure: the rounds are the
 * loaded ones of `players` (the active roster), grouped by player here, and nothing outside `players` is counted.
 */
export function teamGrid(players: Array<{ id: string; first_name: string | null; last_name: string | null }>, rounds: ChRound[], f: ChFilter, start?: string): ChTeamStats['grid'] {
  const byPlayer = groupByPlayer(rounds);
  return players
    .map((p) => {
      const mine = roundsInFilter(byPlayer.get(p.id) ?? [], f, start);
      const mineHoles = holeRounds(mine);
      const s = summarizeWindow(mine);
      const legs = LEGS.map((_, i) => figureOver(mineHoles, (r) => sgLegs(r)[i]).value);
      // Late half against early half, both per 18 holes, and needing four whole rounds with shots (a nine-hole round is half).
      const sgMine = mineHoles.filter((r) => r.strokes_gained_total != null).reverse();
      const half = Math.floor(sgMine.length / 2);
      const sgOf = (r: ChRound) => r.strokes_gained_total;
      const change = effectiveCount(sgMine, sgOf) >= 4 ? (weightedMean(sgMine.slice(sgMine.length - half), sgOf) ?? 0) - (weightedMean(sgMine.slice(0, half), sgOf) ?? 0) : null;
      const changeSe = change == null ? null : windowChangeSe(sgMine.slice(sgMine.length - half), sgMine.slice(0, half), sgOf, 'sg');
      // The ranked dot plot's whiskers: each figure's own round values from the rounds it reads (no new read).
      const sample = (rs: ChRound[], pick: (r: ChRound) => number | null, kind: SpreadKind): ChRankSample => {
        const v = roundValues(rs, pick);
        return { n: v.n, se: meanSe(v.values, kind, v.n) };
      };
      const spread: ChRankSpread = {
        sg: sample(mineHoles, sgOf, 'sg'),
        legs: LEGS.map((_, i) => sample(mineHoles, (r) => sgLegs(r)[i] ?? null, 'sg')),
        score: sample(mine.filter((r) => r.total_score != null), (r) => r.total_score, 'score'),
      };
      // Newest scored round in the window, for the hover card (the grid never carried one: the card read "Last round —").
      const newest = mine.reduce<ChRound | null>((a, r) => (r.total_score != null && (a == null || r.round_date > a.round_date) ? r : a), null);
      const last = newest
        ? { score: newest.total_score as number, toPar: newest.score_to_par, label: [newest.course_name, shortDate(newest.round_date)].filter(Boolean).join(' \u00b7 ') }
        : null;
      return { id: p.id, name: fullName(p), rounds: mine.length, sgRounds: sgMine.length, legs, total: s.sgPerRound, change, changeSe, avg: s.avg, spread, last };
    })
    .filter((g) => g.rounds > 0);
}

/**
 * Most improved: each player's first five rounds of the season against their latest five, at least ten rounds; the
 * player whose average came down the most. `rounds` are oldest first, as Season bests holds them (a tie goes to the
 * earliest round), so the latest five are the list's end. `change` is latest minus first: negative is better.
 * Stats audit 2026-12-02 (P3): it compares to par per 18 holes, not gross score, so a season that moves from a par-70 course to a
 * par-72 one, or mixes in nine-hole rounds, is not read as getting worse. Only rounds with a to-par count.
 */
export function mostImproved(rounds: ChRound[]): { id: string; change: number } | null {
  let best: { id: string; change: number } | null = null;
  const toPar18 = (r: ChRound) => (r.score_to_par as number) * (18 / (r.holes_played && r.holes_played > 0 ? r.holes_played : 18));
  for (const [id, all] of groupByPlayer(rounds)) {
    const list = all.filter((r) => r.score_to_par != null);
    if (list.length < 10) continue;
    const first = mean(list.slice(0, 5).map(toPar18));
    const latest = mean(list.slice(-5).map(toPar18));
    if (first == null || latest == null) continue;
    const change = latest - first;
    if (change < 0 && (!best || change < best.change)) best = { id, change };
  }
  return best;
}

export function seasonBests(
  rounds: ChRound[],
  players: Array<{ id: string; first_name: string | null; last_name: string | null }>,
  cache: Map<string, ChRoundCache>,
  putts: { longest: { roundId: string; feet: number } | null; rounds: ChRound[] } | null,
): ChTeamStats['bests'] {
  const name = new Map(players.map((p) => [p.id, fullName(p)]));
  const out: ChTeamStats['bests'] = [];
  const meta = (r: ChRound) => [r.course_name, shortDate(r.round_date)].filter(Boolean).join(' · ');
  // Oldest first, as the player page's bests (stats-figures oldestFirst): a tie goes to the earliest round on both screens.
  const valid = rounds
    .filter((r) => name.has(r.player_id))
    .sort(oldestFirst);

  // DF-C-13: the low round is the lowest against par, as Team rounds' "Best" picks it (`team-rounds-shape.ts`), with the lower
  // score breaking a tie; a 70 at a par-70 is not better than a 71 at a par-72. A season with no to-par at all falls back to gross.
  const withPar = valid.filter((r) => r.total_score != null && r.score_to_par != null);
  const low = withPar.length
    ? withPar.reduce((m, r) => (r.score_to_par! < m.score_to_par! || (r.score_to_par === m.score_to_par && r.total_score! < m.total_score!) ? r : m))
    : [...valid].sort((a, b) => (a.total_score ?? 999) - (b.total_score ?? 999))[0];
  if (low?.total_score != null) {
    const tp = low.score_to_par;
    out.push({
      label: 'Low round',
      playerId: low.player_id,
      name: name.get(low.player_id)!,
      value: `${low.total_score}${tp != null ? ` (${tp === 0 ? 'E' : tp > 0 ? `+${tp}` : `−${Math.abs(tp)}`})` : ''}`,
      meta: meta(low),
      under: tp != null && tp < 0,
      roundId: low.id,
    });
  }
  const birdie = valid
    // Birdies only, as the Birdies per round card counts them.
    .map((r) => ({ r, n: cache.get(r.id)?.birdies ?? 0, known: cache.get(r.id)?.birdies != null }))
    .filter((x) => x.known)
    .sort((a, b) => b.n - a.n)[0];
  if (birdie && birdie.n > 0) {
    out.push({ label: 'Most birdies', playerId: birdie.r.player_id, name: name.get(birdie.r.player_id)!, value: String(birdie.n), meta: meta(birdie.r), roundId: birdie.r.id });
  }
  const sg = valid.filter((r) => r.strokes_gained_total != null).sort((a, b) => b.strokes_gained_total! - a.strokes_gained_total!)[0];
  if (sg) {
    const v = sg.strokes_gained_total!;
    out.push({ label: 'Best SG round', playerId: sg.player_id, name: name.get(sg.player_id)!, value: formatSigned(v), meta: meta(sg), roundId: sg.id });
  }
  // Longest putt made, from shot-level putting data (any countable round this season).
  if (putts) {
    const roundById = new Map(putts.rounds.filter((r) => name.has(r.player_id)).map((r) => [r.id, r]));
    const top = putts.longest && roundById.has(putts.longest.roundId) ? putts.longest : undefined;
    const r = top ? roundById.get(top.roundId) : undefined;
    if (top && r) out.push({ label: 'Longest putt made', playerId: r.player_id, name: name.get(r.player_id)!, value: `${Math.round(top.feet)} ft`, meta: meta(r), roundId: r.id });
  }
  const best = mostImproved(valid);
  if (best) {
    out.push({ label: 'Most improved', playerId: best.id, name: name.get(best.id)!, value: `−${formatFixed(Math.abs(best.change), 1)}`, meta: 'To par per 18, first five rounds to latest five' });
  }
  return out;
}
