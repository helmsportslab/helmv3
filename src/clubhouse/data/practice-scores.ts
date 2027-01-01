import 'server-only';
import { drillBoard, type ChDrillBoard } from './practice-widgets-shape';
import { createClient } from '@/lib/supabase/server';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { parseScoreFormat, playedAt, scoreText, type DrillResult, type ScoreFormat, type ScoredDrill } from '@/lib/golf/practice-scores';
import { formatWith } from '../lib/dates';
import { chLogServer } from '../lib/track-server';
import { loadTeamZone } from './season';

/**
 * Practice F5, scored drills: the reads. Scoring is an addition to a page, never the page: every read here that fails or meets a
 * database without `20261201140000` answers null, and the page draws without scoring (a failure is logged; a missing table is not).
 */

/** The plan's scored drills and the results the viewer may read: a coach, the plan's; a player, their own for those drills (`planScores` picks the last few). */
export interface ChPlanScores {
  drills: ScoredDrill[];
  results: DrillResult[];
  /** First names by player id, for a coach's Run (a player sees only their own). */
  names: Record<string, string>;
}

/** A drill page's scoring: the format, and the team's recent results, newest practice first. */
export interface ChDrillScoring {
  format: ScoreFormat | null;
  results: Array<{ id: string; name: string; score: string; when: string; /** Taken another way, before the scoring changed: the board can't hold it. */ older?: boolean }>;
  /** The team's average each time it was scored and each player's scores beside it; null with no scores. */
  board?: (Omit<ChDrillBoard, 'days' | 'rows'> & { days: Array<ChDrillBoard['days'][number] & { when: string }>; rows: Array<ChDrillBoard['rows'][number] & { name: string }> }) | null;
}

export type ResultRow = { id: string; plan_id: string; block_id: string; drill_id: string; player_id: string; format: 'makes' | 'points'; value: number; attempts: number | null; entered_at: string };
export const RESULT_COLUMNS = 'id, plan_id, block_id, drill_id, player_id, format, value, attempts, entered_at';
export const toResult = (r: ResultRow): DrillResult => ({ id: r.id, planId: r.plan_id, blockId: r.block_id, drillId: r.drill_id, playerId: r.player_id, format: r.format, value: r.value, attempts: r.attempts, enteredAt: r.entered_at });

function unread(read: string, error: { code?: string | null; message: string }): null {
  if (!isPracticeMissing(error.code)) chLogServer('practice.scores', read, error, 'practice_plans');
  return null;
}

/** As `unread`, for a page that says so: a missing table is none (null), any other error is a failed read (PRAC-C48). */
function unreadPart(read: string, error: { code?: string | null; message: string }): null | 'failed' {
  unread(read, error);
  return isPracticeMissing(error.code) ? null : 'failed';
}

/** The most results one drill's page reads, newest first. */
const RESULTS_READ = 200;
/** The most of a player's own results read for each of a plan's drills: `planScores` shows the last few of them. */
const MINE_PER_DRILL = 100;
/** How many results a drill page lists. */
const DRILL_RESULTS = 20;

/**
 * The results with their practices' start times (PRAC-C17), from `golf_practice_drill_result_dates`. Unread, or before migration
 * 20261223070200, they go by when they were entered, as they always did.
 */
export async function withPracticeDates(sb: Awaited<ReturnType<typeof createClient>>, results: DrillResult[]): Promise<DrillResult[]> {
  if (!results.length) return results;
  const { data, error } = await practiceRpc(sb, 'golf_practice_drill_result_dates', { p_plans: [...new Set(results.map((r) => r.planId))] });
  if (error) unread('practice dates', error);
  const at = new Map((!error && Array.isArray(data) ? (data as Array<{ plan_id: string; practice_at: string | null }>) : []).map((r) => [r.plan_id, r.practice_at]));
  return results.map((r) => ({ ...r, practiceAt: at.get(r.planId) ?? null }));
}

/** null: no scoring on this database yet. 'failed': the read failed, and the page says the scores didn't load. */
export async function loadPlanScores(planId: string, viewer: { role: 'coach' } | { role: 'player'; playerId: string }): Promise<ChPlanScores | null | 'failed'> {
  const sb = await createClient();
  const { data, error } = await practiceRpc(sb, 'golf_practice_plan_scored_drills', { p_plan: planId });
  if (error) return unreadPart('scored drills', error);
  const rows = (Array.isArray(data) ? data : []) as Array<{ team_id: string; block_id: string; drill_id: string; name: string; score_format: unknown; scoring: unknown }>;
  const drills: ScoredDrill[] = rows.flatMap((r) => {
    const format = parseScoreFormat(r.score_format);
    const outcomes = Array.isArray(r.scoring) ? (r.scoring as Array<{ label?: unknown; points?: unknown }>).filter((o): o is { label: string; points: number } => typeof o.label === 'string' && Number.isInteger(o.points)) : [];
    return format ? [{ blockId: r.block_id, drillId: r.drill_id, name: r.name, format, outcomes }] : [];
  });
  if (!drills.length) return { drills, results: [], names: {} };
  const teamId = rows[0]!.team_id;
  const db = practiceTables(sb);
  if (viewer.role === 'player') {
    const ids = [...new Set(drills.map((d) => d.drillId))];
    const own = () => db.from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('player_id', viewer.playerId);
    // Each drill has its own limit, so one done daily never uses up another's rows (PRAC-C51); this plan's own are read whatever came later.
    const reads = await Promise.all([own().eq('plan_id', planId).limit(RESULTS_READ), ...ids.map((id) => own().eq('drill_id', id).order('entered_at', { ascending: false }).limit(MINE_PER_DRILL))]);
    const failed = reads.find((r) => r.error)?.error;
    if (failed) return unreadPart('my results', failed);
    const mine = new Map(reads.flatMap((r) => (r.data ?? []) as ResultRow[]).map((r) => [r.id, toResult(r)]));
    return { drills, results: await withPracticeDates(sb, [...mine.values()]), names: {} };
  }
  const [plan, profiles] = await Promise.all([db.from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('plan_id', planId).limit(500), readGolfPlayerProfiles(sb, { teamIds: [teamId] })]);
  if (plan.error) return unreadPart('plan results', plan.error);
  // Names are a label: unread, Run still takes scores and says "Player".
  if (profiles.error) chLogServer('practice.scores', 'names', profiles.error, 'practice_plans');
  const names: Record<string, string> = {};
  for (const p of profiles.data ?? []) names[p.id] = [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Player';
  return { drills, results: ((plan.data ?? []) as ResultRow[]).map(toResult), names };
}

/** A coach's drill page. Null: scoring can't be shown here (not on this database yet, or a read failed), and the page goes on without it. */
export async function loadDrillScoring(teamId: string, drillId: string): Promise<ChDrillScoring | null | 'failed'> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const [drill, results] = await Promise.all([
    db.from('golf_team_drills').select('score_format').eq('team_id', teamId).eq('id', drillId).maybeSingle(),
    db.from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('team_id', teamId).eq('drill_id', drillId).order('entered_at', { ascending: false }).limit(RESULTS_READ),
  ]);
  if (drill.error) return unreadPart('drill format', drill.error);
  if (results.error) return unreadPart('drill results', results.error);
  if (!drill.data) return null;
  const dated = await withPracticeDates(sb, ((results.data ?? []) as ResultRow[]).map(toResult));
  const rows = dated.sort((a, b) => Date.parse(playedAt(b)) - Date.parse(playedAt(a))).slice(0, DRILL_RESULTS);
  const board = drillBoard(dated);
  const [profiles, zone] = await Promise.all([readGolfPlayerProfiles(sb, { playerIds: [...new Set([...rows.map((r) => r.playerId), ...(board?.rows ?? []).map((r) => r.playerId)])] }), loadTeamZone(sb, teamId, 'practice.scores')]);
  if (profiles.error) chLogServer('practice.scores', 'names', profiles.error, 'practice_plans');
  const names = new Map((profiles.data ?? []).map((p) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ')]));
  const dayOf = (at: string) => formatWith(new Date(at), { month: 'short', day: 'numeric', timeZone: zone });
  return {
    format: parseScoreFormat((drill.data as { score_format: unknown }).score_format),
    board: board && { ...board, days: board.days.map((d) => ({ ...d, when: dayOf(d.at) })), rows: board.rows.map((r) => ({ ...r, name: names.get(r.playerId) || 'Player' })) },
    // `older`: the board can't hold it, because it was taken another way, before the scoring changed.
    results: rows.map((r) => ({ id: r.id, older: !!board && (r.format !== board.format || (r.format === 'makes' && r.attempts !== board.attempts)), name: names.get(r.playerId) || 'Player', score: scoreText(r), when: dayOf(playedAt(r)) })),
  };
}
