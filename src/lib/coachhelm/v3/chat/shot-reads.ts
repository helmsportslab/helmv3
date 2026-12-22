import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { isOnGreen, ON_GREEN_CEILING_FT } from '@/lib/golf/leak-map-buckets';
import { PUTT_DISTANCE_BUCKETS, puttBucketFor } from '@/lib/golf/putt-distance-buckets';
import { classifyParFiveLongApproach } from '../metrics/layup-intent';
import { requireRosterPlayer, type CoachChatContext } from './context';
import { nowIso, readFigure, unavailableEnvelope, type Measurement, type ToolEnvelope } from './provenance';
import { MISS_DIRECTIONS, type MissDirection } from './miss-directions';
import { UI_ONLY_KEY } from './ui-only';
import { loadRounds } from './work-out/load';

type Sb = SupabaseClient<Database>;

export { MISS_DIRECTIONS, type MissDirection };

export interface ShotRow {
  /** The shot, its round and its hole: kept so the shots behind a miss pattern can be listed and opened (Miss Compass). */
  id?: string;
  round_id?: string;
  hole_id?: string | null;
  miss_direction: string | null;
  distance_to_hole_before: number | null;
  distance_unit_before: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
  lie_before: string | null;
  lie_after: string | null;
  club_type: string | null;
  is_penalty: boolean | null;
  /** tee, approach, around_green, putting or penalty, as logged. */
  shot_type?: string | null;
  /** Where it finished, as logged, and the hole's par: what tells a lay-up from a go at the green. */
  result?: string | null;
  par?: number | null;
  putt_distance_feet: number | null;
  putt_made: boolean | null;
}

const toFeet = (v: number | null, unit: string | null): number | null => {
  if (v == null || !Number.isFinite(v)) return null;
  const u = (unit ?? 'yards').toLowerCase();
  if (u.startsWith('f')) return v;
  if (u.startsWith('m')) return v * 3.28084;
  return v * 3;
};

export interface MissPattern {
  total: number;
  /** Shots with no miss logged: counted apart, never guessed. */
  no_direction: number;
  wedges: Array<{ direction: MissDirection; count: number; avg_left_ft: number | null }>;
  inside_15: number;
  inside_25: number;
  penalties: number;
  lies: Record<string, number>;
}

/** Pure, so the counting is tested without a database. A null direction is counted separately; distances convert by unit. */
export function missPatternOf(shots: readonly ShotRow[]): MissPattern {
  const by = new Map<MissDirection, { n: number; left: number; withLeft: number }>();
  let none = 0;
  let in15 = 0;
  let in25 = 0;
  let pen = 0;
  const lies: Record<string, number> = {};
  for (const s of shots) {
    const left = toFeet(s.distance_to_hole_after, s.distance_unit_after);
    if (left != null && left <= 15) in15++;
    if (left != null && left <= 25) in25++;
    if (s.is_penalty) pen++;
    if (s.lie_after) lies[s.lie_after] = (lies[s.lie_after] ?? 0) + 1;
    const d = s.miss_direction as MissDirection | null;
    if (!d || !MISS_DIRECTIONS.includes(d)) {
      none++;
      continue;
    }
    const e = by.get(d) ?? { n: 0, left: 0, withLeft: 0 };
    e.n++;
    if (left != null) {
      e.left += left;
      e.withLeft++;
    }
    by.set(d, e);
  }
  return {
    total: shots.length,
    no_direction: none,
    wedges: MISS_DIRECTIONS.map((direction) => {
      const e = by.get(direction);
      return { direction, count: e?.n ?? 0, avg_left_ft: e?.withLeft ? Math.round((e.left / e.withLeft) * 10) / 10 : null };
    }),
    inside_15: in15,
    inside_25: in25,
    penalties: pen,
    lies,
  };
}

/** How many shots each direction lists for the coach to open; the true count is always beside the list. */
export const MISS_SHOTS_CAP = 40;

/** One shot behind a miss pattern, as the drawer lists it and opens its round. Distances in feet, as the shot stored them. */
export interface MissShot {
  id: string;
  round_id: string;
  hole_id: string | null;
  round_date: string | null;
  course: string | null;
  from_ft: number | null;
  left_ft: number | null;
  lie_before: string | null;
  /**
   * Who played the round, on a team-wide read only (a read of one player has none: it is theirs). The roster's name; null for
   * a round whose player is no longer on the active roster.
   */
  player?: string | null;
}

/** A round as the lists need it: when, where, and on a team-wide read whose (`player`, a name). */
export type MissRound = { round_date: string | null; course: string | null; player?: string | null };

/** The shots behind each wedge: the true count, and up to `cap` of them, newest round first. */
export interface MissShots {
  cap: number;
  directions: Record<MissDirection, { count: number; shots: MissShot[] }>;
}

const oneDecimal = (v: number | null): number | null => (v == null ? null : Math.round(v * 10) / 10);

/**
 * Pure, beside `missPatternOf` and counted the same way (a direction outside the eight is no direction), so each wedge's
 * `count` is its count there. The list is the newest rounds' shots first, then by shot id, so the same `cap` shots come back
 * on every read.
 */
export function missShotsOf(shots: readonly ShotRow[], rounds: ReadonlyMap<string, MissRound>, cap = MISS_SHOTS_CAP): MissShots {
  const by = new Map<MissDirection, ShotRow[]>();
  for (const s of shots) {
    const d = s.miss_direction as MissDirection | null;
    if (!d || !MISS_DIRECTIONS.includes(d)) continue;
    (by.get(d) ?? by.set(d, []).get(d)!).push(s);
  }
  const dateOf = (s: ShotRow) => (s.round_id ? (rounds.get(s.round_id)?.round_date ?? '') : '');
  const directions = {} as MissShots['directions'];
  for (const d of MISS_DIRECTIONS) {
    const all = by.get(d) ?? [];
    const listed = all
      .filter((s): s is ShotRow & { id: string; round_id: string } => typeof s.id === 'string' && typeof s.round_id === 'string')
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.id.localeCompare(b.id))
      .slice(0, cap)
      .map((s) => {
        const round = rounds.get(s.round_id);
        return {
          id: s.id,
          round_id: s.round_id,
          hole_id: s.hole_id ?? null,
          round_date: round?.round_date ?? null,
          course: round?.course ?? null,
          from_ft: oneDecimal(toFeet(s.distance_to_hole_before, s.distance_unit_before)),
          left_ft: oneDecimal(toFeet(s.distance_to_hole_after, s.distance_unit_after)),
          lie_before: s.lie_before,
          ...(round && 'player' in round ? { player: round.player ?? null } : {}),
        };
      });
    directions[d] = { count: all.length, shots: listed };
  }
  return { cap, directions };
}

export interface PuttProfile {
  attempts: number;
  buckets: Array<{ id: string; label: string; attempts: number; made: number; rate: number | null }>;
}

/** Make rate by the Stats page's six buckets, left-inclusive. */
export function puttProfileOf(shots: ReadonlyArray<Pick<ShotRow, 'putt_distance_feet' | 'putt_made'>>): PuttProfile {
  const n = new Map<string, { a: number; m: number }>();
  let attempts = 0;
  for (const s of shots) {
    if (s.putt_distance_feet == null) continue;
    const b = puttBucketFor(s.putt_distance_feet);
    const e = n.get(b.id) ?? { a: 0, m: 0 };
    e.a++;
    if (s.putt_made) e.m++;
    n.set(b.id, e);
    attempts++;
  }
  return { attempts, buckets: PUTT_DISTANCE_BUCKETS.map((b) => ({ id: b.id, label: b.label, attempts: n.get(b.id)?.a ?? 0, made: n.get(b.id)?.m ?? 0, rate: n.get(b.id)?.a ? Math.round((n.get(b.id)!.m / n.get(b.id)!.a) * 1000) / 10 : null })) };
}

const SHOT_COLUMNS = 'id, round_id, hole_id, miss_direction, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, lie_before, lie_after, club_type, shot_type, result, is_penalty, putt_distance_feet, putt_made, golf_holes ( par )';

interface ReadRound {
  id: string;
  round_date: string | null;
  course: string | null;
  player_id: string | null;
}

/**
 * "The last N rounds" are each player's own newest N that Stats counts, chosen by the one function `work_out_stat` uses. Picked here
 * by date alone they were the team's ten newest rounds of anyone: on 22 Dec 2026 all ten were posted as a total only, and the
 * team's read said "No approach shots in this window" beside 934 of them.
 */
async function newestRounds(sb: Sb, players: ReadonlyArray<{ id: string; name: string }>, newest: number): Promise<{ rounds: ReadRound[]; window: number; oldest: string | null; note: string | null } | null> {
  const found = await loadRounds(sb, { players, from: null, to: null, newest, round_type: null, every_kind: false });
  if (!found) return null;
  const posted = found.totals.length;
  const window = [...found.rounds, ...found.totals];
  return {
    rounds: found.rounds.map((r) => ({ id: r.id, round_date: r.date, course: r.course, player_id: r.player_id })),
    window: window.length,
    oldest: window.map((r) => r.date).sort()[0] ?? null,
    note: posted ? `${posted} of these ${window.length} rounds ${posted === 1 ? 'was' : 'were'} posted as a total only and ${posted === 1 ? 'has' : 'have'} no shots.` : null,
  };
}

/** Team-scoped, only reads: never a write to `golf_shots`, `golf_rounds` or the round RPCs (SHARED-10). */
async function shotsOf(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; since_days: number; round_ids?: readonly string[]; last_rounds?: number }): Promise<{ shots: ShotRow[]; rounds: number; note: string | null; roundsById: Map<string, { round_date: string | null; course: string | null; player_id: string | null }>; since: string; playerName: string | null; entity: Measurement['entity']; scope: { player_id: string } | { team_scope: true } } | null> {
  const player = input.player_id ? requireRosterPlayer(ctx, input.player_id) : null;
  const since = new Date(Date.now() - input.since_days * 86_400_000).toISOString().slice(0, 10);
  // One scope for every read of a question: the rounds a caller names, else each player's newest N, else the calendar window. Team,
  // status and test filters apply to a named id, so one that is not this team's completed round reads nothing of it.
  const newest = input.last_rounds && !input.round_ids?.length ? await newestRounds(sb, player ? [player] : ctx.roster, input.last_rounds) : undefined;
  if (newest === null) return null;
  let q = sb.from('golf_rounds').select('id, round_date, course_name, player_id').eq('team_id', ctx.team_id).eq('status', 'completed').eq('is_test', false);
  if (input.round_ids?.length) q = q.in('id', [...input.round_ids]);
  else q = q.gte('round_date', since);
  if (player) q = q.eq('player_id', player.id);
  const named = newest ? null : await q;
  if (named?.error) return null;
  const rounds: ReadRound[] = newest ? newest.rounds : (named?.data ?? []).map((r) => ({ id: r.id, round_date: r.round_date ?? null, course: r.course_name ?? null, player_id: r.player_id ?? null }));
  const ids = rounds.map((r) => r.id);
  // The date, course and player of each round, so a listed shot says where it was played and whose it was (the same rows, no second query).
  const roundsById = new Map(rounds.map((r) => [r.id, { round_date: r.round_date, course: r.course, player_id: r.player_id }] as const));
  const shots: ShotRow[] = [];
  for (const chunk of chunkIds(ids)) {
    // PostgREST stops at 1000 rows a response, so a long chunk is paged rather than silently cut short.
    const res = await fetchAllRowsResult<ShotRow & { golf_holes?: { par: number | null } | null }>((from, to) => sb.from('golf_shots').select(SHOT_COLUMNS).in('round_id', chunk).order('id').range(from, to) as never);
    if (res.error) return null;
    shots.push(...(res.data ?? []).map(({ golf_holes: hole, ...s }) => ({ ...s, par: hole?.par ?? s.par ?? null })));
  }
  return {
    shots,
    rounds: newest ? newest.window : ids.length,
    note: newest?.note ?? null,
    roundsById,
    // Rounds chosen by number or by id are not bounded by the calendar: their window starts at the oldest of them.
    since: newest ? (newest.oldest ?? since) : input.round_ids?.length ? (rounds.map((r) => r.round_date).filter((d): d is string => !!d).sort()[0] ?? since) : since,
    playerName: player?.name ?? null,
    entity: player ? { kind: 'player', id: player.id, label: player.name } : { kind: 'team', id: ctx.team_id, label: ctx.team_name },
    // Every figure in `detail` belongs to this one player or to the team, so the claim audit can't let it stand for anyone else.
    scope: player ? { player_id: player.id } : { team_scope: true },
  };
}

const SEASON_DAYS = 270;
/** Up to here a shot is short game; an approach starts beyond it (the Stats page's first proximity band). */
const CHIP_YARDS = 50;
const whose = (name: string | null, team: string) => name ?? team;
/** The window as said: "last 10 rounds" for a player; for the team it is each player's own, with how many that came to. */
const windowWords = (input: { since_days: number; last_rounds?: number }, read: { rounds: number; playerName: string | null }) =>
  !input.last_rounds ? `last ${input.since_days} days` : read.playerName ? `last ${read.rounds} rounds` : `each player's last ${input.last_rounds} rounds, ${read.rounds} in all`;

/**
 * A swing at the green from out where approaches start. A chip from beside the green is not one: mixed in, sixty short shots made a
 * player look three times as close from "150 and in" (22 Dec 2026). A drive is not one either: its miss is a fairway missed. Chips
 * count when the yardage asked for ends where chipping does, tee shots only when the driver is the club asked about (a par 3's tee
 * shot is logged as an approach). A penalty row and a putt are never one.
 */
const isAsked = (s: ShotRow, asked: { chipping: boolean; driver: boolean }): boolean => {
  if (s.putt_distance_feet != null || s.is_penalty || s.shot_type === 'penalty') return false;
  if (s.shot_type === 'around_green') return asked.chipping;
  if (s.shot_type === 'tee') return asked.driver;
  return true;
};

const asLogged = (s: ShotRow) => ({ result: s.result ?? null, lie_after: s.lie_after });
/** "On the green, 300 feet from the hole" is a slip of the entry, not a shot: Stats leaves it out of its proximity, and so do these reads. */
const isSlip = (s: ShotRow): boolean => isOnGreen(asLogged(s)) && (toFeet(s.distance_to_hole_after, s.distance_unit_after) ?? 0) > ON_GREEN_CEILING_FT;

/** From here out a par 5 approach can be a lay-up: the bottom of the Stats page's longest band. */
const LAYUP_FROM_YARDS = 175;
/**
 * A lay-up is not a miss of the green, so it is out of both reads, by the rule the Stats page's proximity uses. Counted in, one
 * player's shots from 175 yards out were left 149 feet away here and 86 on Stats, in the same answer (22 Dec 2026).
 */
const isLayup = (s: ShotRow): boolean => {
  const from = toFeet(s.distance_to_hole_before, s.distance_unit_before);
  if (from == null || from < LAYUP_FROM_YARDS * 3 || s.shot_type === 'tee') return false;
  return classifyParFiveLongApproach({ par: s.par, onGreen: isOnGreen(asLogged(s)), leaveFeet: toFeet(s.distance_to_hole_after, s.distance_unit_after) }) === 'layup';
};
const today = () => nowIso().slice(0, 10);

/**
 * The rounds for the Miss Compass's lists. A team-wide read mixes every player's rounds, so each says whose it was, by the
 * roster's name (Studio WebKit pass, 12 Nov: eight "Wed, Nov 4, Hilltop" rows could be eight players). A read of one player
 * (`roster` null) names no one.
 */
function missRounds(rounds: ReadonlyMap<string, { round_date: string | null; course: string | null; player_id: string | null }>, roster: CoachChatContext['roster'] | null): Map<string, MissRound> {
  const names = roster ? new Map(roster.map((p) => [p.id, p.name] as const)) : null;
  return new Map([...rounds].map(([id, r]) => [id, { round_date: r.round_date, course: r.course, ...(names ? { player: (r.player_id && names.get(r.player_id)) || null } : {}) }] as const));
}

/**
 * `drawer`: also keep, per direction, the shots behind each wedge (`detail.ui_only.miss_shots`, capped with the true count), for
 * the Miss Compass to list and open. They are the app's alone: never in `measurements`, never read out to the model, never a
 * figure an answer is checked against (ui-only.ts). Without it the envelope is exactly what it was.
 */
export async function getShotPattern(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; club_type?: string; from_yards?: number; to_yards?: number; since_days: number; mode?: 'approach' | 'putting'; drawer?: boolean; last_rounds?: number }): Promise<ToolEnvelope> {
  const read = await shotsOf(sb, ctx, input);
  if (!read) return unavailableEnvelope('Could not read those shots.', 'The shots query failed. This is not the same as having none.');
  const who = whose(read.playerName, ctx.team_name);
  if (input.mode === 'putting') {
    const window = puttProfileOf(read.shots);
    // The season tick on each bar (ASK_REDESIGN 3.4): the same player over the season. A failed second read just draws no tick.
    const seasonRead = (input.since_days ?? 0) < SEASON_DAYS ? await shotsOf(sb, ctx, { ...input, since_days: SEASON_DAYS }).catch(() => null) : null;
    const season = seasonRead ? puttProfileOf(seasonRead.shots) : null;
    const profile = { ...window, buckets: window.buckets.map((b) => ({ ...b, season_rate: season?.buckets.find((x) => x.id === b.id)?.rate ?? null })) };
    const measurements = profile.buckets.flatMap((b) => (b.rate == null ? [] : [readFigure({ metric_id: `putt_make_rate_${b.id}`, metric_label: `Make rate, ${b.label}`, unit: 'percent', value: b.rate, entity: read.entity, window_start: read.since, window_end: today(), sample_size: b.attempts, sample_unit: 'attempts', denominator: b.attempts, direction: 'higher_better', source: 'shots', method: 'putts_made_over_attempts_by_stats_bucket' })]));
    return { summary: `${who}: putting by distance, last ${input.since_days} days.`, measurements, series: [], detail: { ...read.scope, metric_scope: 'putt_make_rate', kind: 'putt_profile', profile, rounds: read.rounds, since: read.since, since_days: input.since_days }, coverage: profile.attempts ? 'complete' : 'empty', coverage_note: profile.attempts ? null : 'No putts with a distance in this window.', as_of: nowIso() };
  }
  const chipping = input.to_yards != null && input.to_yards <= CHIP_YARDS;
  const driver = input.club_type === 'driver';
  const inRange = read.shots.filter((s) => {
    if (!isAsked(s, { chipping, driver }) || isSlip(s)) return false;
    if (input.club_type && s.club_type !== input.club_type) return false;
    const from = toFeet(s.distance_to_hole_before, s.distance_unit_before);
    if (input.from_yards != null && (from == null || from < input.from_yards * 3)) return false;
    if (input.to_yards != null && (from == null || from >= input.to_yards * 3)) return false;
    return true;
  });
  const list = inRange.filter((s) => !isLayup(s));
  const layups = inRange.length - list.length;
  const pattern = missPatternOf(list);
  const shotCount = (metric_id: string, metric_label: string, value: number) => readFigure({ metric_id, metric_label, unit: 'count', value, entity: read.entity, window_start: read.since, window_end: today(), sample_size: pattern.total, sample_unit: 'shots', source: 'shots', method: 'count_of_logged_shots' });
  const measurements = pattern.total ? [shotCount('shots_logged', 'Shots logged', pattern.total), shotCount('shots_inside_15ft', 'Left inside 15 ft', pattern.inside_15), shotCount('shots_inside_25ft', 'Left inside 25 ft', pattern.inside_25)] : [];
  const drawer = input.drawer && pattern.total > 0 ? { [UI_ONLY_KEY]: { miss_shots: missShotsOf(list, missRounds(read.roundsById, 'team_scope' in read.scope ? ctx.roster : null)) } } : {};
  return { summary: `${who}: ${pattern.total} ${driver ? 'tee shot' : chipping ? 'shot' : 'approach shot'}${pattern.total === 1 ? '' : 's'}, ${windowWords(input, read)}.`, measurements, series: [], detail: { ...read.scope, kind: 'miss_pattern', pattern, ...(layups ? { layups_left_out: layups } : {}), rounds: read.rounds, since: read.since, ...(input.last_rounds ? { last_rounds: input.last_rounds } : { since_days: input.since_days }), ...drawer }, coverage: !pattern.total ? 'empty' : read.note ? 'partial' : 'complete', coverage_note: [pattern.total ? null : 'No shots logged in this window.', read.note].filter(Boolean).join(' ') || null, as_of: nowIso() };
}

/**
 * Average distance left by approach band, from where the approach was played.
 * A band owns its top yardage and not its bottom (">75 to 100"), except the first band of a contiguous run, which owns both, so a
 * swing at exactly 100 yards is counted once and one at exactly 150 is not dropped. A standalone penalty row is not a swing.
 * `shots` is the sample behind `avg_left_ft`: swings with a logged finish. Swings without one are `missing_finish`, never averaged.
 */
export async function getProximityByBand(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; bands: Array<[number, number]>; since_days: number; round_ids?: readonly string[]; last_rounds?: number }): Promise<ToolEnvelope> {
  const read = await shotsOf(sb, ctx, input);
  if (!read) return unavailableEnvelope('Could not read those shots.', 'The shots query failed.');
  const rows = input.bands.map(([lo, hi]) => {
    const ownsBottom = !input.bands.some(([, otherHi]) => otherHi === lo);
    const swings = read.shots.filter((s) => {
      if (!isAsked(s, { chipping: hi <= CHIP_YARDS, driver: false }) || isSlip(s)) return false;
      const from = toFeet(s.distance_to_hole_before, s.distance_unit_before);
      return from != null && (ownsBottom ? from >= lo * 3 : from > lo * 3) && from <= hi * 3;
    });
    const inBand = swings.filter((s) => !isLayup(s));
    const lefts = inBand.map((s) => toFeet(s.distance_to_hole_after, s.distance_unit_after)).filter((v): v is number => v != null);
    return { from_yards: lo, to_yards: hi, shots: lefts.length, missing_finish: inBand.length - lefts.length, ...(swings.length > inBand.length ? { layups_left_out: swings.length - inBand.length } : {}), avg_left_ft: lefts.length ? Math.round((lefts.reduce((a, b) => a + b, 0) / lefts.length) * 10) / 10 : null };
  });
  const measurements = rows.flatMap((r) => (r.avg_left_ft == null ? [] : [readFigure({ metric_id: `proximity_${r.from_yards}_${r.to_yards}_yards`, metric_label: `Average left from ${r.from_yards} to ${r.to_yards} yards, all attempts (misses included)`, unit: 'feet', value: r.avg_left_ft, entity: read.entity, window_start: read.since, window_end: today(), sample_size: r.shots, sample_unit: 'shots', direction: 'lower_better', source: 'shots', method: 'mean_distance_to_hole_after_by_approach_band' })]));
  return { summary: `${whose(read.playerName, ctx.team_name)}: proximity by band, every approach with a logged finish, misses in and lay-ups out as on the Stats page, ${input.round_ids?.length ? `${read.rounds} chosen rounds` : windowWords(input, read)}.`, measurements, series: [], detail: { ...read.scope, bands: rows, rounds: read.rounds, ...(input.last_rounds && !input.round_ids?.length ? { last_rounds: input.last_rounds } : {}) }, coverage: !rows.some((r) => r.shots) ? 'empty' : read.note ? 'partial' : 'complete', coverage_note: [rows.some((r) => r.shots) ? null : rows.some((r) => r.missing_finish) ? 'Approach shots were logged, but none has a finish distance.' : 'No approach shots in this window.', read.note].filter(Boolean).join(' ') || null, as_of: nowIso() };
}
