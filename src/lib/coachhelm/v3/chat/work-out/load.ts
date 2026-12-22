/**
 * The rounds, holes and shots behind one `work_out_stat`, read under the caller's own session.
 *
 * Which rounds count is the Stats page's rule, and `src/clubhouse/data/__tests__/work-out-rounds.test.ts` runs both over the same rows:
 * finished, not a test, 18 holes, countable in a score (`isScoreCountable`), practice left out unless the question names it, and "last
 * 10" is each player's own newest ten of those. No team is asked for, because Stats asks for none: which rounds a coach may see is the
 * database's own rule (their teams' rounds, and those logged with no team), so a coach of two teams gets one figure for a player who is
 * on both, the figure their Stats page shows. A round posted as a total only takes its place in the ten and has no holes to give, so it
 * is handed back apart (`totals`) and said: reaching past it for a tenth round with holes would be another ten rounds than Stats'.
 * Never a silent cut: PostgREST's 1,000-row pages are followed to the end, and a question about more rounds than one read takes says
 * how many it used.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { isCountableRound } from '@/lib/golf/round-countable';
import { isScoreCountable } from '@/lib/golf/round-score-countable';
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
const ROUND_COLUMNS = 'id, player_id, round_date, created_at, round_type, course_name, holes_played, total_score, score_to_par, front_nine, back_nine, total_putts, strokes_gained_total';

export interface RoundScope {
  /** Players already checked against the roster (or the player's own id). */
  players: ReadonlyArray<{ id: string; name: string }>;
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
  round_date: string;
  created_at: string | null;
  round_type: string | null;
  course_name: string | null;
  holes_played: number | null;
  total_score: number | null;
  score_to_par: number | null;
  front_nine: number | null;
  back_nine: number | null;
  total_putts: number | null;
  strokes_gained_total: number | null;
}

/** What a question's window holds. */
export interface FoundRounds {
  /** The rounds with their holes, newest first: what the figures are worked out from. */
  rounds: RoundInfo[];
  /** Rounds of the same window posted as a total only: they count in a score and have no holes. */
  totals: RoundInfo[];
  /** Rounds with holes past the most one question reads. */
  more: number;
  /** Rounds of the same days left out as Stats leaves them out: practice when the question did not ask for it, and nine-hole rounds. */
  practice: number;
  nine: number;
}

/** Newest first as Stats orders them (`newestFirst`, src/clubhouse/data/season.ts): two rounds on one day by when they were posted, then by id. */
const newestFirst = (a: RoundDb, b: RoundDb): number => {
  if (a.round_date !== b.round_date) return a.round_date < b.round_date ? 1 : -1;
  const [x, y] = [a.created_at ?? '', b.created_at ?? ''];
  return x === y ? a.id.localeCompare(b.id) : x < y ? 1 : -1;
};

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

/** The rounds a question covers. Null when the read failed. */
export async function loadRounds(sb: Sb, scope: RoundScope): Promise<FoundRounds | null> {
  const names = new Map(scope.players.map((p) => [p.id, p.name] as const));
  const rows: RoundDb[] = [];
  for (const ids of chunkIds([...names.keys()])) {
    const res = await fetchAllRowsResult<RoundDb>((a, b) => {
      let q = sb.from('golf_rounds').select(ROUND_COLUMNS).in('player_id', ids).eq('is_test', false).eq('status', 'completed');
      if (scope.from) q = q.gte('round_date', scope.from);
      if (scope.to) q = q.lte('round_date', scope.to);
      return q.order('round_date', { ascending: false }).order('id', { ascending: true }).range(a, b) as unknown as Page<RoundDb>;
    });
    if (res.error) return null;
    rows.push(...(res.data ?? []));
  }
  const kind = (r: RoundDb) => (r.round_type === null ? null : roundTypeFromDb(r.round_type));
  const wanted = (r: RoundDb) => (scope.round_type ? kind(r) === scope.round_type : scope.every_kind || countsForScoring(r));
  // Stats reads 18-hole rounds unless its filter is set to nine, and Ask has no such setting.
  const [scored, nine] = [18, 9].map((holes) => rows.filter((r) => (r.holes_played ?? 18) === holes && r.total_score !== null && isScoreCountable(r))) as [RoundDb[], RoundDb[]];
  const seen = new Map<string, number>();
  const window = scored
    .filter(wanted)
    .sort(newestFirst)
    .filter((r) => {
      const n = (seen.get(r.player_id) ?? 0) + 1;
      seen.set(r.player_id, n);
      return scope.newest === null || n <= scope.newest;
    });
  // "The last 5 rounds" reach back as far as each player's fifth: what was left out is counted over those days, not over the whole year read.
  const oldest = new Map<string, string>();
  if (scope.newest !== null) for (const r of window) oldest.set(r.player_id, r.round_date);
  const inSpan = (r: RoundDb) => scope.newest === null || r.round_date >= (oldest.get(r.player_id) ?? '');
  const info = (r: RoundDb): RoundInfo => ({ id: r.id, player_id: r.player_id, player: names.get(r.player_id) ?? 'A player', date: r.round_date.slice(0, 10), round_type: kind(r), course: r.course_name });
  const holed = window.filter(isCountableRound);
  return {
    rounds: holed.slice(0, ROUNDS_MAX).map(info),
    totals: window.filter((r) => !isCountableRound(r)).map(info),
    more: Math.max(0, holed.length - ROUNDS_MAX),
    practice: scope.round_type || scope.every_kind ? 0 : scored.filter((r) => !wanted(r) && inSpan(r)).length,
    nine: nine.filter((r) => wanted(r) && inSpan(r)).length,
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
