/**
 * The rounds, holes and shots behind one `work_out_stat`, read under the caller's own session.
 *
 * Which rounds count is the Stats page's rule, not a new one: finished, not a test, countable (`isCountableRound`), practice left
 * out unless the question names it, a coach's own team (and rounds logged with no team), and "last 10" is each player's own newest
 * ten of those. Never a silent cut: PostgREST's 1,000-row pages are followed to the end, and a question about more rounds than one
 * read takes says how many it used.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { isCountableRound } from '@/lib/golf/round-countable';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { roundTypeFromDb } from '@/lib/golf/round-type-utils';
import { countsForScoring } from '../season-rule';
import type { HoleDb, RoundInfo, ShotDb } from './rows';

type Sb = SupabaseClient<Database>;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Rounds one question reads, newest first. A roster's season is well inside it (production's largest, Aug to Dec 2026: 258). */
export const ROUNDS_MAX = 400;
/** Rounds in one request. A round is 18 holes and about 75 shots, so a chunk of holes is one page and a chunk of shots two. */
const HOLE_CHUNK = 50;
const SHOT_CHUNK = 25;
/** Requests in flight together: enough to be quick, few enough to leave the database its other work. */
const TOGETHER = 6;

const HOLE_COLUMNS = 'id, round_id, hole_number, par, yardage, score, putts, fairway_hit, gir, sand_save, penalty_strokes';
const SHOT_COLUMNS =
  'id, round_id, hole_id, hole_number, shot_number, shot_type, club_type, lie_before, lie_after, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, shot_distance, result, miss_direction, is_penalty, putt_made, putt_break, putt_slope, lie_after_recovery';
const ROUND_COLUMNS = 'id, player_id, team_id, round_date, round_type, course_name, holes_played, total_score, score_to_par, front_nine, back_nine, total_putts';

export interface RoundScope {
  /** Players already checked against the roster (or the player's own id). */
  players: ReadonlyArray<{ id: string; name: string }>;
  /** A coach reads these players' rounds on this team or on none; null for a player, whose own rounds are all theirs. */
  team_id: string | null;
  from: string | null;
  to: string | null;
  /** Each player's newest so many of the rounds that count. */
  newest: number | null;
  round_type: 'practice' | 'qualifier' | 'tournament' | null;
  /** Read practice rounds too: the question splits or filters by the kind of round. */
  every_kind: boolean;
}

interface RoundDb {
  id: string;
  player_id: string;
  team_id: string | null;
  round_date: string;
  round_type: string | null;
  course_name: string | null;
  holes_played: number | null;
  total_score: number | null;
  score_to_par: number | null;
  front_nine: number | null;
  back_nine: number | null;
  total_putts: number | null;
}

/** Runs `work` over the list a few at a time, in order. Null when any part failed: a part of the rounds is never passed off as all of them. */
async function together<T, R>(list: readonly T[], work: (item: T) => Promise<R[] | null>): Promise<R[] | null> {
  const out: Array<R[] | null> = new Array(list.length).fill(null);
  let next = 0;
  let failed = false;
  const run = async () => {
    while (next < list.length && !failed) {
      const i = next++;
      const rows = await work(list[i]!);
      if (rows === null) failed = true;
      else out[i] = rows;
    }
  };
  await Promise.all(Array.from({ length: Math.min(TOGETHER, list.length) }, run));
  return failed ? null : out.flatMap((rows) => rows ?? []);
}

/** The rounds a question covers, newest first, and how many more there were. Null when the read failed. */
export async function loadRounds(sb: Sb, scope: RoundScope): Promise<{ rounds: RoundInfo[]; more: number } | null> {
  const names = new Map(scope.players.map((p) => [p.id, p.name] as const));
  const rows: RoundDb[] = [];
  for (const ids of chunkIds([...names.keys()])) {
    const res = await fetchAllRowsResult<RoundDb>((a, b) => {
      let q = sb.from('golf_rounds').select(ROUND_COLUMNS).in('player_id', ids).eq('is_test', false).eq('status', 'completed');
      if (scope.team_id) q = q.or(`team_id.eq.${scope.team_id},team_id.is.null`);
      if (scope.from) q = q.gte('round_date', scope.from);
      if (scope.to) q = q.lte('round_date', scope.to);
      return q.order('round_date', { ascending: false }).order('id', { ascending: true }).range(a, b) as unknown as Page<RoundDb>;
    });
    if (res.error) return null;
    rows.push(...(res.data ?? []));
  }
  const kind = (r: RoundDb) => (r.round_type === null ? null : roundTypeFromDb(r.round_type));
  const seen = new Map<string, number>();
  const counted = rows
    .filter((r) => isCountableRound(withCanonicalRoundTotal(r)))
    .filter((r) => (scope.round_type ? kind(r) === scope.round_type : scope.every_kind || countsForScoring(r)))
    .sort((a, b) => (a.round_date === b.round_date ? (a.id < b.id ? -1 : 1) : a.round_date < b.round_date ? 1 : -1))
    .filter((r) => {
      const n = (seen.get(r.player_id) ?? 0) + 1;
      seen.set(r.player_id, n);
      return scope.newest === null || n <= scope.newest;
    });
  return {
    rounds: counted.slice(0, ROUNDS_MAX).map((r) => ({ id: r.id, player_id: r.player_id, player: names.get(r.player_id) ?? 'A player', date: r.round_date.slice(0, 10), round_type: kind(r), course: r.course_name })),
    more: Math.max(0, counted.length - ROUNDS_MAX),
  };
}

const chunksOf = (ids: readonly string[], size: number): string[][] => Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, (i + 1) * size));

async function readHoles(sb: Sb, ids: readonly string[]): Promise<HoleDb[] | null> {
  return together(chunksOf(ids, HOLE_CHUNK), async (chunk) => {
    const res = await fetchAllRowsResult<HoleDb>((a, b) => sb.from('golf_holes').select(HOLE_COLUMNS).in('round_id', chunk).order('id', { ascending: true }).range(a, b) as unknown as Page<HoleDb>);
    return res.error ? null : (res.data ?? []);
  });
}

async function readShots(sb: Sb, ids: readonly string[]): Promise<ShotDb[] | null> {
  return together(chunksOf(ids, SHOT_CHUNK), async (chunk) => {
    const res = await fetchAllRowsResult<ShotDb>((a, b) => sb.from('golf_shots').select(SHOT_COLUMNS).in('round_id', chunk).order('id', { ascending: true }).range(a, b) as unknown as Page<ShotDb>);
    return res.error ? null : (res.data ?? []);
  });
}

/**
 * The same rounds are often asked about several times in one answer (four stats for one player), and the code tool asks side by
 * side. The rows are kept for the life of the request's own client, so they are never another person's and never outlive the turn.
 */
type Kept = { holes: Map<string, Promise<HoleDb[] | null>>; shots: Map<string, Promise<ShotDb[] | null>>; scale: Map<string, Promise<number | null>> };
const kept = new WeakMap<object, Kept>();
const keptFor = (sb: Sb): Kept => {
  let k = kept.get(sb);
  if (!k) kept.set(sb, (k = { holes: new Map(), shots: new Map(), scale: new Map() }));
  return k;
};
function once<T>(store: Map<string, Promise<T | null>>, key: string, read: () => Promise<T | null>): Promise<T | null> {
  let p = store.get(key);
  if (!p) {
    p = read().catch(() => null);
    store.set(key, p);
    // A failed read is tried again the next time it is asked for.
    void p.then((v) => v === null && store.delete(key));
  }
  return p;
}

export async function loadPlay(sb: Sb, rounds: readonly RoundInfo[], withShots: boolean): Promise<{ holes: HoleDb[]; shots: ShotDb[] | null } | null> {
  const ids = rounds.map((r) => r.id).sort();
  const key = ids.join(',');
  const k = keptFor(sb);
  const [holes, shots] = await Promise.all([once(k.holes, key, () => readHoles(sb, ids)), withShots ? once(k.shots, key, () => readShots(sb, ids)) : Promise.resolve(null)]);
  if (!holes || (withShots && !shots)) return null;
  return { holes, shots };
}

/** The strokes gained scale the database uses for a player (their team's yardstick). Null when it could not be read: strokes gained is then left out, never worked out on a guess. */
export function loadScale(sb: Sb, playerId: string): Promise<number | null> {
  return once(keptFor(sb).scale, playerId, async () => {
    const { data, error } = await sb.rpc('sg_scale_for_player', { p_player_id: playerId });
    const n = Number(data);
    return error || data === null || !Number.isFinite(n) || n <= 0 ? null : n;
  });
}
