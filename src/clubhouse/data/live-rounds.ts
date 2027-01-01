import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { dayInZone, fetchLiveSnapshot, readRoster } from '../live/live-queries';
import { laneMatchesScope, type LiveScope } from '../live/scope';
import { EMPTY_SNAPSHOT, type LiveLane, type LiveSnapshot } from '../live/model';
import { loadTeamZone } from './season';
import { formatClock, weekdayMonthDay } from '../lib/dates';
import type { QuietDay } from '../live/quiet-day';
import { eventDaySpan } from '@/lib/calendar/timezone';
import { calculateStatsFromShots, type HoleInfo, type RawShot, type RoundInfo } from '@/lib/utils/golf-stats-calculator-shots';

export type { LiveScope } from '../live/scope';

/**
 * Live rounds (P-6): the first paint of Home's Live now card, the live view, the player's own card and the teammates
 * card. One server read through the viewer's own session, so RLS decides who sees what: a coach sees the rounds their
 * players share (and every qualifier and tournament round), a player sees their own and, when they are not on the course
 * themselves, the practice rounds teammates shared with the team. The client hook polls the same reads afterwards
 * (`live/live-queries.ts`). Until held migration 20261025050000 is applied the table is absent and this reads the v0 poll
 * (qualifier and tournament rounds only); nothing here writes, and shot tracking is untouched.
 */

export interface LiveLoadInput {
  teamId: string;
  viewer: { role: 'coach' | 'player'; playerId: string | null };
  scope?: LiveScope;
  now?: Date;
}

export async function loadLiveRounds(input: LiveLoadInput): Promise<LiveSnapshot> {
  const supabase = await createClient();
  const now = input.now ?? new Date();
  try {
    const zone = await loadTeamZone(supabase, input.teamId, 'live');
    const snap = await fetchLiveSnapshot(supabase, { teamId: input.teamId, role: input.viewer.role, playerId: input.viewer.playerId, now, zone });
    if (snap.error) chLogServer('live', 'lanes', new Error('a live rounds read failed'));
    const scope = input.scope;
    return scope ? { ...snap, lanes: snap.lanes.filter((l) => laneMatchesScope(l, scope)) } : snap;
  } catch (error) {
    chLogServer('live', 'snapshot', error);
    return { ...EMPTY_SNAPSHOT(input.teamId), fetchedAt: now.toISOString(), error: true };
  }
}

/** A calendar day as the lanes write theirs. */
const isoDate = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The calendar event behind `?event=`: its day (in the team's zone) and course, which narrow the lanes. An all-day event is
 * the day the team wrote, and one that lasts days is today while it is being played (`eventDaySpan`, the calendar's own rule).
 */
export async function loadEventScope(input: { teamId: string; eventId: string; now?: Date }): Promise<LiveScope | null> {
  const supabase = await createClient();
  const [zone, ev] = await Promise.all([
    loadTeamZone(supabase, input.teamId, 'live'),
    supabase.from('golf_events').select('title, start_time, end_time, all_day, course_id').eq('id', input.eventId).eq('team_id', input.teamId).maybeSingle(),
  ]);
  if (ev.error) chLogServer('live', 'event', ev.error);
  const row = ev.data as { title: string | null; start_time: string; end_time: string | null; all_day: boolean | null; course_id: string | null } | null;
  if (!row) return null;
  const label = row.title?.trim();
  const span = eventDaySpan(row, zone);
  const today = dayInZone(input.now ?? new Date(), zone);
  const first = span ? isoDate(span.first) : null;
  const date = span && first! <= today && today <= isoDate(span.last) ? today : first;
  return { eventId: input.eventId, date, courseId: row.course_id, ...(label ? { label } : {}) };
}

/**
 * The name of the player or the qualifier a link narrows Live to, so the page can say what it shows. Null when it can't be
 * read: the page then says "one player" or "one qualifier" and never goes quiet about being narrowed.
 */
export async function loadScopeName(input: { teamId: string; scope: LiveScope }): Promise<string | null> {
  const { playerId, qualifierId } = input.scope;
  if (!playerId && !qualifierId) return null;
  const supabase = await createClient();
  try {
    if (playerId) {
      const { roster, error } = await readRoster(supabase, [playerId]);
      if (error) chLogServer('live', 'scopeName', new Error('the name of a linked player failed to load'));
      return roster[playerId] || null;
    }
    const q = await supabase.from('golf_qualifiers').select('name').eq('id', qualifierId!).eq('team_id', input.teamId).maybeSingle();
    if (q.error) chLogServer('live', 'scopeName', q.error);
    return (q.data as { name: string | null } | null)?.name?.trim() || null;
  } catch (error) {
    chLogServer('live', 'scopeName', error);
    return null;
  }
}

/** The names of the qualifiers being played, for the page's qualifier card. A read that fails leaves the round and course to name it. */
export async function loadQualifierNames(input: { teamId: string; ids: readonly string[] }): Promise<Record<string, string>> {
  if (!input.ids.length) return {};
  const supabase = await createClient();
  const q = await supabase.from('golf_qualifiers').select('id, name').eq('team_id', input.teamId).in('id', [...input.ids]);
  if (q.error) chLogServer('live', 'qualifierNames', q.error);
  return Object.fromEntries(((q.data ?? []) as Array<{ id: string; name: string | null }>).flatMap((r) => (r.name?.trim() ? [[r.id, r.name.trim()]] : [])));
}

/** How many of the last day's rounds the quiet page lists. */
const QUIET_ROUNDS = 6;

/**
 * What the page shows while nobody is out: the last day the team's players posted rounds, best first, and the next tournament or
 * qualifier on the calendar. Each half is null when it can't be read or there is none, and the page then leaves it out.
 */
export async function loadQuietDay(input: { teamId: string; now?: Date }): Promise<QuietDay> {
  const supabase = await createClient();
  const now = input.now ?? new Date();
  const [zone, members] = await Promise.all([
    loadTeamZone(supabase, input.teamId, 'live'),
    supabase.from('golf_team_members').select('player_id').eq('team_id', input.teamId).eq('status', 'active'),
  ]);
  if (members.error) chLogServer('live', 'quietMembers', members.error);
  const ids = ((members.data ?? []) as Array<{ player_id: string }>).map((m) => m.player_id);
  const today = dayInZone(now, zone);
  // An all-day event is kept at its day's own midnight, so one that is on today still starts "before" now: read from yesterday and sort it out below.
  const since = new Date(now.getTime() - 48 * 3_600_000).toISOString();
  const [rounds, events] = await Promise.all([
    ids.length
      ? supabase.from('golf_rounds').select('id, player_id, course_name, round_date, total_score, score_to_par, holes_played').in('player_id', ids).eq('is_test', false).eq('status', 'completed').order('round_date', { ascending: false }).order('id', { ascending: false }).limit(60)
      : null,
    supabase.from('golf_events').select('id, title, event_type, start_time, end_time, all_day, location, status, cancelled_at').eq('team_id', input.teamId).in('event_type', ['tournament', 'qualifier']).gte('start_time', since).order('start_time', { ascending: true }).limit(12),
  ]);
  if (rounds?.error) chLogServer('live', 'quietRounds', rounds.error);
  if (events.error) chLogServer('live', 'quietEvents', events.error);

  type Round = { id: string; player_id: string; course_name: string | null; round_date: string; total_score: number | null; score_to_par: number | null; holes_played: number | null };
  const rows = ((rounds?.data ?? []) as Round[]).filter((r) => r.total_score != null);
  const day = rows[0]?.round_date ?? null;
  const last = rows.filter((r) => r.round_date === day);
  const { roster } = last.length ? await readRoster(supabase, last.map((r) => r.player_id)) : { roster: {} as Record<string, string> };
  const listed = last
    .map((r) => ({ id: r.id, name: roster[r.player_id] || 'Player', course: r.course_name, total: r.total_score!, toPar: r.score_to_par, holes: r.holes_played ?? 18 }))
    .sort((a, b) => (a.toPar ?? Infinity) - (b.toPar ?? Infinity) || a.name.localeCompare(b.name));

  type Event = { id: string; title: string | null; event_type: string; start_time: string; end_time: string | null; all_day: boolean | null; location: string | null; status: string | null; cancelled_at: string | null };
  const next = ((events.data ?? []) as Event[]).flatMap((e) => {
    if (e.cancelled_at || e.status === 'cancelled') return [];
    const span = eventDaySpan(e, zone);
    if (!span || isoDate(span.first) < today || (!e.all_day && Date.parse(e.start_time) < now.getTime())) return [];
    return [{ id: e.id, title: e.title?.trim() || (e.event_type === 'qualifier' ? 'Qualifier' : 'Tournament'), kind: e.event_type as 'tournament' | 'qualifier', day: isoDate(span.first) === today ? 'Today' : weekdayMonthDay(isoDate(span.first)), time: e.all_day ? null : formatClock(e.start_time, zone), place: e.location?.trim() || null, href: `/golf/dashboard/calendar?event=${e.id}` }];
  })[0];
  return { last: day && listed.length ? { day: day === today ? 'Today' : weekdayMonthDay(day), count: listed.length, rounds: listed.slice(0, QUIET_ROUNDS) } : null, next: next ?? null };
}

/** The viewer's own lane (any round type), for the own card and the Dock. Null when they have no round in progress. */
export async function loadOwnLiveRound(input: { teamId: string; playerId: string; now?: Date }): Promise<LiveLane | null> {
  const snap = await loadLiveRounds({ teamId: input.teamId, viewer: { role: 'player', playerId: input.playerId }, now: input.now });
  return snap.lanes.find((l) => l.playerId === input.playerId && (l.phase === 'on_course' || l.phase === 'finished')) ?? null;
}

/** Strokes gained so far this round, by leg (the own card, practice rounds only). A leg with no shots yet is null. */
export interface OwnLegs {
  tee: number | null;
  approach: number | null;
  short: number | null;
  putting: number | null;
}

/** What Player Home needs from the live feed: the first-paint snapshot, and the legs of a practice round in progress. */
export interface ChPlayerLive {
  snapshot: LiveSnapshot;
  legs: OwnLegs | null;
}

/**
 * Strokes gained by leg for the round in progress, from the shots it has so far. Reads only (golf_shots, golf_holes, the
 * scale RPC) and uses the same engine and per-team baseline scale as the stats pages, so the figure agrees with the one
 * the round shows once it is posted. Null when no shot has been recorded or a read failed: the card hides the grid.
 */
export async function loadOwnLegs(input: { roundId: string; playerId: string; roundDate: string; courseName: string | null; holesPlanned: number }): Promise<OwnLegs | null> {
  const supabase = await createClient();
  try {
    const [shots, holes, scale] = await Promise.all([
      supabase.from('golf_shots').select('*').eq('round_id', input.roundId).order('hole_number').order('shot_number').order('id', { ascending: true }).limit(1000),
      supabase.from('golf_holes').select('round_id, hole_number, par, yardage, gir, score, putts, fairway_hit, sand_save, penalty_strokes').eq('round_id', input.roundId).limit(40),
      supabase.rpc('sg_scale_for_player', { p_player_id: input.playerId }),
    ]);
    if (shots.error || holes.error) {
      chLogServer('live', 'ownLegs', shots.error ?? holes.error ?? new Error('own legs read failed'));
      return null;
    }
    if (!shots.data?.length) return null;
    const sgScale = typeof scale.data === 'number' && scale.data > 0 ? scale.data : 1;
    const rawShots: RawShot[] = shots.data.map((s) => ({
      id: s.id,
      round_id: s.round_id,
      hole_number: s.hole_number,
      shot_number: s.shot_number,
      shot_type: s.shot_type,
      club_type: s.club_type,
      lie_before: s.lie_before,
      lie_after: s.lie_after,
      distance_to_hole_before: s.distance_to_hole_before,
      distance_unit_before: s.distance_unit_before,
      distance_to_hole_after: s.distance_to_hole_after,
      distance_unit_after: s.distance_unit_after,
      shot_distance: s.shot_distance,
      result: s.result,
      miss_direction: s.miss_direction,
      putt_break: s.putt_break,
      putt_distance_feet: s.putt_distance_feet,
      putt_slope: s.putt_slope,
      putt_made: s.putt_made,
      is_penalty: s.is_penalty,
      penalty_type: s.penalty_type,
    }));
    const holeInfo: HoleInfo[] = (holes.data ?? []).map((h) => ({
      round_id: h.round_id,
      hole_number: h.hole_number,
      par: h.par,
      yardage: h.yardage ?? null,
      gir: h.gir ?? null,
      score: h.score ?? null,
      putts: h.putts ?? null,
      fairway_hit: h.fairway_hit ?? null,
      sand_save: h.sand_save ?? null,
      penalty_strokes: h.penalty_strokes ?? null,
    }));
    const round: RoundInfo = { id: input.roundId, round_date: input.roundDate, course_name: input.courseName, round_type: 'practice', holes_played: input.holesPlanned };
    const stats = calculateStatsFromShots(rawShots, holeInfo, [round], { sgScale });
    const legs: OwnLegs = { tee: stats.strokesGainedTee, approach: stats.strokesGainedApproach, short: stats.strokesGainedAroundGreen, putting: stats.strokesGainedPutting };
    return Object.values(legs).some((v) => v != null) ? legs : null;
  } catch (error) {
    chLogServer('live', 'ownLegs', error);
    return null;
  }
}

/** Player Home's live data: the viewer's lane and the teammates' (RLS decides), and the legs for a practice round. */
export async function loadPlayerLive(input: { teamId: string; playerId: string; now?: Date }): Promise<ChPlayerLive> {
  const snapshot = await loadLiveRounds({ teamId: input.teamId, viewer: { role: 'player', playerId: input.playerId }, now: input.now });
  const own = snapshot.lanes.find((l) => l.playerId === input.playerId && (l.phase === 'on_course' || l.phase === 'finished'));
  const legs = own && own.roundType === 'practice' ? await loadOwnLegs({ roundId: own.roundId, playerId: own.playerId, roundDate: own.roundDate, courseName: own.courseName, holesPlanned: own.holesPlanned }) : null;
  return { snapshot, legs };
}
