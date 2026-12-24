import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { isCountableRound } from '@/lib/golf/round-countable';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { chLogServer } from '../lib/track-server';
import { readTeamTimezone } from './team-timezone';
import { seasonLabelOf } from '../lib/season-start';
import { isoDay } from '../lib/dates';
import { deltaTone, halvesChange, mean } from '../lib/stats-signal';
import { countsInAverages, hasHoleScores, isTotalOnlyCountable } from './round-scope';
import { spanKeepsPractice, spanKeepsTotalOnly, type ChSpan } from './span';

/**
 * Season rounds, shared by every Clubhouse screen so a player's average,
 * form and strokes gained read the same on Home, Roster and Stats.
 *
 * Season: 1 August to 31 July (the college golf year, same as dashboard-data).
 * Countable: isCountableRound (every hole scored), plus rounds posted as a total only (Q-123, round-scope.ts), which count in
 * the score figures and carry `total_only` so the hole-level ones leave them out. Averages and form use 18-hole rounds only.
 * "Last 10" reads past the season start (Q-122): `lastTenFloor`, the bound `loadSince` gives the loader.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ChRound {
  id: string;
  player_id: string;
  /** When the round was posted: orders two rounds on the same day (`newestFirst`, stats audit 2026-12-02 P3). Absent on a fixture. */
  created_at?: string | null;
  /** The course's row, when the round has one (Team's Course tab groups by it). Optional: a fixture or an older row has none. */
  course_id?: string | null;
  course_name: string | null;
  /** The linked library course's name (`golf_courses.name`), the name a course reads under (`course-key.ts`). Absent on a fixture. */
  course_library_name?: string | null;
  tees_played: string | null;
  round_date: string;
  round_type: string | null;
  total_score: number | null;
  score_to_par: number | null;
  front_nine: number | null;
  back_nine: number | null;
  holes_played: number | null;
  total_putts: number | null;
  total_gir: number | null;
  total_gir_possible: number | null;
  total_fairways_hit: number | null;
  total_fairways: number | null;
  strokes_gained_total: number | null;
  strokes_gained_tee: number | null;
  strokes_gained_approach: number | null;
  strokes_gained_around_green: number | null;
  strokes_gained_putting: number | null;
  /**
   * Posted as a total only (no nines, no holes): counts in the score figures, never in a hole-level one (Q-123). Set by
   * `loadSeasonRounds`; a round without it has its holes (every other round row, including a fixture, is read that way).
   */
  total_only?: true;
}

// `course_library`: the linked course's own name, so a course reads and groups under one name (`courseDisplayName`).
const ROUND_COLUMNS =
  'id, player_id, course_id, course_name, course_library:golf_courses(name), tees_played, round_date, created_at, round_type, total_score, score_to_par, front_nine, back_nine, holes_played, total_putts, total_gir, total_gir_possible, total_fairways_hit, total_fairways, strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting';

/**
 * Whether a round counts in averages (START_HERE's shared values table): true when `round_type` is null or names anything but
 * practice. The rule is `countsInAverages` (round-scope.ts, DF-C-18), which every reader shares. Latest rounds lists every round;
 * Stats' pressure gap and by-type row keep the uncut window. An unknown type reads as practice.
 */
export function countsForScoring(r: { round_type: string | null }): boolean {
  return countsInAverages(r);
}

/**
 * The rounds a figure reads on a span (span.ts). The season: practice out (`countsForScoring`). All time, Fairway's basis: every round type in,
 * and no round posted as a total only (Fairway's `isCountableRound` reads none). Order is kept.
 */
export function roundsForSpan<T extends { round_type: string | null; total_only?: true }>(rounds: readonly T[], span?: ChSpan): T[] {
  return rounds.filter((r) => (spanKeepsPractice(span) || countsForScoring(r)) && (spanKeepsTotalOnly(span) || hasHoleScores(r)));
}

export const TREND_LENGTH = 7;
export const MIN_SG_ROUNDS = 3;

/** The zone a season turns in when the team's own isn't to hand: the one the rest of Clubhouse falls back to. */
export const SEASON_DEFAULT_TZ = 'America/New_York';

/**
 * The season's first day: 1 August of this year from August on, else of last year, counted on the team's calendar (B13):
 * `now`'s date in `tz`, not the server's (UTC on Vercel, which turned the season about four hours early for an Eastern
 * team). The SQL readers still use CURRENT_DATE; moving them is C10, held.
 */
export function seasonStartDate(now = new Date(), tz: string = SEASON_DEFAULT_TZ): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric' }).formatToParts(now);
  const year = Number(parts.find((x) => x.type === 'year')!.value);
  const month = Number(parts.find((x) => x.type === 'month')!.value);
  return `${month >= 8 ? year : year - 1}-08-01`;
}

/**
 * The season shown on Roster, Team Hub and Team stats: "2026–27" from 1 August in the team's zone (F-0002). Computed, never
 * the free-text `golf_teams.season` a coach typed once in Settings, which never turned over ("2025-26" in October 2026).
 */
export function currentSeasonLabel(now = new Date(), tz: string = SEASON_DEFAULT_TZ): string {
  return seasonLabelOf(seasonStartDate(now, tz));
}

/**
 * The team's time zone, for the season's turn (owner decision 9: the season from 1 August in the team's zone). A failed read or a
 * value that isn't a real zone falls back to the product's default, logged, so a season is never turned on the server's UTC.
 */
export async function loadTeamZone(supabase: Supabase, teamId: string, surface: string): Promise<string> {
  const { data, error } = await readTeamTimezone(supabase, teamId);
  if (error) chLogServer(surface, 'timezone', error);
  return getValidTimezone(data?.timezone ?? null);
}

/** How far back "Last 10" reads (Q-122): a rolling year, which always reaches the season start (1 August is never more than 365 days back). */
export const LAST_TEN_MONTHS = 12;

/**
 * Newest round first (stats audit 2026-12-02, P3): by day, then by when it was posted (a player's second round of a day is the newer,
 * a round with no posting time after one with), then by id so the order never changes between reads. `oldestFirst` is its mirror
 * on day and posting time; the id still breaks the last tie the same way.
 */
const postedAt = (r: { created_at?: string | null }) => r.created_at ?? '';
export function newestFirst(a: Pick<ChRound, 'id' | 'round_date' | 'created_at'>, b: Pick<ChRound, 'id' | 'round_date' | 'created_at'>): number {
  if (a.round_date !== b.round_date) return a.round_date < b.round_date ? 1 : -1;
  if (postedAt(a) !== postedAt(b)) return postedAt(a) < postedAt(b) ? 1 : -1;
  return a.id.localeCompare(b.id);
}
export function oldestFirst(a: Pick<ChRound, 'id' | 'round_date' | 'created_at'>, b: Pick<ChRound, 'id' | 'round_date' | 'created_at'>): number {
  if (a.round_date !== b.round_date) return a.round_date < b.round_date ? -1 : 1;
  if (postedAt(a) !== postedAt(b)) return postedAt(a) < postedAt(b) ? -1 : 1;
  return a.id.localeCompare(b.id);
}

/**
 * Where a Last 10 read starts: twelve months back from `now`, a bound so the team page never loads whole histories. The ten newest
 * rounds and the ten before them are found inside it unless a player has fewer than twenty in the year (then they are all the player has had).
 * Last 5 and Last 20 read the same year: Last 20 and its previous 20 need forty rounds in it, so a thinner player gets a shorter
 * previous stretch, or none under 23 (a known limit, PR #2257; the read is not widened per cut).
 */
export function lastTenFloor(now = new Date(), tz: string = SEASON_DEFAULT_TZ): string {
  // DF-C-22: today on the clock seasons turn on, as `seasonStartDate`, not the UTC date (an evening in the US is already tomorrow).
  const [y, m, d] = isoDay(now, tz).split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1 - LAST_TEN_MONTHS, d!)).toISOString().slice(0, 10);
}

/** How many id chunks are read at once: the 200-id slices of a big roster go side by side, not one after another (F-0013). */
export const SEASON_CHUNKS_AT_ONCE = 4;

/**
 * Newest first. `error` is true when any page failed; rounds then holds nothing (a partial season is never drawn as a whole one).
 * `teamId` keeps the read to that team's rounds and rounds with no team (`team_id = teamId or team_id is null`). The screens leave it
 * out: they read with the viewer's session, which RLS already scopes. A service-role caller (the Ask digest cron) passes it, so a
 * player who also played for another team does not bring that team's rounds into this team's figures.
 */
export async function loadSeasonRounds(
  supabase: Supabase,
  playerIds: string[],
  opts: { surface: string; since?: string | null; teamId?: string },
): Promise<{ rounds: ChRound[]; error: boolean }> {
  const since = opts.since === undefined ? seasonStartDate() : opts.since;
  // Each chunk is paged on its own (PostgREST sends at most 1000 rows per request, `fetchAllRowsResult` asks for the next page until a
  // short one), so the row cap holds per chunk however many chunks are in flight. The slices are independent reads: a few at a time,
  // answered in order, so what the caller sees is what the sequential loop gave.
  const chunks = chunkIds(playerIds);
  const read = (ids: string[]) =>
    fetchAllRowsResult<ChRound & { course_library?: { name: string | null } | null }>(
      (from, to) => {
        let q = supabase
          .from('golf_rounds')
          .select(ROUND_COLUMNS)
          // chunk-audit-bounded: already chunked: ids is one chunkIds(playerIds) slice
          .in('player_id', ids)
          .eq('is_test', false)
          .eq('status', 'completed')
          .not('total_score', 'is', null);
        if (since) q = q.gte('round_date', since);
        if (opts.teamId) q = q.or(`team_id.eq.${opts.teamId},team_id.is.null`);
        return q.order('round_date', { ascending: false }).order('created_at', { ascending: false, nullsFirst: false }).order('id', { ascending: true }).range(from, to);
      },
      undefined,
      { table: 'golf_rounds', action: `clubhouse.${opts.surface}`, feature: 'coach_dashboard', sport: 'golf' },
    );
  const answers: Array<Awaited<ReturnType<typeof read>> | undefined> = new Array(chunks.length);
  let next = 0;
  let failed = false;
  const lane = async () => {
    // Slices are taken in order, so when a read fails every slice before it has been started; the ones after it are not.
    while (!failed && next < chunks.length) {
      const at = next++;
      const res = await read(chunks[at]!);
      answers[at] = res;
      if (res.error) failed = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEASON_CHUNKS_AT_ONCE, chunks.length) }, lane));
  const rounds: ChRound[] = [];
  for (const res of answers) {
    if (!res) continue;
    if (res.error) {
      chLogServer(opts.surface, 'rounds', res.error);
      return { rounds: [], error: true };
    }
    for (const { course_library: library, ...r } of res.data ?? []) rounds.push(library === undefined ? r : { ...r, course_library_name: library?.name ?? null });
  }
  // C-15: the total and to-par from the holes (front + back nine), never a stale total_score column (round-total.ts).
  // Q-123: a total-only round counts too, marked so the hole-level figures leave it out.
  const countable = rounds.flatMap((r): ChRound[] => {
    if (r.total_score == null) return [];
    if (isCountableRound(r)) return [withCanonicalRoundTotal(r)];
    return isTotalOnlyCountable(r) ? [{ ...withCanonicalRoundTotal(r), total_only: true }] : [];
  });
  countable.sort(newestFirst);
  return { rounds: countable, error: false };
}

export function isFull18(r: ChRound): boolean {
  return (r.holes_played ?? 18) === 18 && r.total_score != null;
}

export type ChForm = 'improving' | 'steady' | 'slipping' | 'early';

/**
 * Recent form: the newer half of the trend against the older half, in strokes. It is a change only when it clears that change's
 * standard error (`halvesChange`, `deltaTone`; stats visuals Q4): three scores a half on the pooled 3.6 a round need about three
 * strokes, so most players read steady, as the form line beside the word does.
 */
export function formStatus(trend: number[]): ChForm {
  const half = halvesChange(trend);
  if (!half) return 'early';
  const tone = deltaTone(half.delta, half.se, true);
  return tone === 'is-gain' ? 'improving' : tone === 'is-loss' ? 'slipping' : 'steady';
}

/** The one mean is `lib/stats-signal`'s (L-045); season keeps its name for the callers that import it from here. */
export { mean };

export interface ChPlayerSeason {
  /** 18-hole countable rounds this season (rounds posted as a total only included: they are scores). */
  rounds: number;
  avg: number | null;
  toPar: number | null;
  /** Oldest to newest, up to seven 18-hole scores. */
  trend: number[];
  /**
   * Each trend score's date (YYYY-MM-DD), beside `trend`, so its line spaces rounds by real time (stats and charts audit, CH-11).
   * Optional: a window's season (`stats-weight`) and older fixtures leave it out, and the line then spaces rounds evenly.
   */
  trendDates?: string[];
  /** Newer half minus older half of the trend; negative is better. */
  formChange: number | null;
  sgPerRound: number | null;
  sgRounds: number;
  sgLegs: { tee: number | null; approach: number | null; around: number | null; putting: number | null };
  status: ChForm;
  /** Newest first. */
  recent: ChRound[];
  lastRoundDate: string | null;
}

/** One player's season from their rounds (any order; 9-hole rounds are ignored). */
export function summarizePlayer(all: ChRound[]): ChPlayerSeason {
  const list = all.filter(isFull18);
  const scores = list.map((r) => r.total_score as number);
  const nums = (pick: (r: ChRound) => number | null) => list.map(pick).filter((v): v is number => v != null);
  // Strokes gained is a hole-level figure: a round posted as a total only never feeds it (Q-123).
  const holeNums = (pick: (r: ChRound) => number | null) => list.filter(hasHoleScores).map(pick).filter((v): v is number => v != null);
  const sg = holeNums((r) => r.strokes_gained_total);
  const trend = scores.slice(0, TREND_LENGTH).reverse();
  const trendDates = list.slice(0, TREND_LENGTH).reverse().map((r) => r.round_date.slice(0, 10));
  const half = Math.floor(trend.length / 2);
  const legs = (pick: (r: ChRound) => number | null) => {
    const v = holeNums(pick);
    return v.length >= MIN_SG_ROUNDS ? mean(v) : null;
  };
  return {
    rounds: list.length,
    avg: mean(scores),
    toPar: mean(nums((r) => r.score_to_par)),
    trend,
    trendDates,
    formChange: trend.length >= 3 ? (mean(trend.slice(trend.length - half)) ?? 0) - (mean(trend.slice(0, half)) ?? 0) : null,
    sgPerRound: sg.length >= MIN_SG_ROUNDS ? mean(sg) : null,
    sgRounds: sg.length,
    sgLegs: {
      tee: legs((r) => r.strokes_gained_tee),
      approach: legs((r) => r.strokes_gained_approach),
      around: legs((r) => r.strokes_gained_around_green),
      putting: legs((r) => r.strokes_gained_putting),
    },
    status: formStatus(trend),
    recent: list.slice(0, 10),
    // C-24(e): the newest countable round of either length (a nine-hole round yesterday is a round yesterday), whatever the order given.
    lastRoundDate: all.reduce<string | null>((a, r) => (a == null || r.round_date > a ? r.round_date : a), null),
  };
}

export function groupByPlayer(rounds: ChRound[]): Map<string, ChRound[]> {
  const map = new Map<string, ChRound[]>();
  for (const r of rounds) {
    const list = map.get(r.player_id) ?? [];
    list.push(r);
    map.set(r.player_id, list);
  }
  return map;
}

/**
 * "Senior", "Junior"... from a graduation year and the academic year in progress, which turns with the season: 1 August on the
 * team's calendar (`seasonStartDate`, owner decision 9), never the server's UTC month. A caller without the team's zone gets the
 * product default's.
 */
export function classYearLabel(graduationYear: number | null, now = new Date(), tz: string = SEASON_DEFAULT_TZ): string | null {
  if (!graduationYear) return null;
  const academicEnd = Number(seasonStartDate(now, tz).slice(0, 4)) + 1;
  const labels = ['Senior', 'Junior', 'Sophomore', 'Freshman'];
  return labels[graduationYear - academicEnd] ?? `Class of ${graduationYear}`;
}

export function fullName(p: { first_name: string | null; last_name: string | null }): string {
  // Trimmed: a name saved with a stray space read as two spaces, or ended in one.
  return [p.first_name?.trim(), p.last_name?.trim()].filter(Boolean).join(' ') || 'Unnamed player';
}

/**
 * The one handicap a player shows, on every screen that names it: the handicap index when it is set, else the handicap
 * they typed. Settings' identity line holds the same order on its strings (SettingsPhone).
 */
export function displayHandicap(p: { handicap_index: number | null; handicap: number | null } | null | undefined): number | null {
  if (p?.handicap_index != null) return p.handicap_index;
  // A 0 with no index is not a known scratch: five Guilford players carry it with nothing behind it, and showed as the
  // team's best (coach audit 13 Nov 2026, §8). An index of 0 is kept above.
  const handicap = p?.handicap ?? null;
  return handicap === 0 ? null : handicap;
}

/** "Oct 12" for a round date (a calendar date, not an instant). */
export function shortDate(roundDate: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(
    new Date(`${roundDate.slice(0, 10)}T12:00:00Z`),
  );
}
