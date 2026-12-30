import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { eventDaySpan } from '@/lib/calendar/timezone';
import { loadActiveRosterResult } from '@/lib/coachhelm/v3/chat/context';
import { LIBRARY_DRILL_KINDS } from '@/lib/coachhelm/v3/practice-plan/library-kinds';
import { parseVersionBody, type DrillRef, type PlanArea } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables, type PracticePlanVersionRow } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { planWindow, readPlanWindows } from '@/lib/golf/practice-plan-time';
import { isoDay } from '../lib/dates';
import { chLogServer } from '../lib/track-server';
import { DEFAULT_HOURS_SETTINGS } from '../screens/calendar/hours/rules';
import { loadHoursSettings } from './hours-settings';
import { holeRounds } from './round-scope';
import { countsForScoring, loadSeasonRounds, loadTeamZone, seasonStartDate, type ChRound } from './season';
import { roundsInFilter, sgPolicyAtSource } from './stats-common';
import { teamStrokesGained } from './stats-team-sg';
import { filterFor, type ChFilter } from './stats-filter';
import { windowChangeSe } from './stats-weight';
import { teamSgRead } from './team-sg';
import {
  addDays,
  INSIGHT_WEEKS,
  insightWindow,
  isPlanArea,
  toInsightPractice,
  type ChInsightPractice,
  type ChInsightsLimits,
  type ChInsightsLoad,
  type ChInsightsSg,
  type ChInsightWeeks,
  type ChSgLeg,
  type ChSgRead,
} from './practice-insights-shape';

/**
 * Practice insights and planned hours (RULES.md E, F1 and F2), a coach's. Every read binds its error: a failed read is the page's
 * "didn't load" (or, for strokes gained alone, that section's), never a zero. The sums are `practice-insights-shape.ts`.
 *
 * Reads, in order: the team's zone (`loadTeamZone`, golf_team_settings), the practices in the last six weeks (paged), their live
 * versions (by event, in chunks of 200), the drills a version's snapshot doesn't name an area for, the roster, and the rounds for
 * strokes gained (Team stats' `loadSeasonRounds`, through `teamSgRead`, the one team figure).
 */

type Sb = Awaited<ReturnType<typeof createClient>>;
/** A calendar helper's local-midnight date as yyyy-mm-dd (read with local getters, as practice-home does). */
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const SURFACE = 'practice.insights';
const log = (read: string, error: unknown) => chLogServer(SURFACE, read, error, 'practice_plans');

interface EventRow {
  id: string;
  start_time: string;
  end_time: string | null;
  all_day: boolean | null;
  status: string | null;
  cancelled_at: string | null;
}

/** A published body's drill cards (migration 010600 freezes them in as `drills`): a team drill's `area`, a library drill's `category`. */
type DrillCards = Record<string, { area?: unknown; category?: unknown } | undefined>;
const cardsOf = (body: unknown): DrillCards => {
  const d = (body as { drills?: unknown } | null)?.drills;
  return d && typeof d === 'object' ? (d as DrillCards) : {};
};
const libArea = (category: unknown): PlanArea | null => (typeof category === 'string' ? (LIBRARY_DRILL_KINDS[category]?.area ?? null) : null);
const cardArea = (card: DrillCards[string], src: DrillRef['src']): PlanArea | null | undefined => {
  if (!card) return undefined;
  return src === 'team' ? (isPlanArea(card.area) ? card.area : null) : libArea(card.category);
};

/** The drill refs in a version's blocks. */
function refsOf(body: ReturnType<typeof parseVersionBody>): DrillRef[] {
  if (!body) return [];
  return body.variants.main.blocks.flatMap((b) => (b.kind === 'team' ? (b.drill ? [b.drill] : []) : b.kind === 'stations' ? b.stations.flatMap((s) => (s.drill ? [s.drill] : [])) : []));
}

/** A team's practices in a span of team-zone days, cancelled ones left out. The query is a day wider each side; the dates are cut here. */
async function readEvents(sb: Sb, teamId: string, from: string, to: string) {
  const res = await fetchAllRowsResult<EventRow>((a, b) =>
    sb
      .from('golf_events')
      .select('id, start_time, end_time, all_day, status, cancelled_at')
      .eq('team_id', teamId)
      .gte('start_time', `${addDays(from, -1)}T00:00:00Z`)
      .lt('start_time', `${addDays(to, 2)}T00:00:00Z`)
      .order('start_time')
      .range(a, b),
  );
  return res;
}

/** Live versions of the events' plans, 200 events a request (the `.in()` URL limit). */
async function readLiveVersions(sb: Sb, teamId: string, eventIds: string[]) {
  const out: PracticePlanVersionRow[] = [];
  for (const ids of chunkIds(eventIds)) {
    const { data, error } = await practiceTables(sb).from('golf_practice_plan_versions').select('plan_id, version, title, event_id, body, published_at').eq('team_id', teamId).eq('is_live', true).eq('kind', 'event').in('event_id', ids);
    if (error) return { data: null, error };
    out.push(...((data ?? []) as PracticePlanVersionRow[]));
  }
  return { data: out, error: null };
}

/** Areas of drills a snapshot didn't carry: the team's drills (archived ones too, they keep their area) and GolfHelm's library. */
async function readDrillAreas(sb: Sb, teamId: string, refs: DrillRef[]): Promise<Map<string, PlanArea | null> | null> {
  const areas = new Map<string, PlanArea | null>();
  const team = [...new Set(refs.filter((r) => r.src === 'team').map((r) => r.id))];
  const lib = [...new Set(refs.filter((r) => r.src === 'lib').map((r) => r.id))];
  for (const ids of chunkIds(team)) {
    const { data, error } = await practiceTables(sb).from('golf_team_drills').select('id, area').eq('team_id', teamId).in('id', ids);
    if (error) {
      log('team drill areas', error);
      return null;
    }
    for (const d of (data ?? []) as Array<{ id: string; area: unknown }>) areas.set(`team:${d.id}`, isPlanArea(d.area) ? d.area : null);
  }
  for (const ids of chunkIds(lib)) {
    const { data, error } = await sb.from('golf_drills').select('id, category').in('id', ids);
    if (error) {
      log('library drill areas', error);
      return null;
    }
    for (const d of data ?? []) areas.set(`lib:${d.id}`, libArea(d.category));
  }
  return areas;
}

const LEG_PICKS: Record<ChSgLeg, (r: ChRound) => number | null> = {
  total: (r) => r.strokes_gained_total,
  tee: (r) => r.strokes_gained_tee,
  approach: (r) => r.strokes_gained_approach,
  around: (r) => r.strokes_gained_around_green,
  putting: (r) => r.strokes_gained_putting,
};
const LEGS = Object.keys(LEG_PICKS) as ChSgLeg[];
const rangeFilter = (from: string, to: string): ChFilter => ({ ...filterFor('season'), from, to });

/**
 * Strokes gained over a span of days and its change on the span before, for `playerIds`: Team stats' figure (`teamSgRead`, the
 * three-round floor, practice rounds left out), over rounds already cut by the estimated-SG policy. Practice data never enters it.
 */
export function sgOver(rounds: readonly ChRound[], playerIds: readonly string[], span: { from: string; to: string; priorFrom: string; priorTo: string }, seasonStart: string): ChSgRead {
  const now = teamSgRead(rounds, playerIds, rangeFilter(span.from, span.to), seasonStart);
  if (now.figures.players === 0) {
    // Below the floor: were there any rounds with strokes gained at all? The window's rounds as the figure picks them, practice left out.
    const ids = new Set(playerIds);
    const any = holeRounds(roundsInFilter(rounds.filter((r) => ids.has(r.player_id) && countsForScoring(r)), rangeFilter(span.from, span.to), seasonStart)).filter((r) => r.strokes_gained_total != null);
    return any.length ? { status: 'thin', rounds: any.length } : { status: 'none' };
  }
  const before = teamSgRead(rounds, playerIds, rangeFilter(span.priorFrom, span.priorTo), seasonStart);
  const had = before.figures.players > 0;
  // The total is Team stats' (stats-team-sg: the weighted mean of the stored per-round totals), over the rounds each figure counted.
  const level: Record<ChSgLeg, number | null> = { total: teamStrokesGained(now.counted, playerIds).total, ...now.figures.legs };
  const prior: Record<ChSgLeg, number | null> = had ? { total: teamStrokesGained(before.counted, playerIds).total, ...before.figures.legs } : { total: null, tee: null, approach: null, around: null, putting: null };
  const change = {} as Record<ChSgLeg, number | null>;
  const se = {} as Record<ChSgLeg, number | null>;
  for (const leg of LEGS) {
    const a = level[leg];
    const b = prior[leg];
    change[leg] = a != null && b != null ? a - b : null;
    se[leg] = change[leg] != null ? windowChangeSe(now.counted, before.counted, LEG_PICKS[leg], 'sg') : null;
  }
  return { status: 'ready', level, change, se, rounds: now.figures.rounds, players: now.figures.players };
}

export async function loadPracticeInsights(teamId: string, now: Date = new Date()): Promise<ChInsightsLoad> {
  const sb = await createClient();
  const [zone, team, roster, hours] = await Promise.all([
    loadTeamZone(sb, teamId, SURFACE),
    sb.from('golf_teams').select('name').eq('id', teamId).maybeSingle(),
    loadActiveRosterResult(sb, teamId).catch((err: unknown) => {
      log('roster', err);
      return null;
    }),
    // PRAC-3: the limits Calendar's Practice hours reads. Unread, the defaults stand in and the page says so.
    loadHoursSettings(sb, teamId).catch((err: unknown) => {
      log('hour limits', err);
      return null;
    }),
  ]);
  // The team's name only names the CSV; unread, the file is named without it.
  if (team.error) log('team name', team.error);
  if (!roster || roster.failed) {
    if (roster) log('roster', new Error('the active roster did not read'));
    return { status: 'failed' };
  }
  const today = isoDay(now, zone);
  const widest = insightWindow(today, 6);

  const events = await readEvents(sb, teamId, widest.from, widest.to);
  if (events.error) {
    log('practices', events.error);
    return { status: 'failed' };
  }
  const live = (events.data ?? []).filter((e) => e.status !== 'cancelled' && e.cancelled_at == null);
  // PRAC-C9: a plan that runs at its own time counts on its own day, as on Practice. A failed read keeps the calendar's and is reported.
  const windows = await readPlanWindows(sb, live.map((e) => e.id));
  if (windows.error) log('plan times', windows.error);
  const eventOf = new Map(live.map((e) => [e.id, planWindow(e, windows.byEvent.get(e.id)).plan]));
  const versions = live.length ? await readLiveVersions(sb, teamId, [...eventOf.keys()]) : { data: [], error: null };
  if (versions.error) {
    if (isPracticeMissing((versions.error as { code?: string }).code ?? null)) return { status: 'unavailable' };
    log('live plans', versions.error);
    return { status: 'failed' };
  }

  const parsed = (versions.data ?? []).flatMap((v) => {
    const body = parseVersionBody(v.body);
    const event = v.event_id ? eventOf.get(v.event_id) : undefined;
    return body && event ? [{ v, body, event, cards: cardsOf(v.body) }] : [];
  });
  // A drill the snapshot carries is read from the snapshot (what was published); the rest from the drills themselves.
  const unread = parsed.flatMap((p) => refsOf(p.body).filter((r) => cardArea(p.cards[`${r.src}:${r.id}`], r.src) === undefined));
  const fallback = unread.length ? await readDrillAreas(sb, teamId, unread) : new Map<string, PlanArea | null>();
  if (!fallback) return { status: 'failed' };

  const practices: ChInsightPractice[] = parsed
    .map(({ v, body, event, cards }) => {
      const days = event.all_day ? eventDaySpan({ start_time: event.start_time, end_time: event.end_time, all_day: true }, zone) : null;
      return toInsightPractice({
        planId: v.plan_id,
        title: v.title || 'Practice',
        blocks: body.variants.main.blocks,
        players: body.players,
        event: { start: event.start_time, allDay: !!event.all_day, day: days ? ymd(days.first) : undefined },
        zone,
        now: now.getTime(),
        areaOf: (r) => {
          const key = `${r.src}:${r.id}`;
          const fromCard = cardArea(cards[key], r.src);
          return fromCard !== undefined ? fromCard : (fallback.get(key) ?? null);
        },
      });
    })
    .filter((p) => p.day >= widest.from && p.day <= widest.to);

  // Strokes gained: one read of the rounds from the start of the widest window's weeks before, then each window cut from it.
  const ids = roster.roster.map((p) => p.id);
  const seasonStart = seasonStartDate(now, zone);
  const rounds = ids.length ? await loadSeasonRounds(sb, ids, { surface: SURFACE, since: widest.priorFrom }) : { rounds: [] as ChRound[], error: false };
  const read = rounds.error ? null : await sgPolicyAtSource(sb, rounds.rounds, SURFACE).catch((err: unknown) => {
    log('strokes gained policy', err);
    return null;
  });
  // A measured-rounds read that fails under `exclude` doesn't throw: it hands the rounds back untouched, estimates and all, with
  // `early.error` (logged where it failed). Strokes gained is then unread, never worked out from estimates the policy leaves out;
  // the minutes still stand (Codex review, Dec 2026).
  const policy = read?.early?.error ? null : read;
  const sg = {} as Record<ChInsightWeeks, ChInsightsSg>;
  for (const weeks of INSIGHT_WEEKS) {
    const w = insightWindow(today, weeks);
    // Strokes gained runs to today: a round can't be played in the rest of this week.
    const span = { from: w.from, to: today, priorFrom: w.priorFrom, priorTo: w.priorTo };
    sg[weeks] = { team: policy ? sgOver(policy.rounds, ids, span, seasonStart) : { status: 'failed' } };
  }
  if (rounds.error) log('rounds', new Error('the rounds for strokes gained did not read'));

  const limits: ChInsightsLimits = hours ? { settings: hours.settings, from: hours.settingsFrom, failed: hours.settingsError } : { settings: DEFAULT_HOURS_SETTINGS, from: 'default', failed: true };
  return { status: 'ready', data: { teamName: (team.data as { name?: string | null } | null)?.name ?? null, zone, today, practices, sg, limits } };
}
