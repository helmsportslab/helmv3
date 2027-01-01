import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import type { DrillResult } from '@/lib/golf/practice-scores';
import { chLogServer } from '../lib/track-server';
import type { PlayerPlanNames } from './practice-home';
import { loadRowFollow } from './practice-home-follow';
import type { DrillSnapshot } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import type { PlanArea, PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { readDrillAreas, refsOf } from './practice-insights';
import { frozenAreas, type ChInsightPractice, type ChInsightsData } from './practice-insights-shape';
import { RESULT_COLUMNS, toResult, withPracticeDates, type ResultRow } from './practice-scores';
import { formatWith } from '../lib/dates';
import { loadTeamZone } from './season';
import { bucketsOf, drillAverages, groupScores, myDrills, type ChGroupScores, type ChLastPractice, type ChMyDrillCard } from './practice-widgets-shape';

/**
 * Reads behind Practice's widgets. They come after the page (they stream in their own Suspense on the route), so the plan a coach came
 * for is never held up by strokes gained. Every read that fails answers 'failed' and its card says so: never a zero, never "none".
 */

const log = (read: string, error: unknown) => chLogServer('practice.widgets', read, error, 'practice_plans');

/** A published plan's minutes by part of the game, whenever it runs: its drills as published, and the bank for any the version didn't keep. */
export async function loadPlanBuckets(teamId: string, body: PlanBodyV2, drills: DrillSnapshot | null): Promise<ChInsightPractice['buckets'] | 'failed'> {
  const frozen = frozenAreas({ drills });
  const unread = refsOf(body).filter((r) => frozen(r) === undefined);
  const bank = unread.length ? await readDrillAreas(await createClient(), teamId, unread) : new Map<string, PlanArea | null>();
  if (!bank) return 'failed';
  return bucketsOf(body.variants.main.blocks, (r) => {
    const kept = frozen(r);
    return kept !== undefined ? kept : (bank.get(`${r.src}:${r.id}`) ?? null);
  });
}

/** The newest practice that is over, with its own work and its drill scores beside the time before. Null: none in six weeks. */
export async function loadLastPractice(teamId: string, data: ChInsightsData, now: Date = new Date()): Promise<ChLastPractice | null> {
  const over = data.practices.filter((p) => !p.upcoming && (p.at != null ? p.at + p.minutes * 60_000 <= now.getTime() : p.day < data.today)).sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? 0) - (b.at ?? 0));
  const last = over[over.length - 1];
  if (!last) return null;
  const sb = await createClient();
  const db = practiceTables(sb);
  const planIds = over.map((p) => p.planId);
  const [plan, results, drills] = await Promise.all([
    db.from('golf_practice_plans').select('published_version').eq('team_id', teamId).eq('id', last.planId).maybeSingle(),
    fetchAllRowsResult<ResultRow>((from, to) => db.from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('team_id', teamId).in('plan_id', planIds).order('entered_at').order('id').range(from, to)),
    fetchAllRowsResult<{ id: string; name: string }>((from, to) => db.from('golf_team_drills').select('id, name').eq('team_id', teamId).order('id').range(from, to)),
  ]);
  if (plan.error) log('last plan', plan.error);
  const version = (plan.data as { published_version: number | null } | null)?.published_version ?? null;
  // Own work as the past rows say it; unread, it is left off there and here.
  const follow = version != null ? (await loadRowFollow(sb, { seen: [], past: [{ id: last.planId, liveVersion: version }], roster: new Set() })).get(last.planId) : undefined;
  const missing = results.error && isPracticeMissing((results.error as { code?: string }).code ?? null);
  if (results.error && !missing) log('drill scores', results.error);
  // A drill's name is a label: unread, its scores still stand.
  if (drills.error) log('drill names', drills.error);
  const names = new Map((drills.data ?? []).map((d) => [d.id, d.name]));
  return {
    planId: last.planId,
    title: last.title,
    day: last.day,
    minutes: last.minutes,
    players: last.players.length,
    ...(follow?.ownWork ? { ownWork: follow.ownWork } : {}),
    scores: results.error ? (missing ? [] : 'failed') : drillAverages((results.data ?? []).map(toResult), last.planId, new Map(over.map((p) => [p.planId, p.day])), names),
  };
}

/** How many of the team's newest results are read to find the last scored practice: more than any one practice holds. */
const GROUP_READ = 500;
/** The last practice drills were scored in, by the team's saved groups. Coach only: it reads every player's scores. */
export async function loadGroupScores(teamId: string, groups: ReadonlyArray<{ id: string; name: string; playerIds: string[] }>): Promise<(ChGroupScores & { when: string }) | 'failed' | null> {
  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('team_id', teamId).order('entered_at', { ascending: false }).limit(GROUP_READ);
  if (error) {
    if (isPracticeMissing(error.code)) return null;
    log('group scores', error);
    return 'failed';
  }
  const results = await withPracticeDates(sb, ((data ?? []) as ResultRow[]).map(toResult));
  const ids = [...new Set(results.map((r) => r.drillId))];
  const [drills, zone] = await Promise.all([ids.length ? practiceTables(sb).from('golf_team_drills').select('id, name').eq('team_id', teamId).in('id', ids.slice(0, 150)) : { data: [], error: null }, loadTeamZone(sb, teamId, 'practice.groups')]);
  // A drill's name is a label: unread, its scores still stand.
  if (drills.error) log('drill names', drills.error);
  const board = groupScores(results, groups, new Map(((drills.data ?? []) as Array<{ id: string; name: string }>).map((d) => [d.id, d.name])));
  return board && { ...board, when: formatWith(new Date(board.at), { weekday: 'short', month: 'short', day: 'numeric', timeZone: zone }) };
}

/** How many of a player's own scores are read, newest first. */
const MINE_READ = 200;

/**
 * A player's own drill scores over time. Their rows only: the read names them, and the table's policy answers nobody else's. The
 * names come from the plans as published, since a player can't read the team's drill bank. Null: scoring isn't on this database.
 */
export async function loadMyDrills(playerId: string, names: PlayerPlanNames): Promise<ChMyDrillCard[] | 'failed' | null> {
  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_drill_results').select(RESULT_COLUMNS).eq('player_id', playerId).order('entered_at', { ascending: false }).limit(MINE_READ);
  if (error) {
    if (isPracticeMissing(error.code)) return null;
    log('my scores', error);
    return 'failed';
  }
  const results: DrillResult[] = await withPracticeDates(sb, ((data ?? []) as ResultRow[]).map(toResult));
  if (!results.length) return [];
  return myDrills(results, names.drills).map((d) => {
    const plan = d.points[d.points.length - 1]!.planId;
    return { ...d, href: names.plans.has(plan) ? `/golf/dashboard/practice/plan/${plan}` : null };
  });
}
