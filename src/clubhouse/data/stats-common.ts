import 'server-only';
import { reviewTour } from './round-review-shape';
import type { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { PUTT_MAKE_BANDS, PUTT_REPORT_BAND_OF, puttMakeBandFor, type PuttMakeBandId, type PuttReportBandId } from '@/lib/golf/putt-make';
import { puttBandTourRate } from '@/lib/golf/benchmarks/putting';
import { fetchAllRowsTogether } from './paging';
import { chLogServer } from '../lib/track-server';
import { countsForScoring, lastTenFloor, loadSeasonRounds, seasonStartDate, type ChRound } from './season';
import { hasScore } from './stats-weight';
import { courseDisplayName, courseFilterKey } from './course-key';
import { holeRounds } from './round-scope';
import { coverageFloor, sgCounted, sgPolicy, type ChSgSourceRead } from './stats-sg-mix';
import {
  earlierCount,
  hasRange,
  PICK_LIST_MAX,
  previousRounds,
  previousWords,
  roundKind,
  selectRounds,
  type ChFilter,
  type ChFilterOptions,
  type ChFilterRow,
  type ChWindow,
} from './stats-filter';

export { parseWindow, type ChWindow } from './stats-filter';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const WINDOW_LABEL: Record<ChWindow, string> = {
  last10: 'Last 10 rounds',
  season: 'This season',
  qualifiers: 'Qualifier rounds',
};

/** A round as the filter reads it. Its course is the name it reads under (`courseDisplayName`: the linked library course's first). */
export function roundRow(r: ChRound): ChFilterRow {
  return { id: r.id, date: r.round_date.slice(0, 10), kind: roundKind(r.round_type), course: courseDisplayName(r) || null, holes: r.holes_played ?? 18 };
}

/**
 * One player's rounds under the filter, newest first: matched on type, round length (18 holes unless the filter says 9 or both),
 * course and time, then the picks, then the newest-ten cut (see stats-filter). Rounds posted as a total only are in (they are scores);
 * the hole-level figures take `holeRounds` of the result (round-scope).
 */
export function roundsInFilter(rounds: ChRound[], f: ChFilter, start: string = seasonStartDate()): ChRound[] {
  return selectRounds(rounds.filter(hasScore), f, start, roundRow);
}

/** The Stats redesign's default (clubhouse_stats_redesign_v1): practice rounds out, unless the filter names a type or picks rounds by hand ("Only these"). */
export function practiceCut(f: ChFilter): boolean {
  // All time is Fairway's basis (span.ts): every round type counts, practice too.
  return f.types.length === 0 && f.pick?.mode !== 'only' && f.span !== 'all';
}

/** Eligibility before applying the player's period and newest-N cut. */
export function playerScoringRounds(rounds: ChRound[], f: ChFilter): ChRound[] {
  if (practiceCut(f)) return rounds.filter(countsForScoring);
  return f.span === 'all' ? holeRounds(rounds) : rounds;
}

/** The matching rounds before the newest ten, for "vs previous 10", across seasons like the ten; null when the filter has no previous window or there are fewer than three. */
export function previousInFilter(rounds: ChRound[], f: ChFilter, start: string = seasonStartDate()): ChRound[] | null {
  return previousRounds(rounds.filter(hasScore), f, start, roundRow);
}

/** How many matching rounds come before the newest ten. */
export function earlierInFilter(rounds: ChRound[], f: ChFilter, start: string = seasonStartDate()): number {
  return earlierCount(rounds.filter(hasScore), f, start, roundRow);
}

/** Rounds from this season only (Last 10 and a custom range can load earlier ones; the season's own figures must not count them). */
export function seasonOnly(rounds: ChRound[], start: string = seasonStartDate()): ChRound[] {
  return rounds.filter((r) => r.round_date.slice(0, 10) >= start);
}

/**
 * Where the rounds read starts. Last 10 reads a rolling year back (`lastTenFloor`: the newest ten and the ten before them, across seasons,
 * Q-122); Season and Qualifiers read this season; a custom range reads from its own start when that is before the season (no bound when
 * the range has no start). Undefined is `loadSeasonRounds`' own default, the season.
 */
export function loadSince(f: ChFilter, start?: string, tz?: string): string | null | undefined {
  // All time reads every round there is, whatever window the address names (span.ts).
  if (f.span === 'all') return null;
  // `start`, the season's first day in the team's zone, stands for the season when given (owner decision 9); else the loader's default.
  if (hasRange(f)) {
    if (!f.from) return null;
    return f.from < (start ?? seasonStartDate()) ? f.from : start;
  }
  // Last 10's twelve months end on today in the team's zone when the caller knows it (stats audit 2026-12-02, P3).
  return f.window === 'last10' ? lastTenFloor(new Date(), tz) : start;
}

/** What the sheet can list: the loaded rounds of both lengths (newest first, cut at the list size), and the courses with how many rounds each. */
export function filterOptions(rounds: ChRound[], names?: Map<string, string>, start: string = seasonStartDate()): ChFilterOptions {
  const full = rounds.filter(hasScore);
  // One entry a course, keyed as the filter matches (`courseFilterKey`), named as its newest round reads (rounds come newest first):
  // "Finley GC" and "finley gc" are one course, and every round linked to one library course is under that course's name.
  const counts = new Map<string, { name: string; count: number }>();
  for (const r of full) {
    const name = courseDisplayName(r);
    const key = courseFilterKey(name);
    if (!key) continue;
    const c = counts.get(key);
    if (c) c.count += 1;
    else counts.set(key, { name, count: 1 });
  }
  return {
    rounds: full.slice(0, PICK_LIST_MAX).map((r) => ({ ...roundRow(r), score: r.total_score as number, player: names?.get(r.player_id) ?? null })),
    total: full.length,
    courses: [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    seasonStart: start,
  };
}

/** How strokes gained moved against the previous window: the chip's change, and the words when there is none to show. */
export interface ChSgChange {
  delta: number | null;
  /** "vs previous 10", "No earlier rounds", ...; empty when the window has no previous one by design (season, qualifiers). */
  context: string;
  /**
   * The standard error of the change (stats-signal `changeSe`, from both windows' per-18 round values): the chip is green or amber only
   * when the change clears it (decision Q4). Absent or null: the change is drawn in neutral ink, "No clear change".
   */
  se?: number | null;
}

/**
 * `earlier` is how many matching rounds come before the last N. Both means
 * need three rounds with shots (MIN_SG_ROUNDS), so "no earlier rounds" is
 * said only when there are none, and a thin earlier stretch says so instead.
 */
export function sgChange(current: number | null, previous: number | null, window: ChWindow, earlier: number, se: number | null = null, last = 10): ChSgChange {
  if (current != null && previous != null) return { delta: current - previous, context: previousWords(last), se };
  if (window !== 'last10' || current == null) return { delta: null, context: '' };
  return { delta: null, context: earlier <= 0 ? 'No earlier rounds' : 'Too few earlier rounds with shots' };
}

export interface ChRoundCache {
  round_id: string;
  greens_hit: number | null;
  greens_total: number | null;
  fairways_hit: number | null;
  fairways_total: number | null;
  total_putts: number | null;
  scramble_attempts: number | null;
  scrambles_converted: number | null;
  birdies: number | null;
  eagles: number | null;
  sand_attempts: number | null;
  sand_saves: number | null;
  three_putts: number | null;
  penalty_strokes: number | null;
  double_bogeys: number | null;
  triple_plus: number | null;
  pars?: number | null;
  bogeys?: number | null;
  /** Holes finished in one putt; like three-putts, read only when the round's putts were recorded (`cachedPutts`). */
  one_putts?: number | null;
}

const HOLE_COUNTS = ['eagles', 'birdies', 'pars', 'bogeys', 'double_bogeys', 'triple_plus'] as const;
const HOLE_LEVEL = ['birdies', 'eagles', 'scramble_attempts', 'scrambles_converted', 'sand_attempts', 'sand_saves', 'three_putts', 'double_bogeys', 'triple_plus'] as const;

/**
 * C-24(a): a cache row for a round with no hole scored (its totals only) holds zeros for every hole-level count, which an
 * average would read as "no birdies, no three-putts". When every score count is known and they add up to no hole, the
 * hole-level counts are unknown (null), not zero. Round-level totals (greens, fairways, putts) stay. Exported for the tests.
 */
export function withoutEmptyHoleCounts(row: ChRoundCache): ChRoundCache {
  const counts = HOLE_COUNTS.map((k) => row[k]);
  if (!counts.every((v) => typeof v === 'number') || counts.reduce<number>((a, v) => a + (v as number), 0) > 0) return row;
  const out = { ...row };
  for (const k of HOLE_LEVEL) out[k] = null;
  return out;
}

/** Per-round cached aggregates (GIR, fairways, scrambling, birdies...) keyed by round id. */
export async function loadRoundCache(
  supabase: Supabase,
  roundIds: string[],
  surface: string,
): Promise<{ byRound: Map<string, ChRoundCache>; error: boolean }> {
  const byRound = new Map<string, ChRoundCache>();
  // The chunks are independent, so they are read in parallel.
  const results = await Promise.all(
    chunkIds(roundIds).map((ids) =>
      supabase
        .from('golf_round_stats_cache')
        .select(
          'round_id, greens_hit, greens_total, fairways_hit, fairways_total, total_putts, scramble_attempts, scrambles_converted, birdies, eagles, sand_attempts, sand_saves, three_putts, one_putts, penalty_strokes, double_bogeys, triple_plus, pars, bogeys',
        )
        .in('round_id', ids),
    ),
  );
  for (const { data, error } of results) {
    if (error) {
      chLogServer(surface, 'roundCache', error);
      // Nothing, not the chunks read so far: a partial map drew greens and putts from some rounds under a notice that
      // says they are missing (audit 2026-10-31).
      return { byRound: new Map(), error: true };
    }
    for (const row of data ?? []) byRound.set(row.round_id, withoutEmptyHoleCounts(row));
  }
  return { byRound, error: false };
}

/**
 * A round's putts, or its three-putts, from its cache row: none when the round has no putt recorded. The cache
 * (update_round_stats_cache) writes 0 putts for a round whose holes carry no putt count: recompute_golf_round_totals writes 0 to
 * golf_rounds.total_putts today, NULL once 20261017110000 is applied, and the cache falls back to the holes' own sum (0) either
 * way. The Fairway pages leave such a round out of putts per round (calculatePuttsPerRound, aggregateCountableRounds: putts > 0),
 * so a zero here is "not recorded", never a round holed in no putts. Three-putts follow: no putts recorded, no three-putt count.
 */
export function cachedPutts(c: ChRoundCache | undefined, key: 'total_putts' | 'three_putts' | 'one_putts' = 'total_putts'): number | null {
  if (!c || typeof c.total_putts !== 'number' || c.total_putts <= 0) return null;
  const v = c[key];
  return typeof v === 'number' ? v : null;
}

/** Aggregate rate over rounds, weighting by attempts (never a mean of percentages). */
export function rate(rows: ChRoundCache[], made: keyof ChRoundCache, total: keyof ChRoundCache): number | null {
  let m = 0;
  let t = 0;
  for (const r of rows) {
    const a = r[made];
    const b = r[total];
    if (typeof a === 'number' && typeof b === 'number' && b > 0) {
      m += a;
      t += b;
    }
  }
  return t > 0 ? (m / t) * 100 : null;
}

/** The counts `rate` pools: made over chances, over the same rows. For Ask, which says the attempts beside every rate; not drawn. */
export function rateCount<U extends string>(rows: ChRoundCache[], made: keyof ChRoundCache, total: keyof ChRoundCache, unit: U, noun: string): { n: number; made: number; unit: U; noun: string } {
  let m = 0;
  let t = 0;
  for (const r of rows) {
    const a = r[made];
    const b = r[total];
    if (typeof a === 'number' && typeof b === 'number' && b > 0) {
      m += a;
      t += b;
    }
  }
  return { n: t, made: m, unit, noun };
}

/**
 * The sample a rate rests on, in its floor's unit (A7): `round` counts the rounds with a chance at it (fairways, greens),
 * `chance` the chances themselves (scrambles, bunker shots).
 */
export function rateSample(rows: ChRoundCache[], total: keyof ChRoundCache, unit: 'round' | 'chance'): number {
  let n = 0;
  for (const r of rows) {
    const t = r[total];
    if (typeof t === 'number' && t > 0) n += unit === 'round' ? 1 : t;
  }
  return n;
}

export type ChTour = 'pga' | 'lpga';

/**
 * The Tour's average for each metric from golf_pga_standards (`pga_tour_value`, which holds the LPGA
 * value on an LPGA row), for the team's own tour only: a women's team is never graded against the
 * men's values, and a metric the tour has no value for has no benchmark (Q-88: never D1, always Tour).
 */
export async function loadTourBenchmarks(supabase: Supabase, tour: ChTour, surface: string): Promise<Map<string, number>> {
  return (await readTourBenchmarks(supabase, tour, surface)).bench;
}

/** `loadTourBenchmarks` with its failure told apart from a tour with no rows: `error` when the read failed (logged). */
export async function readTourBenchmarks(supabase: Supabase, tour: ChTour, surface: string): Promise<{ bench: Map<string, number>; error: boolean }> {
  const { values, error } = await readTourStandards(supabase, tour, surface);
  return { bench: values, error };
}

/** A golf_pga_standards row as a grade reads it; `source_url` exists once migration 20261115223000 is applied. */
type TourStandardRow = { metric_id: string; pga_tour_value: number | string | null; source_url?: string | null; season?: string; display_label?: string };

/**
 * Whether a standards row may grade a figure (SC-08): only one that names the page its value comes from. A null `source_url` is
 * a row nobody has sourced, so its figure shows without a grade. A row read before the column existed has no `source_url` key
 * at all and grades as it always has, so the app can ship before the migration.
 */
export function gradesAgainstTour(row: { source_url?: string | null }): boolean {
  if (row.source_url === undefined) return true;
  return typeof row.source_url === 'string' && row.source_url.startsWith('https://');
}

export interface PlayerStandardSource {
  label: string;
  season: string;
  url: string;
}

export function playerStandardSource(row: TourStandardRow, tour: ChTour): PlayerStandardSource | null {
  const season = row.season?.trim();
  if (!row.source_url || !season || !/\d{4}/.test(season)) return null;
  try {
    const url = new URL(row.source_url);
    const domain = tour === 'lpga' ? 'lpga.com' : 'pgatour.com';
    if (url.protocol !== 'https:' || url.username || url.password || !(url.hostname === domain || url.hostname.endsWith('.' + domain))) return null;
    return { label: row.display_label || row.metric_id, season, url: url.href };
  } catch {
    return null;
  }
}

/**
 * The Tour's value for each metric that may grade a figure, for one tour: the one read behind every Tour grade in Clubhouse
 * (Stats, Home, CoachHelm). `select('*')` so it never names a column that may not be there yet (recruiting.ts does the same).
 * `error` when the read failed (logged under `surface`).
 */
export async function readTourStandards(supabase: Supabase, tour: ChTour, surface: string, playerSources?: Map<string, PlayerStandardSource>): Promise<{ values: Map<string, number>; error: boolean }> {
  const values = new Map<string, number>();
  const { data, error } = await supabase.from('golf_pga_standards').select('*').eq('tour', tour);
  if (error) {
    chLogServer(surface, 'tourBenchmarks', error);
    return { values, error: true };
  }
  for (const r of (data ?? []) as TourStandardRow[]) {
    if (!gradesAgainstTour(r)) continue;
    const v = r.pga_tour_value == null ? null : Number(r.pga_tour_value);
    if (v == null || !Number.isFinite(v)) continue;
    values.set(r.metric_id, v);
    // The individual profile also links the source, where the row names a season and the tour's own site.
    // A row without both still grades: which rows grade is `gradesAgainstTour`'s call, the same on every screen.
    const source = playerSources ? playerStandardSource(r, tour) : null;
    if (source) playerSources?.set(r.metric_id, source);
  }
  return { values, error: false };
}

export function tourForGender(gender: string | null | undefined): ChTour {
  return gender === 'womens' || gender === 'women' || gender === 'female' ? 'lpga' : 'pga';
}

/** The columns a team read selects so `teamTour` can name its Tour: the gender, and the team's own strokes gained baseline. */
export const TEAM_TOUR_COLUMNS = 'gender, golf_team_settings(sg_baseline)';

type TeamTourRow = { gender?: string | null; golf_team_settings?: { sg_baseline?: string | null } | Array<{ sg_baseline?: string | null }> | null };

/**
 * The Tour a team's strokes gained is measured against (DF-P-13): its own baseline (`golf_team_settings.sg_baseline`, which recomputes
 * the stored figures when it changes), else its gender's. The round review reads the same rule (`reviewTour`), so Home, Stats, Roster,
 * CoachHelm and the review never name two Tours for one team. A settings row the reader cannot see reads as no baseline.
 */
export function teamTour(team: TeamTourRow | null | undefined): ChTour {
  const settings = Array.isArray(team?.golf_team_settings) ? team?.golf_team_settings[0] : team?.golf_team_settings;
  return reviewTour(tourForGender(team?.gender), settings?.sg_baseline ?? null);
}

/** Monday (UTC date string) of the week a calendar date falls in. */
export function weekOf(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function weekLabel(monday: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${monday}T12:00:00Z`));
}

export interface ChPuttRow {
  roundId: string;
  feet: number;
  made: boolean;
}

export interface ChPuttBand {
  label: string;
  made: number;
  attempts: number;
  /** The Tour's make rate for the band; null where the tour has none. */
  bench: number | null;
}

interface PuttBandDef {
  label: string;
  /** The shared fine bands (`@/lib/golf/putt-make`, cut (lo, hi]) this band is made of: one for the nine, several for the six. */
  fine: readonly PuttMakeBandId[];
  /** The golf_pga_standards metric whose Tour make rate grades this band; null where the tour publishes none. */
  metric: string | null;
}

/** "3–5 ft", "35+ ft": a band's name from the shared edges, so a label can never disagree with the cut. */
function bandLabel(lo: number, hi: number | null): string {
  return hi === null ? `${lo}+ ft` : `${lo}–${hi} ft`;
}

const fineBand = (id: PuttMakeBandId) => PUTT_MAKE_BANDS.find((b) => b.id === id)!;

function bandDef(fine: readonly PuttMakeBandId[], metric: string | null): PuttBandDef {
  const lo = fineBand(fine[0]!).lo;
  const hi = fineBand(fine[fine.length - 1]!).hi;
  return { label: bandLabel(lo, hi), fine, metric };
}

/** The Tour standard (golf_pga_standards metric) for each of the six reporting bands; the Tour publishes none for 0–3 ft. */
const TOUR_METRIC_OF: Record<PuttReportBandId, string | null> = {
  '0_3': null,
  '3_5': 'putts_made_3_5ft_pct',
  '5_10': 'putts_made_5_10ft_pct',
  '10_15': 'putts_made_10_15ft_pct',
  '15_25': 'putts_made_15_25ft_pct',
  '25_plus': 'putts_made_25_plus_ft_pct',
};

/** Make rate by distance in the bands golf_pga_standards grades (3–5 up to 25+), so a band's Tour mark is the same distances. */
export const PUTT_BANDS: PuttBandDef[] = (Object.keys(TOUR_METRIC_OF) as PuttReportBandId[]).map((id) =>
  bandDef(
    PUTT_MAKE_BANDS.filter((b) => PUTT_REPORT_BAND_OF[b.id] === id).map((b) => b.id),
    TOUR_METRIC_OF[id],
  ),
);

/**
 * The calculator's nine bands (Putting by distance on the production page). The Tour publishes five standards, so
 * 15–20 and 20–25 ft are graded against the 15–25 standard and the last three against the 25+ standard, as
 * production's own table does; 0–3 ft has none.
 */
export const PUTT_BANDS_NINE: PuttBandDef[] = PUTT_MAKE_BANDS.map((b) => bandDef([b.id], TOUR_METRIC_OF[PUTT_REPORT_BAND_OF[b.id]]));

/**
 * The putts in `rows` counted into the bands, with each band's Tour make rate where there is one: the Tour's rate at the
 * distances these putts were from, putt by putt (SC-08, `puttBandTourRate`), not the band's plain average.
 */
export function bandPutts(rows: ChPuttRow[], bench: Map<string, number>, bands: PuttBandDef[] = PUTT_BANDS): ChPuttBand[] {
  return bands.map((b) => {
    const inBand = rows.filter((r) => b.fine.includes(puttMakeBandFor(r.feet)));
    const tour = b.metric ? (bench.get(b.metric) ?? null) : null;
    return {
      label: b.label,
      attempts: inBand.length,
      made: inBand.filter((r) => r.made).length,
      bench: tour == null || !b.metric ? null : puttBandTourRate(b.metric, tour, inBand.map((r) => r.feet)),
    };
  });
}

/** PostgREST PGRST202 (no such function in the schema cache) or Postgres 42883 (undefined_function): a migration not applied yet. */
function isMissingFunction(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'PGRST202' || code === '42883';
}

/**
 * The putts `golf_round_putts` returns (`[round_id, feet, made]`, in shot id order) as the rows `loadPutts` keeps: the same
 * 0 to 120 ft test the paged read applied here, so a row the function let through and this would not is still left out.
 */
export function puttRowsOf(data: unknown): ChPuttRow[] {
  const rows: ChPuttRow[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    if (!Array.isArray(r)) continue;
    const [roundId, rawFeet, made] = r as [unknown, unknown, unknown];
    if (rawFeet == null || made == null) continue;
    const feet = Number(rawFeet);
    if (Number.isFinite(feet) && feet >= 0 && feet <= 120) rows.push({ roundId: String(roundId), feet, made: !!made });
  }
  return rows;
}

/**
 * Every putt with a distance and a result on these rounds: one `golf_round_putts` call a chunk of round ids (migration
 * 20261216153200), which returns the putts as one value, so nothing pages past PostgREST's 1,000-row cap (Sentry
 * JAVASCRIPT-NEXTJS-17K: three pages a read before). Same rows in the same order as the paged read; that read
 * (`loadPuttsPaged`) is still used while the function is missing.
 */
export async function loadPutts(supabase: Supabase, roundIds: string[]): Promise<{ rows: ChPuttRow[]; error: boolean }> {
  const results = await Promise.all(chunkIds(roundIds).map((ids) => supabase.rpc('golf_round_putts', { p_round_ids: ids })));
  if (results.some((res) => isMissingFunction(res.error))) return loadPuttsPaged(supabase, roundIds);
  const rows: ChPuttRow[] = [];
  for (const res of results) {
    if (res.error) {
      chLogServer('stats', 'putts', res.error, 'stats_analytics');
      return { rows: [], error: true };
    }
    rows.push(...puttRowsOf(res.data));
  }
  return { rows, error: false };
}

/**
 * `loadPutts` as table reads: in parallel chunks, each chunk's pages together (`fetchAllRowsTogether`). The fallback while
 * `golf_round_putts` is not in the database, and the reference its parity test holds the function's answer to.
 */
export async function loadPuttsPaged(supabase: Supabase, roundIds: string[]): Promise<{ rows: ChPuttRow[]; error: boolean }> {
  const rows: ChPuttRow[] = [];
  // The chunks are independent, so they are read in parallel.
  const results = await Promise.all(
    chunkIds(roundIds).map((ids) =>
      fetchAllRowsTogether<{ round_id: string; putt_distance_feet: number | null; putt_made: boolean | null }>(
        (from, to) =>
          supabase
            .from('golf_shots')
            .select('round_id, putt_distance_feet, putt_made')
            .in('round_id', ids)
            .not('putt_distance_feet', 'is', null)
            .not('putt_made', 'is', null)
            .order('id', { ascending: true })
            .range(from, to),
        undefined,
        { table: 'golf_shots', action: 'clubhouse.stats.putts', feature: 'stats_analytics', sport: 'golf' },
      ),
    ),
  );
  for (const res of results) {
    if (res.error) {
      chLogServer('stats', 'putts', res.error, 'stats_analytics');
      return { rows: [], error: true };
    }
    for (const r of res.data ?? []) {
      const feet = Number(r.putt_distance_feet);
      if (Number.isFinite(feet) && feet >= 0 && feet <= 120) rows.push({ roundId: r.round_id, feet, made: !!r.putt_made });
    }
  }
  return { rows, error: false };
}

/**
 * Which of these rounds had their strokes gained measured from shots (stats-sg-mix.ts): the rest, where they carry a figure, were
 * estimated from the scorecard or tracked on too few holes. A usable shot is `recalculate_round_strokes_gained`'s own filter; a round
 * counts as measured only when enough of its holes carry one (S3: 14 of 18, 7 of 9, `coverageFloor`). The function itself measures a
 * round from one shot, so a round below the floor still holds shot-based figures; the app leaves them out of every average.
 *
 * Cheap on purpose: the first pass asks only for each hole's first shot (18 rows a round at most, where a full round has about 74 usable
 * shots), which settles nearly every fully tracked round. Only the rounds it did not settle are asked again without that narrowing (a
 * hole whose first shot was not usable may have a later one), and a round with no shot rows answers that with no row at all.
 * `tracked` is how many holes carry a usable shot, for every round that has any. Read failed: `error`, and nothing is claimed.
 * Plain ids are read as 18-hole rounds.
 *
 * One `golf_round_tracked_holes` call a chunk of round ids (migration 20261216153200) answers both passes at once: for each round,
 * the holes whose first shot is usable and the holes with any usable shot (`measuredFromTrackedHoles` reads them as the two passes
 * did). Before, each pass was table reads paged past PostgREST's 1,000-row cap (Sentry JAVASCRIPT-NEXTJS-17K). While the function is
 * missing the paged reads (`loadMeasuredRoundsPaged`) answer instead.
 */
export async function loadMeasuredRounds(
  supabase: Supabase,
  rounds: readonly (string | Pick<ChRound, 'id' | 'holes_played'>)[],
  surface: string,
): Promise<{ ids: Set<string>; tracked: Map<string, number>; error: boolean }> {
  const holesOf = roundHoles(rounds);
  const all = [...holesOf.keys()];
  if (!all.length) return { ids: new Set(), tracked: new Map(), error: false };
  const failed = { ids: new Set<string>(), tracked: new Map<string, number>(), error: true };
  // This read only words a figure; it must never take the page, or Ask's answer, down with it.
  try {
    const results = await Promise.all(chunkIds(all).map((ids) => supabase.rpc('golf_round_tracked_holes', { p_round_ids: ids })));
    if (results.some((res) => isMissingFunction(res.error))) return loadMeasuredRoundsPaged(supabase, rounds, surface);
    const counts: ChTrackedHoles[] = [];
    for (const res of results) {
      if (res.error) {
        chLogServer(surface, 'sgMeasured', res.error, 'stats_analytics');
        return failed;
      }
      counts.push(...trackedHolesOf(res.data));
    }
    return { ...measuredFromTrackedHoles(holesOf, counts), error: false };
  } catch (err) {
    chLogServer(surface, 'sgMeasured', err, 'stats_analytics');
    return failed;
  }
}

/** Each round's holes played (null: unknown, read as 18), as `loadMeasuredRounds` takes its rounds; a repeated plain id keeps the first. */
function roundHoles(rounds: readonly (string | Pick<ChRound, 'id' | 'holes_played'>)[]): Map<string, number | null> {
  const holesOf = new Map<string, number | null>();
  for (const r of rounds) {
    if (typeof r === 'string') holesOf.set(r, holesOf.get(r) ?? null);
    else holesOf.set(r.id, r.holes_played ?? null);
  }
  return holesOf;
}

/** One round's answer from `golf_round_tracked_holes`: holes with a usable first shot, and holes with any usable shot. */
export interface ChTrackedHoles {
  roundId: string;
  first: number;
  any: number;
}

/** `golf_round_tracked_holes`' jsonb (`[{ round_id, first, any }]`) as rows; anything else in it is skipped. */
export function trackedHolesOf(data: unknown): ChTrackedHoles[] {
  const out: ChTrackedHoles[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const row = r as { round_id?: unknown; first?: unknown; any?: unknown } | null;
    if (!row || typeof row.round_id !== 'string') continue;
    out.push({ roundId: row.round_id, first: Number(row.first) || 0, any: Number(row.any) || 0 });
  }
  return out;
}

/**
 * The two passes of the paged read, from the counts: a round whose first-shot holes reach its floor (`coverageFloor`) was settled by
 * the first pass and is tracked at that count; any other round was read again without the first-shot narrowing, so it is tracked at
 * its any-shot count (a superset of the first pass's holes). A round is measured when its tracked count reaches the floor, and is in
 * `tracked` when it has any usable shot at all, as the paged read left it.
 */
export function measuredFromTrackedHoles(
  holesOf: ReadonlyMap<string, number | null>,
  counts: readonly ChTrackedHoles[],
): { ids: Set<string>; tracked: Map<string, number> } {
  const tracked = new Map<string, number>();
  for (const c of counts) {
    if (!holesOf.has(c.roundId)) continue;
    const n = c.first >= coverageFloor(holesOf.get(c.roundId)) ? c.first : c.any;
    if (n > 0) tracked.set(c.roundId, n);
  }
  const ids = new Set([...holesOf.keys()].filter((id) => (tracked.get(id) ?? 0) >= coverageFloor(holesOf.get(id))));
  return { ids, tracked };
}

/**
 * `loadMeasuredRounds` as table reads, a first-shots pass and then a pass over the rounds it did not settle, each paged
 * (`fetchAllRowsTogether`). The fallback while `golf_round_tracked_holes` is not in the database, and the reference its parity test
 * holds the function's answer to.
 */
export async function loadMeasuredRoundsPaged(
  supabase: Supabase,
  rounds: readonly (string | Pick<ChRound, 'id' | 'holes_played'>)[],
  surface: string,
): Promise<{ ids: Set<string>; tracked: Map<string, number>; error: boolean }> {
  const holesOf = roundHoles(rounds);
  const holesSeen = new Map<string, Set<number>>();
  const pass = async (wanted: readonly string[], firstShots: boolean): Promise<boolean> => {
    const results = await Promise.all(
      chunkIds([...wanted]).map((chunk) =>
        fetchAllRowsTogether<{ round_id: string; hole_number: number | null; distance_to_hole_after: number | null; putt_made: boolean | null; result: string | null }>(
          (from, to) => {
            let q = supabase
              .from('golf_shots')
              .select('round_id, hole_number, distance_to_hole_after, putt_made, result')
              .in('round_id', chunk)
              .not('shot_type', 'is', null)
              .not('lie_before', 'is', null)
              .gt('distance_to_hole_before', 0);
            if (firstShots) q = q.eq('shot_number', 1);
            return q.order('id', { ascending: true }).range(from, to);
          },
          undefined,
          { table: 'golf_shots', action: `clubhouse.${surface}.sgMeasured`, feature: 'stats_analytics', sport: 'golf' },
        ),
      ),
    );
    for (const res of results) {
      if (res.error) {
        chLogServer(surface, 'sgMeasured', res.error, 'stats_analytics');
        return false;
      }
      // The function's last condition, checked here so the query stays three plain filters: the shot has an end.
      for (const r of res.data ?? []) {
        if (!(r.distance_to_hole_after != null || r.putt_made === true || r.result === 'holed' || r.result === 'hole')) continue;
        if (r.hole_number == null) continue;
        const seen = holesSeen.get(r.round_id) ?? new Set<number>();
        seen.add(r.hole_number);
        holesSeen.set(r.round_id, seen);
      }
    }
    return true;
  };
  const covered = (id: string) => (holesSeen.get(id)?.size ?? 0) >= coverageFloor(holesOf.get(id));
  const failed = { ids: new Set<string>(), tracked: new Map<string, number>(), error: true };
  const all = [...holesOf.keys()];
  if (!all.length) return { ids: new Set(), tracked: new Map(), error: false };
  // This read only words a figure; it must never take the page, or Ask's answer, down with it.
  try {
    if (!(await pass(all, true))) return failed;
    const rest = all.filter((id) => !covered(id));
    if (rest.length && !(await pass(rest, false))) return failed;
    const tracked = new Map([...holesSeen].map(([id, holes]) => [id, holes.size] as const));
    return { ids: new Set(all.filter(covered)), tracked, error: false };
  } catch (err) {
    chLogServer(surface, 'sgMeasured', err, 'stats_analytics');
    return failed;
  }
}

const sgHoleRounds = (rounds: readonly ChRound[]) => holeRounds([...rounds]).filter((r) => r.strokes_gained_total != null);

/**
 * The policy on estimated strokes gained, applied where the rounds are loaded, so every figure a loader works out afterwards follows
 * it without a change of its own. Under `include` (today) nothing is read and the rounds come back untouched: the caller reads the
 * split for its window alongside its other reads (`sgSourceFor`). Under `exclude` the split is read here for every loaded round, and
 * the estimated ones come back with no strokes gained.
 */
export async function sgPolicyAtSource<T extends ChRound>(supabase: Supabase, rounds: readonly T[], surface: string): Promise<{ rounds: T[]; early: ChSgSourceRead | null }> {
  if (sgPolicy.estimated === 'include') return { rounds: rounds as T[], early: null };
  const measured = await loadMeasuredRounds(supabase, sgHoleRounds(rounds), surface);
  const out = sgCounted(rounds, measured);
  return { rounds: out.rounds, early: { measured: measured.ids, dropped: out.dropped, error: measured.error, tracked: measured.tracked } };
}

/**
 * The policy applied to rounds already read (`loadSeasonRounds`), for a loader whose other reads (holes, per-round stats) start
 * from the raw rounds so the measured-shots read runs beside them instead of before them. The rounds' ids and order are the
 * same either way; only the strokes gained fields of rounds that were not measured come back empty.
 */
export async function applySgPolicy(
  supabase: Supabase,
  read: Readonly<{ rounds: ChRound[]; error: boolean }>,
  surface: string,
): Promise<{ rounds: ChRound[]; error: boolean; sgEarly: ChSgSourceRead | null; sgUnknown: boolean }> {
  if (read.error) return { rounds: read.rounds, error: true, sgEarly: null, sgUnknown: false };
  const policy = await sgPolicyAtSource(supabase, read.rounds, surface);
  return { rounds: policy.rounds, error: false, sgEarly: policy.early, sgUnknown: !!policy.early?.error };
}

/** S3: a round whose strokes gained was left out because too few of its holes were shot-tracked ("tracked N of 18"). */
export interface ChSgTracked {
  n: number;
  of: number;
}

/**
 * A round card's strokes gained, as the policy left it: a card drawn from the raw rounds never shows an estimate the figures dropped.
 * With the policy's read (`early`), a round dropped for coverage (some holes tracked, fewer than the floor) also carries `sgTracked`.
 */
export function sgAsCounted<T extends { id: string; sg: number | null; sgTracked?: ChSgTracked }>(
  rows: readonly T[],
  counted: readonly Pick<ChRound, 'id' | 'strokes_gained_total' | 'holes_played'>[],
  early?: ChSgSourceRead | null,
): T[] {
  const byId = new Map(counted.map((r) => [r.id, r] as const));
  return rows.map((row) => {
    const round = byId.get(row.id);
    if (!round) return row;
    const n = early && !early.error && early.dropped.has(row.id) ? early.tracked?.get(row.id) : undefined;
    const tracked = n != null && n > 0 ? { sgTracked: { n, of: round.holes_played === 9 ? 9 : 18 } } : {};
    return { ...row, sg: round.strokes_gained_total ?? null, ...tracked };
  });
}

/**
 * The season's rounds with the strokes gained policy already applied (S2, stats audit 2026-12-02): `loadSeasonRounds`, then
 * `sgPolicyAtSource`, so a screen outside Stats (Coach Home, Player Home, Roster, CoachHelm's season figures, Ask) draws the same strokes
 * gained Stats does for the same player. `sgEarly` is the measured read (`sgSourceFor` takes it); `sgUnknown` is true when that read
 * failed, so the figures keep their stored values and the screen can say "SG basis unknown" (S10). `teamId` scopes the read to one team
 * (see `loadSeasonRounds`); the screens leave it out.
 */
export async function loadSgRounds(
  supabase: Supabase,
  playerIds: string[],
  opts: { surface: string; since?: string | null; teamId?: string },
): Promise<{ rounds: ChRound[]; error: boolean; sgEarly: ChSgSourceRead | null; sgUnknown: boolean }> {
  return applySgPolicy(supabase, await loadSeasonRounds(supabase, playerIds, opts), opts.surface);
}

/** The split for a window's rounds: the one `sgPolicyAtSource` already read, or a read of just these rounds. Pass it to `sgMixOf`. */
export async function sgSourceFor(supabase: Supabase, early: ChSgSourceRead | null, windowRounds: readonly ChRound[], surface: string): Promise<ChSgSourceRead> {
  if (early) return early;
  const measured = await loadMeasuredRounds(supabase, sgHoleRounds(windowRounds), surface);
  return { measured: measured.ids, dropped: new Set(), error: measured.error };
}

/**
 * The longest putt made on these rounds (the season's best on Team stats): one row from the database (made, a distance of 0 to 120 feet,
 * the longest) instead of every putt of the season to find it. A tie goes to the lowest round id, then the lowest shot id, in the database and
 * across chunks alike, so the answer does not depend on how the rounds were chunked or which chunk answered first. Null when none was made;
 * `error` when the read failed (the best is then left out and logged, never shown as zero). The rows are compared here too, so a source that
 * returns more than one still answers right.
 */
export async function loadLongestPutt(supabase: Supabase, roundIds: string[]): Promise<{ longest: ChPuttRow | null; error: boolean }> {
  const results = await Promise.all(
    chunkIds(roundIds).map((ids) =>
      supabase
        .from('golf_shots')
        .select('round_id, putt_distance_feet, putt_made')
        .in('round_id', ids)
        .eq('putt_made', true)
        .gte('putt_distance_feet', 0)
        .lte('putt_distance_feet', 120)
        .order('putt_distance_feet', { ascending: false })
        .order('round_id', { ascending: true })
        .order('id', { ascending: true })
        .limit(1),
    ),
  );
  let longest: ChPuttRow | null = null;
  for (const res of results) {
    if (res.error) {
      chLogServer('stats', 'longestPutt', res.error, 'stats_analytics');
      return { longest: null, error: true };
    }
    for (const r of res.data ?? []) {
      const feet = Number(r.putt_distance_feet);
      if (r.putt_made && Number.isFinite(feet) && feet >= 0 && feet <= 120 && (!longest || feet > longest.feet || (feet === longest.feet && r.round_id < longest.roundId))) {
        longest = { roundId: r.round_id, feet, made: true };
      }
    }
  }
  return { longest, error: false };
}
