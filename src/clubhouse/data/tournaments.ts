import 'server-only';
import { countRoster, readRosterLimit, rosterChip, rosterOverText } from '@/lib/golf/roster-limit';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { readTeammateRoundTotals } from '@/lib/golf/teammate-round-reads';
import { todayIsoInZone } from '@/lib/golf/timezone';
import { logServerEvent } from '@/lib/server-error-logger';
import { isTourSchemaMissing } from '@/lib/golf/tournament-refusals';
import { holeScramble } from '@/lib/golf/stat-formulas';
import { addDays } from '@/lib/calendar/span-dates';
import { isoDay } from '../lib/dates';
import { isScoreCountable } from './round-scope';
import { HOME_TRIP_COLUMNS, type ChHomeTripRow } from './home-trips';
import { loadTeamZone } from './season';
import { TRIP_DAYS_KEPT, tripChoices, tripFor } from './tournament-trips';
import { chLogServer } from '../lib/track-server';
import { playsRound } from '../screens/tournaments/import/plan';
import { suggestLinks, type LinkCandidateRound, type LinkEventRound } from '../screens/tournaments/links';
import {
  courseOf,
  eventRoundPar,
  ratingFor,
  vsRatingOf,
  playerOf,
  seasonIdOf,
  seasonsFor,
  shapeEvent,
  shapeHoles,
  type TourCourseInput,
  type TourHoleRow,
  linkedRoundOf,
  type TourLinkedRound,
  type TourPlayerInput,
  type TourRawEvent,
  type TourRawRound,
} from './tournaments-shape';
import {
  TOUR_COLUMNS,
  tourTable,
  type TourAdviceGiverRow,
  type TourEntryRow,
  type TourFieldScoreRow,
  type TourFieldTeamRow,
  type TourLinkCandidateRow,
  type TourLinkDismissalRow,
  type TourPlayerNoteRow,
  type TourScoreNoteRow,
  type TourPlayerRoundRow,
  type TourReflectionRow,
  type TourReviewRow,
  type TourRoundLineupRow,
  type TourRoundRow,
  type TourRow,
  type TourTeamSeasonRow,
} from '@/lib/golf/tournaments-tables';
import { loadQualifyingWorkspace } from '@/lib/coachhelm/v3/qualifying/loader';
import { candidateStats } from '../screens/tournaments/lineup-model';
import { parseSelectionState } from '../screens/qualifiers/model';
import { cardOf, revealOf, type FinalScore, type MyLineupRow } from '../screens/tournaments/reveal-model';
import { andList, roundToStart } from '../screens/tournaments/format';
import { scoreCounts } from '../screens/tournaments/scoring';
import { buildLive, type LiveHoleRow } from '../screens/tournaments/live-model';
import { openEvents } from '../screens/tournaments/event-order';
import { calendarEntryOf, setupGroups, type ChTourSetupGroup } from '../screens/tournaments/setup-groups';
import type {
  ChTourCompareData,
  ChTourCompareRound,
  ChTourCourse,
  ChTourDeskData,
  ChTourTrack,
  ChTourEvent,
  ChTourEventDraft,
  ChTourFormData,
  ChTourHeadToHead,
  ChTourHistoryData,
  ChTourHistoryPoint,
  ChTourHomeData,
  ChTourLineupData,
  ChTourLinksData,
  ChTourLiveSnapshot,
  ChTourScoreSheet,
  ChTourNextUp,
  ChTourPlayer,
  ChTourPlayerData,
  ChTourPlayerEvent,
  ChTourPlayerRound,
  ChTourReview,
  ChTourTeam,
} from '../screens/tournaments/types';

/**
 * P016 Tournaments loaders: the seventeen held tables (typed by hand in `tournaments-tables.ts`) read through the
 * server client under RLS, shaped by `tournaments-shape.ts` and the engines into the view shapes the preview fixtures
 * produce. Every loader answers one of four ways:
 *   - `ready`: the data (sections whose own read failed carry their `errors` flag);
 *   - `not_set_up`: a tournament table or RPC is missing (the held migrations are not applied: PGRST205, 42P01,
 *     PGRST202 …). The route draws "not set up yet" (CH-16302), never a crash and never an empty season;
 *   - `missing`: the event is not this team's (or does not exist);
 *   - `failed`: the page's one read failed (the view's CH-16201).
 * Lists that grow (tournaments, rounds, scores, the comparison pool, holes) page past PostgREST's 1,000-row cap.
 *
 * Players: held file 2 still lets a player read a lineup the coach is drafting until file 4 replaces those rules, so
 * the player loader is the first line (D-85): it reads the events, their dates and the player's own rows only.
 */

export type TourLoad<T> = { kind: 'ready'; data: T } | { kind: 'not_set_up' } | { kind: 'missing' } | { kind: 'failed' };

type Supabase = Awaited<ReturnType<typeof createClient>>;
type ReadError = { message: string; code?: string | null };

export interface TourCtx {
  supabase: Supabase;
  teamId: string;
  role: 'coach' | 'player';
  playerId: string | null;
  now: string;
}

class NotSetUp extends Error {}
class ReadFailed extends Error {
  constructor(
    readonly read: string,
    override readonly cause: ReadError,
  ) {
    super(`${read}: ${cause.message}`);
  }
}

let reportedNotSetUp = false;

/** The held schema is not there yet: said once per server process, as an event, not an error (preview and dev read production). */
function noteNotSetUp(read: string): void {
  if (reportedNotSetUp) return;
  reportedNotSetUp = true;
  void logServerEvent(`[clubhouse tournaments] ${read}: the held Tournaments migrations are not applied; showing "not set up yet"`, {
    action: 'clubhouse.tournaments.notSetUp',
    featureArea: 'calendar_events',
    tags: { ui: 'clubhouse', surface: 'tournaments' },
  });
}

function check<T>(read: string, res: { data: T[] | null; error: ReadError | null }): T[] {
  if (res.error) {
    if (isTourSchemaMissing(res.error)) {
      noteNotSetUp(read);
      throw new NotSetUp(read);
    }
    throw new ReadFailed(read, res.error);
  }
  return res.data ?? [];
}

/** Runs a loader body, turning the two read failures into their answers. */
async function guard<T>(surface: string, body: () => Promise<TourLoad<T>>): Promise<TourLoad<T>> {
  try {
    return await body();
  } catch (err) {
    if (err instanceof NotSetUp) return { kind: 'not_set_up' };
    if (err instanceof ReadFailed) {
      chLogServer(`tournaments.${surface}`, err.read, err.cause, 'calendar_events');
      return { kind: 'failed' };
    }
    throw err;
  }
}

/** Every row of one paginated query (ordered, so pages never overlap). */
async function all<T>(read: string, make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: ReadError | null }>): Promise<T[]> {
  return check(read, await fetchAllRowsResult<T>(make));
}

/** Every row for a list of ids, in chunks (URL length) and pages (the row cap). */
async function allIn<T>(read: string, ids: readonly string[], make: (chunk: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: ReadError | null }>): Promise<T[]> {
  const out: T[] = [];
  for (const chunk of chunkIds([...new Set(ids)])) out.push(...(await all(read, (from, to) => make(chunk, from, to))));
  return out;
}

/** Each section's own read: a failure flags the section instead of failing the page. */
async function section<T>(surface: string, read: string, body: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await body() };
  } catch (err) {
    if (err instanceof NotSetUp) throw err;
    chLogServer(`tournaments.${surface}`, read, err instanceof ReadFailed ? err.cause : err, 'calendar_events');
    return { ok: false };
  }
}


// ── Context ─────────────────────────────────────────────────────────────────────────────────────────────────────

export async function tourContext(team: { role: 'coach'; teamId: string } | { role: 'player'; teamId: string; playerId: string }): Promise<TourCtx> {
  return {
    supabase: await createClient(),
    teamId: team.teamId,
    role: team.role,
    playerId: team.role === 'player' ? team.playerId : null,
    now: new Date().toISOString(),
  };
}

interface TeamInfo {
  team: ChTourTeam;
  gender: 'mens' | 'womens';
  today: string;
}

async function readTeam(ctx: TourCtx): Promise<TeamInfo> {
  const [{ data, error }, tz] = await Promise.all([
    ctx.supabase.from('golf_teams').select('id, name, gender').eq('id', ctx.teamId).maybeSingle(),
    loadTeamZone(ctx.supabase, ctx.teamId, 'tournaments'),
  ]);
  if (error || !data) throw new ReadFailed('team', error ?? { message: 'team not found' });
  // The team's clock, the settings zone every Clubhouse loader reads (`loadTeamZone`); a round day is a date on it. DF-C-07: it fell
  // back to `golf_teams.timezone`, which Settings never writes, and took a zone that isn't one as given.
  const today = todayIsoInZone(tz, new Date(ctx.now));
  const season = seasonIdOf(today);
  const label = `${data.name} · ${season.slice(0, 4)}–${season.slice(5)}`;
  return { team: { id: data.id, name: data.name, label, timezone: tz }, gender: data.gender === 'womens' ? 'womens' : 'mens', today };
}

async function readSeasonProfiles(ctx: TourCtx): Promise<TourTeamSeasonRow[]> {
  return all<TourTeamSeasonRow>('seasons', (from, to) =>
    tourTable(ctx.supabase, 'golf_team_seasons').select(TOUR_COLUMNS.golf_team_seasons).eq('team_id', ctx.teamId).order('season', { ascending: true }).range(from, to),
  );
}

/** The roster as the views name it: every membership (alumni stay with the events they played). */
async function readPlayers(ctx: TourCtx, seasonEndYear: number): Promise<ChTourPlayer[]> {
  const members = await all<{ player_id: string; status: string | null; availability: string | null }>('roster', (from, to) =>
    ctx.supabase.from('golf_team_members').select('player_id, status, availability').eq('team_id', ctx.teamId).order('player_id', { ascending: true }).range(from, to),
  );
  const profiles = await readGolfPlayerProfiles(ctx.supabase, { playerIds: members.map((m) => m.player_id) });
  if (profiles.error) throw new ReadFailed('profiles', profiles.error);
  const byId = new Map(profiles.data.map((p) => [p.id, p]));
  return members
    .map((m): TourPlayerInput => {
      const p = byId.get(m.player_id);
      return { id: m.player_id, firstName: p?.first_name ?? null, lastName: p?.last_name ?? null, avatarUrl: p?.avatar_url ?? null, graduationYear: p?.graduation_year ?? null, status: m.status, availability: m.availability };
    })
    .map((p) => playerOf(p, seasonEndYear))
    .sort((a, b) => Number(a.alumni) - Number(b.alumni) || a.name.localeCompare(b.name));
}

async function readCourses(ctx: TourCtx, courseIds: readonly string[], teeIds: readonly string[]): Promise<{ courses: Record<string, ChTourCourse>; tees: Map<string, { par: number | null; rating: number | null; name: string }> }> {
  const ids = courseIds.filter(Boolean);
  const rows = ids.length
    ? await allIn<{ id: string; name: string; par: number | null; course_rating: number | null }>('courses', ids, (chunk, from, to) =>
        ctx.supabase.from('golf_courses').select('id, name, par, course_rating').in('id', chunk).order('id', { ascending: true }).range(from, to),
      )
    : [];
  // Totals still work without the holes, so a failed read of them never takes the page down.
  const holeRows = await section('courses', 'courseHoles', () =>
    allIn<{ course_id: string; hole_number: number; par: number; yardage: number | null; handicap_index: number | null }>('courseHoles', ids, (chunk, from, to) =>
      ctx.supabase.from('golf_course_holes').select('course_id, hole_number, par, yardage, handicap_index').in('course_id', chunk).order('course_id', { ascending: true }).order('hole_number', { ascending: true }).range(from, to),
    ),
  );
  const holesOf = (id: string) => (holeRows.ok ? holeRows.value : []).filter((h) => h.course_id === id).map((h) => ({ n: h.hole_number, par: h.par, handicap: h.handicap_index, yards: h.yardage }));
  const teeRows = teeIds.length
    ? await allIn<{ id: string; course_id: string; tee_name: string; total_par: number | null; course_rating: number | null; holes?: Array<{ hole_number: number; yardage: number | null }> | null }>('tees', teeIds, (chunk, from, to) =>
        ctx.supabase.from('golf_course_tees').select('id, course_id, tee_name, total_par, course_rating, holes:golf_course_tee_holes(hole_number, yardage)').in('id', chunk).order('id', { ascending: true }).range(from, to),
      )
    : [];
  const tees = new Map(teeRows.map((t) => [t.id, { par: t.total_par, rating: t.course_rating, name: t.tee_name }]));
  const courses: Record<string, ChTourCourse> = {};
  for (const c of rows) {
    const tee = teeRows.find((t) => t.course_id === c.id);
    // A tee with its own yardages is the tee named on the page, so its lengths win over the course's.
    const own = new Map((tee?.holes ?? []).flatMap((h) => (h.yardage ? [[h.hole_number, h.yardage] as const] : [])));
    const input: TourCourseInput = { id: c.id, name: c.name, par: tee?.total_par ?? c.par, rating: tee?.course_rating ?? c.course_rating, tees: tee?.tee_name ?? null, holes: holesOf(c.id).map((h) => ({ ...h, yards: own.get(h.n) ?? h.yards })) };
    courses[c.id] = courseOf(input);
  }
  return { courses, tees };
}

// ── Events ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface EventsRead {
  events: ChTourEvent[];
  raws: TourRawEvent[];
  courses: Record<string, ChTourCourse>;
  /** Linked GolfHelm rounds with holes, for the desk's ledger. */
  linkedIds: string[];
}

/**
 * The team's tournaments (or the given ones) with everything an event needs. `own` limits the scores read to one
 * player's (the player loader: never teammates' rows or the lineup).
 */
async function readEvents(ctx: TourCtx, tz: string, opts: { ids?: string[]; own?: string } = {}): Promise<EventsRead> {
  const base = (from: number, to: number) => {
    let q = tourTable(ctx.supabase, 'golf_tournaments').select(TOUR_COLUMNS.golf_tournaments).eq('team_id', ctx.teamId);
    if (opts.ids) q = q.in('id', opts.ids);
    return q.order('start_date', { ascending: true }).order('id', { ascending: true }).range(from, to);
  };
  const ts = await all<TourRow>('tournaments', base);
  if (!ts.length) return { events: [], raws: [], courses: {}, linkedIds: [] };
  const tids = ts.map((t) => t.id);
  const rounds = await allIn<TourRoundRow>('rounds', tids, (chunk, from, to) =>
    tourTable(ctx.supabase, 'golf_tournament_rounds').select(TOUR_COLUMNS.golf_tournament_rounds).in('tournament_id', chunk).order('round_event_id', { ascending: true }).range(from, to),
  );
  const rids = rounds.map((r) => r.round_event_id);
  const own = opts.own;
  const [events, entries, lineups, playerRounds, fieldTeams] = await Promise.all([
    allIn<{ id: string; start_time: string; all_day: boolean | null; status: string | null }>('roundEvents', rids, (chunk, from, to) =>
      ctx.supabase.from('golf_events').select('id, start_time, all_day, status').in('id', chunk).order('id', { ascending: true }).range(from, to),
    ),
    own
      ? Promise.resolve([] as TourEntryRow[])
      : allIn<TourEntryRow>('entries', tids, (chunk, from, to) =>
          tourTable(ctx.supabase, 'golf_tournament_entries').select(TOUR_COLUMNS.golf_tournament_entries).in('tournament_id', chunk).order('player_id', { ascending: true }).range(from, to),
        ),
    own
      ? Promise.resolve([] as TourRoundLineupRow[])
      : allIn<TourRoundLineupRow>('roundLineups', rids, (chunk, from, to) =>
          tourTable(ctx.supabase, 'golf_tournament_round_lineups').select(TOUR_COLUMNS.golf_tournament_round_lineups).in('round_event_id', chunk).order('player_id', { ascending: true }).range(from, to),
        ),
    allIn<TourPlayerRoundRow>('playerRounds', rids, (chunk, from, to) => {
      let q = tourTable(ctx.supabase, 'golf_tournament_player_rounds').select(TOUR_COLUMNS.golf_tournament_player_rounds).in('round_event_id', chunk);
      if (own) q = q.eq('player_id', own);
      return q.order('player_id', { ascending: true }).range(from, to);
    }),
    own
      ? Promise.resolve([] as TourFieldTeamRow[])
      : allIn<TourFieldTeamRow>('fieldTeams', tids, (chunk, from, to) =>
          tourTable(ctx.supabase, 'golf_tournament_field_teams').select(TOUR_COLUMNS.golf_tournament_field_teams).in('tournament_id', chunk).order('id', { ascending: true }).range(from, to),
        ),
  ]);
  const fieldScores = fieldTeams.length
    ? await allIn<TourFieldScoreRow>('fieldScores', fieldTeams.map((f) => f.id), (chunk, from, to) =>
        tourTable(ctx.supabase, 'golf_tournament_field_scores').select(TOUR_COLUMNS.golf_tournament_field_scores).in('field_team_id', chunk).order('field_team_id', { ascending: true }).order('round_number', { ascending: true }).range(from, to),
      )
    : [];

  const linkedIds = playerRounds.map((p) => p.round_id).filter((x): x is string => !!x);
  const [linkedRows, holeRounds] = await Promise.all([
    allIn<{ id: string; status: string | null; total_score: number | null; strokes_gained_total: number | null; holes_played: number | null }>('linkedRounds', linkedIds, (chunk, from, to) =>
      ctx.supabase.from('golf_rounds').select('id, status, total_score, strokes_gained_total, holes_played').in('id', chunk).order('id', { ascending: true }).range(from, to),
    ),
    allIn<{ round_id: string; score: number | null }>('linkedHoles', linkedIds, (chunk, from, to) =>
      ctx.supabase.from('golf_holes').select('round_id, score').in('round_id', chunk).not('score', 'is', null).order('id', { ascending: true }).range(from, to),
    ),
  ]);
  const withHoles = new Set(holeRounds.map((h) => h.round_id));
  const scored = new Map<string, { n: number; sum: number }>();
  for (const h of holeRounds) {
    const c = scored.get(h.round_id) ?? { n: 0, sum: 0 };
    scored.set(h.round_id, { n: c.n + 1, sum: c.sum + (h.score ?? 0) });
  }
  const linked: Record<string, TourLinkedRound> = {};
  const tourHoles = new Map(ts.map((t) => [t.id, t.holes_per_round]));
  const eventHoles = new Map(rounds.map((r) => [r.round_event_id, tourHoles.get(r.tournament_id)]));
  const holesOf = new Map(playerRounds.map((p) => [p.round_id, eventHoles.get(p.round_event_id)]));
  for (const r of linkedRows) linked[r.id] = linkedRoundOf(r, scored.get(r.id), withHoles.has(r.id), holesOf.get(r.id));

  const courseIds = [...new Set([...ts.map((t) => t.course_id), ...rounds.map((r) => r.course_id)].filter((x): x is string => !!x))];
  const teeIds = [...new Set(rounds.map((r) => r.tee_id).filter((x): x is string => !!x))];
  const { courses, tees } = await readCourses(ctx, courseIds, teeIds);
  const startById = new Map(events.map((e) => [e.id, e.start_time]));
  // An all-day round is stored at midnight UTC of its day: read in the team's zone it fell on the day before (audit
  // 2026-10-31: every all-day tournament round on two teams). A cancelled calendar entry is a cancelled round.
  const allDayById = new Map(events.map((e) => [e.id, e.all_day === true]));
  const cancelledById = new Map(events.map((e) => [e.id, e.status === 'cancelled']));

  const raws: TourRawEvent[] = ts.map((t) => {
    const mine = rounds.filter((r) => r.tournament_id === t.id);
    const ids = new Set(mine.map((r) => r.round_event_id));
    const ftIds = new Set(fieldTeams.filter((f) => f.tournament_id === t.id).map((f) => f.id));
    return {
      t,
      rounds: mine.map((r): TourRawRound => {
        const start = startById.get(r.round_event_id);
        const courseId = r.course_id ?? t.course_id;
        const tee = r.tee_id ? tees.get(r.tee_id) : undefined;
        const par18 = tee?.par ?? (courseId ? (courses[courseId]?.par ?? null) : null);
        const date = start ? (allDayById.get(r.round_event_id) ? start.slice(0, 10) : isoDay(start, tz)) : t.start_date;
        return { ...r, date, allDay: allDayById.get(r.round_event_id) === true, cancelled: cancelledById.get(r.round_event_id) === true, par: eventRoundPar(par18, t.holes_per_round), rating: tee?.rating ?? null, teeName: tee?.name ?? null };
      }),
      entries: entries.filter((e) => e.tournament_id === t.id),
      roundLineups: lineups.filter((l) => ids.has(l.round_event_id)),
      playerRounds: playerRounds.filter((p) => ids.has(p.round_event_id)),
      linked,
      fieldTeams: fieldTeams.filter((f) => f.tournament_id === t.id),
      fieldScores: fieldScores.filter((s) => ftIds.has(s.field_team_id)),
    };
  });
  return { events: raws.map((r) => shapeEvent(r, ctx.now, isoDay(ctx.now, tz))), raws, courses, linkedIds };
}

// ── Season home ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The hero's readiness and week (5.1): what is set and what is not, from the event's own rows only. */
function nextUp(e: ChTourEvent, courses: Record<string, ChTourCourse>): ChTourNextUp {
  const r1 = e.rounds[0];
  // A round taken off the calendar has nothing to get ready for, and is not the next thing to come.
  const on = e.rounds.filter((r) => !r.cancelled);
  const open = on.filter((r) => r.firstTeeAt == null);
  const lineupDone = e.lineup.status === 'locked' || e.lineup.status === 'published';
  const tees = on.length > 0 && !open.length;
  const course = e.courseIds.length > 0 && e.courseIds.every((id) => courses[id]);
  const readiness: ChTourNextUp['readiness'] = [
    { key: 'lineup', done: lineupDone, label: lineupDone ? 'Lineup published' : e.lineup.set ? `${e.lineup.set} of ${e.lineup.of} lineup spots set` : 'Lineup isn’t set', due: e.lineup.locksAt },
    { key: 'tees', done: tees, label: tees ? 'Tee times entered' : open.length && open.length < on.length ? `Tee time missing for round ${andList(open.map((r) => String(r.number)))}` : 'Tee times aren’t entered', due: null },
    { key: 'course', done: course, label: course ? 'Course set' : 'Course isn’t set', due: null },
  ];
  const ticks: ChTourNextUp['ticks'] = [
    ...(e.lineup.locksAt ? [{ at: e.lineup.locksAt, kind: 'lock' as const, label: 'Lineup locks', done: e.lineup.status === 'locked' }] : []),
    ...on.filter((r) => r.firstTeeAt).map((r) => ({ at: r.firstTeeAt!, kind: 'round' as const, label: `Round ${r.number}`, done: r.status !== 'upcoming' })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // On the team's day (coach audit, 13 Nov 2026): a round left live after its day is closed, not followed.
  const action: ChTourNextUp['action'] =
    e.show === 'needs_closing' ? 'close' : e.show === 'live' ? 'follow' : roundToStart(e) ? 'start' : e.lineup.status === 'none' || e.lineup.status === 'draft' ? 'build' : 'open';
  return { eventId: e.id, readiness: r1 ? readiness : readiness.slice(1), ticks, alsoThisWeek: [], action };
}

async function linkTeaser(ctx: TourCtx, events: ChTourEvent[]): Promise<{ candidates: number; high: number; matched: number } | null> {
  if (ctx.role !== 'coach') return null;
  const { data, error } = await ctx.supabase.rpc('golf_tournament_link_candidates' as never, { p_team_id: ctx.teamId } as never);
  if (error) throw isTourSchemaMissing(error) ? new NotSetUp('linkCandidates') : new ReadFailed('linkCandidates', error);
  const rows = (data ?? []) as TourLinkCandidateRow[];
  const suggestions = suggestLinks(rows.map((r) => candidateOf(r)), eventRoundsOf(events), { plays: playsIn(events) });
  return {
    candidates: rows.length,
    high: suggestions.filter((s) => s.match?.confidence === 'high' && !s.ambiguous).length,
    // Rounds matched to one of these events: the desk's "Link rounds (n)" for its event.
    matched: suggestions.filter((s) => s.match).length,
  };
}

const candidateOf = (r: TourLinkCandidateRow, startedAt: string | null = null): LinkCandidateRound => ({ id: r.round_id, playerId: r.player_id, date: r.round_date, courseId: r.course_id, courseName: r.course_name, score: r.total_score, roundType: r.round_type, holes: r.holes_played, startedAt });

/** Who plays each event round, as the link save decides it (its own lineup once locked, else the event's entries). */
function playsIn(events: readonly ChTourEvent[]): (playerId: string, roundEventId: string) => boolean {
  const at = new Map(events.flatMap((e) => e.rounds.map((r) => [r.roundEventId, { e, n: r.number }] as const)));
  return (playerId, roundEventId) => {
    const hit = at.get(roundEventId);
    return hit != null && playsRound(hit.e, playerId, hit.n);
  };
}

function eventRoundsOf(events: readonly ChTourEvent[]): LinkEventRound[] {
  return events.flatMap((e) => e.rounds.map((r) => ({ roundEventId: r.roundEventId, tournamentId: e.id, tournamentName: e.name, roundNumber: r.number, date: r.date, courseId: r.courseId || null, holes: e.format.holes })));
}

/**
 * P-5 4.11.3: this season's tournament events on the calendar with no tournament row yet: the coach's Set up from
 * calendar, and the player's On the calendar (TRN-C35). Series and cancelled events can't become tournaments, so they
 * aren't offered.
 */
async function readUntracked(ctx: TourCtx, info: { today: string; team: ChTourTeam }, events: readonly ChTourEvent[]): Promise<ChTourSetupGroup[]> {
  const tracked = new Set(events.flatMap((e) => e.rounds.map((r) => r.roundEventId)));
  const from = `${seasonIdOf(info.today).slice(0, 4)}-08-01T00:00:00Z`;
  const rows = await all<{ id: string; title: string; start_time: string; end_time: string | null; all_day: boolean | null }>('untracked', (a, b) =>
    ctx.supabase
      .from('golf_events')
      .select('id, title, start_time, end_time, all_day')
      .eq('team_id', ctx.teamId)
      .eq('event_type', 'tournament')
      .neq('status', 'cancelled')
      .is('recurrence_rule', null)
      .is('parent_event_id', null)
      .gte('start_time', from)
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(a, b),
  );
  // F-0025: each entry with its own last day, so one entry for a three-day event reads its three days (calendarEntryOf).
  return setupGroups(rows.filter((r) => !tracked.has(r.id)).map((r) => calendarEntryOf(r, info.team.timezone)), info.today);
}

export async function loadTournamentsHome(ctx: TourCtx): Promise<TourLoad<ChTourHomeData>> {
  return guard<ChTourHomeData>('home', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [profiles, players] = await Promise.all([readSeasonProfiles(ctx), readPlayers(ctx, seasonEnd)]);
    const read = await section('home', 'events', () => readEvents(ctx, info.team.timezone));
    const events = read.ok ? read.value.events : [];
    const seasons = seasonsFor(events.map((e) => e.startDate), info.today, info.gender, profiles);
    const season = seasons.find((s) => s.id === seasonIdOf(info.today)) ?? seasons[0]!;
    // The one on now or next to come leads; with nothing to come, the latest one nobody closed (TRN-C36).
    const { coming, toClose } = openEvents(events.filter((e) => !e.cancelled), info.today);
    const lead = coming[0] ?? toClose[0];
    const links = await section('home', 'links', () => linkTeaser(ctx, events));
    // P-5 4.11.3: a coach's Set up from calendar.
    const untracked = ctx.role === 'coach' ? await section('home', 'untracked', () => readUntracked(ctx, info, events)) : null;
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        team: info.team,
        season,
        seasons,
        players,
        courses: read.ok ? read.value.courses : {},
        events,
        next: lead ? nextUp(lead, read.ok ? read.value.courses : {}) : null,
        // The season path needs the division's rules verified (D-91), the ladder and heat map their own engines' loaders:
        // not built in this pass, so their sections stay empty rather than invented.
        path: null,
        ladder: [],
        heatmap: { playerIds: [], eventIds: [], cells: {} },
        links: links.ok ? links.value : null,
        errors: { ...(read.ok ? {} : { events: true as const }), ...(links.ok ? {} : { links: true as const }), ...(untracked && !untracked.ok ? { untracked: true as const } : {}) },
        untracked: untracked?.ok ? untracked.value : [],
      },
    };
  });
}

// ── Event desk (and its Review tab) ─────────────────────────────────────────────────────────────────────────────

async function readReview(ctx: TourCtx, e: ChTourEvent, players: ChTourPlayer[] = []): Promise<ChTourReview> {
  const [reviews, notes, reflections] = await Promise.all([
    all<TourReviewRow>('review', (from, to) => tourTable(ctx.supabase, 'golf_tournament_reviews').select(TOUR_COLUMNS.golf_tournament_reviews).eq('tournament_id', e.id).order('tournament_id').range(from, to)),
    all<TourPlayerNoteRow>('playerNotes', (from, to) => tourTable(ctx.supabase, 'golf_tournament_player_notes').select(TOUR_COLUMNS.golf_tournament_player_notes).eq('tournament_id', e.id).order('player_id').range(from, to)),
    all<TourReflectionRow>('reflections', (from, to) => tourTable(ctx.supabase, 'golf_tournament_reflections').select(TOUR_COLUMNS.golf_tournament_reflections).eq('tournament_id', e.id).order('player_id').range(from, to)),
  ]);
  const rv = reviews[0] ?? null;
  const team = [...new Set(e.playerRounds.filter((p) => p.role !== 'alternate').map((p) => p.playerId))];
  return {
    open: e.rounds.length > 0 && e.rounds.every((r) => r.status === 'final' || r.status === 'official'),
    layers: rv && (rv.observation || rv.hypothesis) ? [{ id: 'review', observation: rv.observation ?? '', evidence: '', hypothesis: rv.hypothesis ?? '' }] : [],
    // Leaks against the season baseline and players' season comparisons need the metric engine's season pool: left
    // empty (shown as nothing to say), never zero.
    leak: [],
    players: team.map((playerId) => {
      const n = notes.find((x) => x.player_id === playerId);
      const r = reflections.find((x) => x.player_id === playerId);
      const shared = n?.shared_at != null;
      return {
        playerId,
        vsSeason: null,
        vsSeasonSe: null,
        costlyHoles: [],
        reflection: r ? { text: r.body, at: r.updated_at } : null,
        fields: { shot: n?.shot_of_day ?? '', decision: n?.decision ?? '', focus: n?.next_focus ?? '' },
        shared: { shot: shared, decision: shared, focus: shared },
      };
    }),
    // The player's name, never their id (audit 2026-10-31: the Review drew reflections under a uuid).
    notes: reflections.map((r) => ({ id: `reflection:${r.player_id}`, author: players.find((p) => p.id === r.player_id)?.name ?? 'A player', kind: 'reflection' as const, text: r.body })),
    missingReflections: team.filter((id) => !reflections.some((r) => r.player_id === id)),
    savedAt: rv?.updated_at ?? null,
  };
}

async function staffNames(ctx: TourCtx): Promise<Array<{ id: string; name: string; userId: string }>> {
  const staff = await all<{ coach_id: string }>('staff', (from, to) => ctx.supabase.from('golf_team_coach_staff').select('coach_id').eq('team_id', ctx.teamId).order('coach_id').range(from, to));
  const coaches = await allIn<{ id: string; user_id: string; full_name: string | null }>('coaches', staff.map((s) => s.coach_id), (chunk, from, to) =>
    ctx.supabase.from('golf_coaches').select('id, user_id, full_name').in('id', chunk).order('id').range(from, to),
  );
  return coaches.map((c) => ({ id: c.id, userId: c.user_id, name: c.full_name?.trim() || 'Coach' }));
}

/** The team's trips Team Hub still lists, so a row here never opens a page without its trip. RLS lets a coach and the team's players read them. */
async function readTrips(ctx: TourCtx, today: string): Promise<ChHomeTripRow[]> {
  return all<ChHomeTripRow>('trips', (from, to) =>
    ctx.supabase.from('golf_travel_itineraries').select(HOME_TRIP_COLUMNS).eq('team_id', ctx.teamId).eq('is_test', false).gte('departure_date', addDays(today, -TRIP_DAYS_KEPT)).order('departure_date').order('id').range(from, to),
  );
}

/** How many earlier events on a course a player's page looks back over. */
const PAST_HERE = 6;

/** The team's events before this one on one of its courses, newest first. Names, days and courses only: no other event's scores. */
async function readEarlierHere(ctx: TourCtx, event: ChTourEvent) {
  if (!event.courseIds.length) return [];
  const earlier = await all<{ id: string; name: string; course_id: string | null; start_date: string }>('previousEvents', (from, to) =>
    tourTable(ctx.supabase, 'golf_tournaments').select('id, name, course_id, start_date').eq('team_id', ctx.teamId).lt('start_date', event.startDate).order('start_date', { ascending: false }).order('id', { ascending: true }).range(from, to),
  );
  const rounds = await allIn<{ tournament_id: string; course_id: string | null }>('previousRounds', earlier.map((t) => t.id), (chunk, from, to) =>
    tourTable(ctx.supabase, 'golf_tournament_rounds').select('tournament_id, course_id').in('tournament_id', chunk).order('round_event_id', { ascending: true }).range(from, to),
  );
  // A round with no course of its own is on the event's (`shapeEvent`).
  return earlier.filter((t) => rounds.some((r) => r.tournament_id === t.id && event.courseIds.includes(r.course_id ?? t.course_id ?? '')));
}

/** The last of them, named on the coach's page. */
async function readPrevious(ctx: TourCtx, event: ChTourEvent, today: string): Promise<ChTourDeskData['previous']> {
  const found = (await readEarlierHere(ctx, event))[0];
  return found ? { eventId: found.id, name: found.name, ...(found.start_date < poolStart(today) ? { beforePool: true as const } : {}) } : null;
}

export async function loadTournamentDesk(ctx: TourCtx, eventId: string): Promise<TourLoad<ChTourDeskData>> {
  return guard<ChTourDeskData>('desk', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [read, players] = await Promise.all([readEvents(ctx, info.team.timezone, { ids: [eventId] }), readPlayers(ctx, seasonEnd)]);
    const event = read.events.find((e) => e.id === eventId);
    if (!event) return { kind: 'missing' };
    const linked = event.playerRounds.filter((p) => p.roundId && p.holesKnown).map((p) => p.roundId!);
    const [holes, review, givers, trips] = await Promise.all([
      section('desk', 'holes', async () =>
        shapeHoles(
          event,
          await allIn<TourHoleRow>('holes', linked, (chunk, from, to) =>
            ctx.supabase.from('golf_holes').select('round_id, hole_number, par, score').in('round_id', chunk).order('round_id').order('hole_number').range(from, to),
          ),
        ),
      ),
      section('desk', 'review', () => readReview(ctx, event, players)),
      section('desk', 'adviceGivers', async () => {
        const rows = await all<TourAdviceGiverRow>('adviceGivers', (from, to) =>
          tourTable(ctx.supabase, 'golf_tournament_advice_givers').select(TOUR_COLUMNS.golf_tournament_advice_givers).eq('tournament_id', eventId).order('user_id').range(from, to),
        );
        const staff = await staffNames(ctx);
        return rows.map((r) => staff.find((s) => s.userId === r.user_id)?.name ?? 'Coach');
      }),
      section('desk', 'travel', () => readTrips(ctx, info.today)),
    ]);
    // P-5 4.11.5: the desk's tournament menu (cancel, restore, stop tracking) needs the version, whether it is cancelled,
    // official or scored. The cancel state is the rounds' calendar entries'.
    const raw = read.raws.find((r) => r.t.id === event.id);
    const track = await section('desk', 'track', async (): Promise<ChTourTrack | null> => {
      if (!raw) return null;
      const ids = event.rounds.map((r) => r.roundEventId);
      const rows = ids.length
        ? await allIn<{ id: string; status: string | null }>('roundStatus', ids, (chunk, from, to) => ctx.supabase.from('golf_events').select('id, status').in('id', chunk).order('id').range(from, to))
        : [];
      const scored = event.playerRounds.filter((p) => p.total != null).map((p) => p.roundNumber).sort((a, b) => a - b)[0] ?? null;
      const started = raw.rounds.filter((r) => r.status !== 'upcoming').map((r) => r.round_number).sort((a, b) => a - b)[0] ?? null;
      return { version: raw.t.version, cancelled: rows.length > 0 && rows.every((r) => r.status === 'cancelled'), official: raw.t.official_at != null, scoredRound: scored, startedRound: started, entries: event.rounds.length };
    });
    const links = await section('desk', 'links', () => linkTeaser(ctx, [event]));
    const previous = await section('desk', 'previous', () => readPrevious(ctx, event, info.today));
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        timezone: info.team.timezone,
        teamName: info.team.name,
        event,
        players,
        courses: read.courses,
        holes: holes.ok ? holes.value : null,
        // "Where the event turned" and the six-hole story are the findings engine's (not built in this pass): none
        // rather than invented ones.
        findings: [],
        story: null,
        review: review.ok ? review.value : null,
        travel: trips.ok ? tripFor(trips.value, event.rounds.map((r) => r.roundEventId)) : null,
        adviceGivers: givers.ok ? givers.value : [],
        previous: previous.ok ? previous.value : null,
        errors: { ...(holes.ok ? {} : { holes: true as const }), ...(review.ok ? {} : { review: true as const }), ...(trips.ok ? {} : { travel: true as const }) },
        track: track.ok ? track.value : null,
        // A coach's "Link rounds (n)" for this event; a player has no inbox.
        ...(ctx.role === 'coach' ? { links: links.ok && links.value ? links.value.matched : null } : {}),
      },
    };
  });
}

// ── History ─────────────────────────────────────────────────────────────────────────────────────────────────────

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10 + 0);

/** The event's round a player's row is for. */
const roundOf = (e: ChTourEvent, p: { roundEventId: string }) => e.rounds.find((r) => r.roundEventId === p.roundEventId);

/** Lineup players who played an event both this season and last (returning players, the matched sample). */
function matchedPlayersOf(events: readonly ChTourEvent[], season: string): string[] {
  const prev = `${Number(season.slice(0, 4)) - 1}-${season.slice(2, 4)}`;
  const inSeason = (id: string) => new Set(events.filter((e) => e.seasonId === id).flatMap((e) => e.playerRounds.filter((p) => p.role === 'lineup' && scoreCounts(p, roundOf(e, p))).map((p) => p.playerId)));
  const a = inSeason(season);
  const b = inSeason(prev);
  return [...a].filter((x) => b.has(x)).sort();
}

export function historyTrend(events: readonly ChTourEvent[], matched: readonly string[]): ChTourHistoryPoint[] {
  return events
    .filter((e) => e.status === 'complete')
    .map((e) => {
      // A withdrawn or disqualified card, or a cancelled round's, is not a played score (Compare leaves it out too).
      const team = e.playerRounds.filter((p) => p.role !== 'individual' && scoreCounts(p, roundOf(e, p)));
      // Against the rating of the tee the round was set up with. A round with no rated tee has no figure: par, or another
      // tee's rating, would be off by several shots.
      const vs = (ps: typeof team) =>
        ps.flatMap((p) => {
          const rated = roundOf(e, p)?.rating;
          return rated == null ? [] : [p.total! - ratingFor(rated, e.format.holes)];
        });
      const m = team.filter((p) => matched.includes(p.playerId));
      // The rounds those averages rest on: a round with no rated tee is in neither.
      const rated = team.filter((p) => roundOf(e, p)?.rating != null);
      const ratedM = rated.filter((p) => matched.includes(p.playerId));
      const playersOf = (ps: typeof team) => new Set(ps.map((p) => p.playerId)).size;
      const others = e.field?.teams.filter((t) => !t.us && t.total != null) ?? [];
      // A cancelled round is in nobody's total, so it is not a round to share the total over.
      const counted = e.rounds.filter((r) => !r.cancelled).length;
      const perFieldRound = others.length ? mean(others.map((t) => t.total! / (counted * e.format.counting))) : null;
      const ours = e.team.result?.total != null ? e.team.result.total / (counted * e.format.counting) : null;
      return {
        eventId: e.id,
        actual: round1(mean(vs(team))),
        matched: round1(mean(vs(m))),
        vsField: perFieldRound != null && ours != null ? round1(ours - perFieldRound) : null,
        rounds: team.length,
        players: playersOf(team),
        rated: { rounds: rated.length, players: playersOf(rated) },
        ratedMatched: { rounds: ratedM.length, players: playersOf(ratedM) },
        scorecardsOnly: e.coverage.withShots === 0,
      };
    });
}

export function headToHeadOf(events: readonly ChTourEvent[], season: string): ChTourHeadToHead[] {
  const out = new Map<string, ChTourHeadToHead>();
  for (const e of events.filter((x) => x.status === 'complete' && x.seasonId === season)) {
    const us = e.field?.teams.find((t) => t.us);
    if (us?.total == null) continue;
    for (const o of e.field?.teams ?? []) {
      // As the record does: another division, or a B team, ours or theirs, is not one of the teams we meet.
      if (o.us || o.total == null || !o.sameDivision || o.squad === 'B') continue;
      const cur = out.get(o.name) ?? { team: o.name, record: { w: 0, l: 0, t: 0 }, strokeDiff: 0, events: [] };
      if (o.total > us.total) cur.record.w += 1;
      else if (o.total < us.total) cur.record.l += 1;
      else cur.record.t += 1;
      cur.strokeDiff = (cur.strokeDiff ?? 0) + (us.total - o.total);
      cur.events.push({ eventId: e.id, us: us.total, them: o.total });
      out.set(o.name, cur);
    }
  }
  return [...out.values()].sort((a, b) => b.events.length - a.events.length || a.team.localeCompare(b.team));
}

export async function loadTournamentHistory(ctx: TourCtx): Promise<TourLoad<ChTourHistoryData>> {
  return guard<ChTourHistoryData>('history', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    // The events are the page; the roster, the season profiles and the trend are its sections (GAP-S-08). A failure in one
    // flags that section and the events still show, instead of the whole page failing.
    const [read, roster, seasonRows] = await Promise.all([
      readEvents(ctx, info.team.timezone),
      section('history', 'players', () => readPlayers(ctx, seasonEnd)),
      section('history', 'season_profiles', () => readSeasonProfiles(ctx)),
    ]);
    const players = roster.ok ? roster.value : [];
    const profiles = seasonRows.ok ? seasonRows.value : [];
    const season = seasonIdOf(info.today);
    const complete = read.events.filter((e) => e.status === 'complete');
    const figures = await section('history', 'trend', async () => {
      const matched = matchedPlayersOf(read.events, season);
      const trend = historyTrend(complete, matched);
      const vals = trend.filter((t) => complete.find((e) => e.id === t.eventId)?.seasonId === season && t.actual != null).map((t) => t.actual!).sort((a, b) => a - b);
      const q = (p: number) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(p * (vals.length - 1))))]!;
      // The middle half of this season's results; under four events there is no band to draw.
      return { matched, trend, band: vals.length >= 4 ? { lo: q(0.25), hi: q(0.75) } : null };
    });
    const { matched, trend, band } = figures.ok ? figures.value : { matched: [], trend: [], band: null };
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        teamName: info.team.name,
        seasons: seasonsFor(read.events.map((e) => e.startDate), info.today, info.gender, profiles),
        players,
        courses: read.courses,
        events: complete,
        trend,
        band,
        matchedPlayers: matched,
        headToHead: headToHeadOf(read.events, season),
        // Splits by day, kind and start need the standard errors of the metrics engine's pool: not built in this pass.
        splits: [],
        errors: { ...(roster.ok && seasonRows.ok ? {} : { profiles: true as const }), ...(figures.ok ? {} : { trend: true as const }) },
      },
    };
  });
}

// ── Comparison ──────────────────────────────────────────────────────────────────────────────────────────────────

interface PoolRound {
  id: string;
  player_id: string;
  round_date: string;
  round_type: string | null;
  course_id: string | null;
  tee_id: string | null;
  course_rating: number | null;
  total_score: number | null;
  holes_played: number | null;
  front_nine: number | null;
  back_nine: number | null;
  score_to_par: number | null;
  total_putts: number | null;
  total_penalties: number | null;
  strokes_gained_tee: number | null;
  strokes_gained_approach: number | null;
  strokes_gained_around_green: number | null;
  strokes_gained_putting: number | null;
}

interface PoolHole {
  round_id: string;
  par: number;
  score: number | null;
  putts: number | null;
  gir: boolean | null;
  fairway_hit: boolean | null;
  penalty_strokes: number | null;
  /** golf_holes.sand_save: null = no greenside-bunker visit. Optional for older callers. */
  sand_save?: boolean | null;
}

export function holeStats(holes: readonly PoolHole[], round: Pick<PoolRound, 'total_putts' | 'total_penalties'>): ChTourCompareRound['stats'] {
  const played = holes.filter((h) => h.score != null);
  // Scrambling on the stats cache's rule (holeScramble): a missed green or a
  // greenside-bunker visit is a chance; par or better after the miss, or a
  // sand save, is made.
  const scrambles = played.map((h) => holeScramble({ missedGreen: h.gir === false, score: h.score, par: h.par, sandSave: h.sand_save ?? null }));
  // A hole with no GIR mark is not a miss, and a hole with no putt count is not zero putts: GIR counts only marked
  // holes, and the putt total stands only when every scored hole has one (else the round's own total, else none).
  const puttsKnown = played.length > 0 && played.every((h) => h.putts != null);
  return {
    gir: played.filter((h) => h.gir === true).length,
    girOf: played.filter((h) => h.gir != null).length,
    fw: played.filter((h) => h.par > 3 && h.fairway_hit === true).length,
    fwOf: played.filter((h) => h.par > 3 && h.fairway_hit != null).length,
    putts: puttsKnown ? played.reduce((a, h) => a + (h.putts as number), 0) : played.length ? null : (round.total_putts ?? null),
    threePutts: played.filter((h) => (h.putts ?? 0) >= 3).length,
    scrMade: scrambles.filter((x) => x.made).length,
    scrOf: scrambles.filter((x) => x.attempt).length,
    birdiesPlus: played.filter((h) => h.score! <= h.par - 1).length,
    doublesPlus: played.filter((h) => h.score! >= h.par + 2).length,
    penalties: played.length ? played.reduce((a, h) => a + (h.penalty_strokes ?? 0), 0) : (round.total_penalties ?? 0),
    proximityFt: null,
  };
}

/**
 * Whether a GolfHelm round enters the comparison pool (launch readiness 2026-11-15, DF-P-07): a round that counts in a score, by the
 * rule every Stats figure uses (`isScoreCountable`: 9 or 18 holes all scored, or an 18-hole total), never a 14-hole card read as 18
 * holes (its 58 read −14 to par). A linked event round marked WD or DQ stays whatever its length, so its evidence can say why; every
 * figure leaves it out (10.3).
 */
export function poolRoundCounts(r: Pick<PoolRound, 'total_score' | 'holes_played' | 'front_nine' | 'back_nine' | 'total_putts'>, own: readonly Pick<PoolHole, 'score'>[], linkedStatus: ChTourEvent['playerRounds'][number]['status'] | null): boolean {
  if (r.total_score == null) return false;
  if (linkedStatus === 'wd' || linkedStatus === 'dq' || linkedStatus === 'dq_pending') return true;
  return isScoreCountable({ ...r, recorded_holes: own.filter((h) => h.score != null).length });
}

/** A WD or DQ event round stays in the pool so its evidence can say why, but every figure leaves it out (10.3). */
const outStatus = (status: ChTourEvent['playerRounds'][number]['status']): Pick<ChTourCompareRound, 'status'> =>
  status === 'wd' ? { status: 'wd' } : status === 'dq' || status === 'dq_pending' ? { status: 'dq' } : {};

/** The best score a round's team left out, what every counting score beat ("Gap to the drop"); null when none was left out. */
export function bestLeftOut(rows: readonly Pick<ChTourEvent['playerRounds'][number], 'roundNumber' | 'playerId' | 'status' | 'total'>[], roundNumber: number, dropped: readonly string[]): number | null {
  const left = rows.flatMap((x) => (x.roundNumber === roundNumber && x.status === 'ok' && x.total != null && dropped.includes(x.playerId) ? [x.total] : []));
  return left.length ? Math.min(...left) : null;
}

/**
 * A pool round's par. The holes' own pars are exact, also for a nine whose halves differ (a 35/37 layout); without a full
 * card, half the course par for a nine, then the par the round saved, then a standard 36 or 72.
 */
export function poolRoundPar(own: readonly Pick<PoolHole, 'par'>[], holesPlayed: 9 | 18, coursePar: number | null, savedPar: number | null): number {
  if (own.length === holesPlayed) return own.reduce((s, h) => s + h.par, 0);
  if (coursePar != null) return holesPlayed === 9 ? Math.round(coursePar / 2) : coursePar;
  return savedPar ?? (holesPlayed === 9 ? 36 : 72);
}

/** Compare reads this season's rounds and last season's. */
const poolStart = (today: string) => `${Number(seasonIdOf(today).slice(0, 4)) - 1}-08-01`;

/** Every round a comparison can draw on: the team's completed GolfHelm rounds this season and last, and entered tournament scores. */
async function readPool(ctx: TourCtx, read: EventsRead, playerIds: readonly string[], today: string): Promise<ChTourCompareRound[]> {
  const since = poolStart(today);
  const rounds = await allIn<PoolRound>('poolRounds', playerIds, (chunk, from, to) =>
    ctx.supabase
      .from('golf_rounds')
      .select('id, player_id, round_date, round_type, course_id, tee_id, course_rating, total_score, holes_played, front_nine, back_nine, score_to_par, total_putts, total_penalties, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting')
      .in('player_id', chunk)
      .eq('status', 'completed')
      .eq('is_test', false)
      .gte('round_date', since)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const holes = await allIn<PoolHole>('poolHoles', rounds.map((r) => r.id), (chunk, from, to) =>
    ctx.supabase.from('golf_holes').select('round_id, par, score, putts, gir, fairway_hit, penalty_strokes, sand_save').in('round_id', chunk).order('id', { ascending: true }).range(from, to),
  );
  const byRound = new Map<string, PoolHole[]>();
  for (const h of holes) byRound.set(h.round_id, [...(byRound.get(h.round_id) ?? []), h]);
  const extraCourses = rounds.map((r) => r.course_id).filter((c): c is string => !!c && !read.courses[c]);
  // A round reads against the tee it was played from: the rating saved with it, else its tee's.
  const { courses: moreCourses, tees } = await readCourses(ctx, [...new Set(extraCourses)], [...new Set(rounds.map((r) => (r.course_rating == null ? r.tee_id : null)).filter((x): x is string => !!x))]);
  for (const id of extraCourses) if (moreCourses[id]) read.courses[id] = moreCourses[id];

  const linkedTo = new Map<string, { e: ChTourEvent; pr: ChTourEvent['playerRounds'][number] }>();
  for (const e of read.events) for (const pr of e.playerRounds) if (pr.roundId) linkedTo.set(pr.roundId, { e, pr });

  const fieldPerRound = (e: ChTourEvent, n: number) => {
    const others = e.field?.teams.filter((t) => !t.us && t.rounds[n - 1] != null) ?? [];
    return others.length ? mean(others.map((t) => t.rounds[n - 1]! / e.format.counting)) : null;
  };
  const counting = (e: ChTourEvent, pr: ChTourEvent['playerRounds'][number]): ChTourCompareRound['counting'] => {
    if (pr.role !== 'lineup') return null;
    const tr = e.team.rounds.find((r) => r.roundNumber === pr.roundNumber);
    if (!tr || tr.kind !== 'complete') return null;
    return { counted: pr.count === 'counted', tie: pr.count === 'tie', drop: bestLeftOut(e.playerRounds, pr.roundNumber, tr.dropped), lineupSize: tr.counting.length + tr.dropped.length };
  };
  const out: ChTourCompareRound[] = [];
  for (const r of rounds) {
    const own = byRound.get(r.id) ?? [];
    const link = linkedTo.get(r.id);
    if (r.total_score == null || !poolRoundCounts(r, own, link?.pr.status ?? null)) continue;
    const holesPlayed: 9 | 18 = (r.holes_played ?? 18) <= 9 ? 9 : 18;
    const course = r.course_id ? read.courses[r.course_id] : undefined;
    const par = poolRoundPar(own, holesPlayed, course?.par ?? null, r.score_to_par != null ? r.total_score - r.score_to_par : null);
    const eventRound = link ? roundOf(link.e, link.pr) : undefined;
    const rating = r.course_rating ?? (r.tee_id ? tees.get(r.tee_id)?.rating : null) ?? eventRound?.rating;
    const sg = r.strokes_gained_tee != null && r.strokes_gained_approach != null && r.strokes_gained_around_green != null && r.strokes_gained_putting != null ? { ott: r.strokes_gained_tee, app: r.strokes_gained_approach, arg: r.strokes_gained_around_green, putt: r.strokes_gained_putting } : null;
    const fpr = link ? fieldPerRound(link.e, link.pr.roundNumber) : null;
    out.push({
      id: r.id,
      playerId: r.player_id,
      date: r.round_date,
      context: link ? 'event' : r.round_type === 'qualifier' ? 'qualifier' : 'practice',
      eventId: link?.e.id ?? null,
      roundEventId: link?.pr.roundEventId ?? null,
      roundNumber: link?.pr.roundNumber ?? null,
      courseId: r.course_id ?? '',
      holes: holesPlayed,
      totalOnly: own.length === 0,
      score: r.total_score,
      par,
      toPar: r.total_score - par,
      vsRating: vsRatingOf(r.total_score, rating, holesPlayed),
      vsField: fpr != null ? Math.round((r.total_score - fpr) * 10) / 10 : null,
      counting: link ? counting(link.e, link.pr) : null,
      individual: link?.pr.role === 'individual',
      sg,
      stats: holeStats(own, r),
      trust: link ? link.pr.trust : 'practice',
      ...(link ? outStatus(link.pr.status) : {}),
    });
  }
  // A linked card the player never submitted (the coach's hole-by-hole entry, an import): once its round is final it is the
  // event's result, so it reaches Compare with its holes (audit 2026-12-01 bug 5). Stats still wait for the player's submit.
  const pooled = new Set(out.map((o) => o.id));
  const finished = (e: ChTourEvent, pr: ChTourEvent['playerRounds'][number]) => {
    const round = e.rounds.find((x) => x.roundEventId === pr.roundEventId);
    return !!round && !round.cancelled && (pr.trust === 'final' || pr.trust === 'official');
  };
  const openCards = read.events.flatMap((e) => e.playerRounds.filter((pr) => pr.roundId && !pooled.has(pr.roundId) && pr.total != null && finished(e, pr)).map((pr) => ({ e, pr })));
  const cardHoles = openCards.length
    ? await allIn<PoolHole>('poolHoles', openCards.map((c) => c.pr.roundId!), (chunk, from, to) =>
        ctx.supabase.from('golf_holes').select('round_id, par, score, putts, gir, fairway_hit, penalty_strokes, sand_save').in('round_id', chunk).order('id', { ascending: true }).range(from, to),
      )
    : [];
  for (const { e, pr } of openCards) {
    const round = e.rounds.find((x) => x.roundEventId === pr.roundEventId)!;
    if (round.date < since) continue;
    const own = cardHoles.filter((h) => h.round_id === pr.roundId);
    const par = own.length === e.format.holes ? own.reduce((sum, h) => sum + h.par, 0) : round.par;
    const fpr = fieldPerRound(e, pr.roundNumber);
    out.push({
      id: pr.roundId!,
      playerId: pr.playerId,
      date: round.date,
      context: 'event',
      eventId: e.id,
      roundEventId: pr.roundEventId,
      roundNumber: pr.roundNumber,
      courseId: round.courseId,
      holes: e.format.holes,
      totalOnly: own.length === 0,
      score: pr.total!,
      par,
      toPar: pr.total! - par,
      vsRating: vsRatingOf(pr.total!, round.rating, e.format.holes),
      vsField: fpr != null ? Math.round((pr.total! - fpr) * 10) / 10 : null,
      counting: counting(e, pr),
      individual: pr.role === 'individual',
      sg: null,
      stats: holeStats(own, { total_putts: null, total_penalties: null }),
      trust: pr.trust,
      ...outStatus(pr.status),
    });
  }
  // Entered tournament scores (no GolfHelm round): event rounds with totals only.
  for (const e of read.events) {
    for (const pr of e.playerRounds) {
      if (pr.roundId || pr.total == null || pr.source !== 'coach') continue;
      const round = e.rounds.find((x) => x.roundEventId === pr.roundEventId)!;
      if (round.cancelled === 'washed_out') continue;
      const fpr = fieldPerRound(e, pr.roundNumber);
      out.push({
        id: `entered:${pr.roundEventId}:${pr.playerId}`,
        playerId: pr.playerId,
        date: round.date,
        context: 'event',
        eventId: e.id,
        roundEventId: pr.roundEventId,
        roundNumber: pr.roundNumber,
        courseId: round.courseId,
        holes: e.format.holes,
        totalOnly: true,
        score: pr.total,
        par: round.par,
        toPar: pr.total - round.par,
        vsRating: vsRatingOf(pr.total, round.rating, e.format.holes),
        vsField: fpr != null ? Math.round((pr.total - fpr) * 10) / 10 : null,
        counting: counting(e, pr),
        individual: pr.role === 'individual',
        sg: null,
        stats: holeStats([], { total_putts: null, total_penalties: null }),
        trust: pr.trust,
        ...outStatus(pr.status),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export async function loadTournamentCompare(ctx: TourCtx, eventId: string | null): Promise<TourLoad<ChTourCompareData>> {
  return guard<ChTourCompareData>('compare', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [read, players, profiles] = await Promise.all([readEvents(ctx, info.team.timezone), readPlayers(ctx, seasonEnd), readSeasonProfiles(ctx)]);
    const pool = await section('compare', 'pool', () => readPool(ctx, read, players.map((p) => p.id), info.today));
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        team: info.team,
        seasons: seasonsFor(read.events.map((e) => e.startDate), info.today, info.gender, profiles),
        players,
        courses: read.courses,
        events: read.events,
        rounds: pool.ok ? pool.value : [],
        matchedPlayers: matchedPlayersOf(read.events, seasonIdOf(info.today)),
        eventId: eventId && read.events.some((e) => e.id === eventId) ? eventId : null,
        errors: pool.ok ? {} : { rounds: true },
      },
    };
  });
}

// ── Link inbox ──────────────────────────────────────────────────────────────────────────────────────────────────

export async function loadTournamentLinks(ctx: TourCtx): Promise<TourLoad<ChTourLinksData>> {
  return guard<ChTourLinksData>('links', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [read, players] = await Promise.all([readEvents(ctx, info.team.timezone), readPlayers(ctx, seasonEnd)]);
    const cands = await section('links', 'candidates', async () => {
      const { data, error } = await ctx.supabase.rpc('golf_tournament_link_candidates' as never, { p_team_id: ctx.teamId } as never);
      if (error) throw isTourSchemaMissing(error) ? new NotSetUp('linkCandidates') : new ReadFailed('linkCandidates', error);
      return (data ?? []) as TourLinkCandidateRow[];
    });
    const dismissed = await all<TourLinkDismissalRow>('dismissals', (from, to) =>
      tourTable(ctx.supabase, 'golf_tournament_link_dismissals').select(TOUR_COLUMNS.golf_tournament_link_dismissals).eq('team_id', ctx.teamId).order('round_id').range(from, to),
    );
    const rows = cands.ok ? cands.value : [];
    const taken = read.events.flatMap((e) => e.playerRounds.filter((p) => p.total != null || p.roundId).map((p) => ({ playerId: p.playerId, roundEventId: p.roundEventId })));
    // When each round was started, to put the two rounds of a 36-hole day in order. A round typed in on a later day has no
    // start of its own, so it has none here, and the coach is asked for the order.
    const starts = await section('links', 'starts', () =>
      allIn<{ id: string; created_at: string | null }>('linkStarts', rows.map((r) => r.round_id), (chunk, from, to) => ctx.supabase.from('golf_rounds').select('id, created_at').in('id', chunk).order('id').range(from, to)),
    );
    const order = [...dismissed].sort((a, b) => b.dismissed_at.localeCompare(a.dismissed_at)).map((d) => d.round_id);
    const aside = await section('links', 'aside', () =>
      allIn<{ id: string; player_id: string; round_date: string; course_name: string | null; total_score: number | null; score_to_par: number | null }>('linkAside', order, (chunk, from, to) =>
        ctx.supabase.from('golf_rounds').select('id, player_id, round_date, course_name, total_score, score_to_par').in('id', chunk).order('id').range(from, to),
      ),
    );
    const asideRow = new Map((aside.ok ? aside.value : []).map((r) => [r.id, r]));
    const startOf = new Map((starts.ok ? starts.value : []).map((r) => [r.id, r.created_at]));
    const startedAt = (r: TourLinkCandidateRow) => {
      const at = startOf.get(r.round_id);
      return at && isoDay(at, info.team.timezone) === r.round_date ? at : null;
    };
    const suggestions = suggestLinks(rows.map((r) => candidateOf(r, startedAt(r))), eventRoundsOf(read.events), { taken, plays: playsIn(read.events) });
    const eventOf = new Map(read.events.flatMap((e) => e.rounds.map((r) => [r.roundEventId, e.id] as const)));
    const courseName = (id: string) => read.courses[id]?.name ?? '';
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        players,
        candidates: suggestions.map((s) => {
          const row = rows.find((r) => r.round_id === s.round.id)!;
          return {
            roundId: row.round_id,
            playerId: row.player_id,
            date: row.round_date,
            courseName: row.course_name,
            score: row.total_score ?? 0,
            toPar: row.score_to_par,
            ...(row.holes_played != null && row.holes_played !== 18 ? { holes: row.holes_played } : {}),
            suggestion: s.match ? { eventId: eventOf.get(s.match.eventRound.roundEventId) ?? s.match.eventRound.tournamentId, roundEventId: s.match.eventRound.roundEventId, roundNumber: s.match.eventRound.roundNumber, confidence: s.match.confidence, ...(s.ambiguous ? { ambiguous: true } : {}) } : null,
          };
        }),
        events: read.events.map((e) => ({ id: e.id, name: e.name, rounds: e.rounds.map((r) => ({ number: r.number, roundEventId: r.roundEventId, date: r.date, courseName: courseName(r.courseId) })) })),
        // Lineup players with no score in a round that has started.
        missing: read.events.flatMap((e) =>
          e.rounds
            .filter((r) => r.status !== 'upcoming')
            .flatMap((r) =>
              e.playerRounds
                .filter((p) => p.roundNumber === r.number && p.role === 'lineup' && p.total == null && !p.roundId)
                .map((p) => ({ eventId: e.id, roundNumber: r.number, playerId: p.playerId })),
            ),
        ),
        dismissed: dismissed.length,
        aside: order.flatMap((id) => {
          const r = asideRow.get(id);
          return r ? [{ roundId: r.id, playerId: r.player_id, date: r.round_date, courseName: r.course_name, score: r.total_score ?? 0, toPar: r.score_to_par }] : [];
        }),
        errors: { ...(cands.ok ? {} : { candidates: true as const }), ...(aside.ok ? {} : { aside: true as const }) },
      },
    };
  });
}

// ── Event form, lineup, live (the placeholder views keep their final props) ─────────────────────────────────────

function draftOf(e: ChTourEvent | null, t: TourRow | null, givers: string[], saved: ReadonlyMap<string, { id: string | null; name: string | null; allDay: boolean }> = new Map()): ChTourEventDraft {
  return {
    name: e?.name ?? '',
    host: t?.host ?? '',
    startDate: e?.startDate ?? '',
    endDate: e?.endDate ?? '',
    resultsUrl: e?.resultsUrl ?? '',
    notes: '',
    format: e?.format ?? { kind: '5c4', players: 5, counting: 4, holes: 18 },
    kind: e?.kind ?? 'regular',
    tiebreak: e?.tiebreak ?? 'ties_stand',
    lockMinutes: t?.lock_minutes ?? 10,
    rounds: e ? e.rounds.map((r) => ({ eventId: r.roundEventId, date: r.date, courseId: r.courseId || null, teeId: saved.get(r.roundEventId)?.id ?? null, teeName: saved.get(r.roundEventId)?.name ?? null, allDay: saved.get(r.roundEventId)?.allDay === true, startType: r.startType, firstTee: r.firstTeeAt })) : [{ date: '', courseId: null, startType: 'tee_times', firstTee: null }],
    fieldSize: t?.field_size ?? null,
    fieldTeams: e?.field?.teams.filter((x) => !x.us).map((x) => x.name) ?? [],
    line: t?.line_kind && t.line_value ? { kind: t.line_kind, places: t.line_value } : null,
    adviceGivers: givers,
    qualifierId: null,
    itineraryId: null,
    version: t?.version ?? null,
  };
}

export async function loadTournamentForm(ctx: TourCtx, eventId: string | null, fromEventId: string | null): Promise<TourLoad<ChTourFormData>> {
  return guard<ChTourFormData>('form', async () => {
    const info = await readTeam(ctx);
    const read = await readEvents(ctx, info.team.timezone, eventId ? { ids: [eventId] } : {});
    const idx = eventId ? read.events.findIndex((e) => e.id === eventId) : -1;
    if (eventId && idx < 0) return { kind: 'missing' };
    const givers = eventId
      ? (
          await all<TourAdviceGiverRow>('adviceGivers', (from, to) =>
            tourTable(ctx.supabase, 'golf_tournament_advice_givers').select(TOUR_COLUMNS.golf_tournament_advice_givers).eq('tournament_id', eventId).order('user_id').range(from, to),
          )
        ).map((g) => g.user_id)
      : [];
    const [staff, quals, from, trips] = await Promise.all([
      section('form', 'staff', () => staffNames(ctx)),
      section('form', 'qualifiers', () =>
        all<{ id: string; name: string; status: string | null }>('qualifiers', (f, t) => ctx.supabase.from('golf_qualifiers').select('id, name, status').eq('team_id', ctx.teamId).eq('is_test', false).order('start_date', { ascending: false }).range(f, t)),
      ),
      fromEventId
        ? section('form', 'fromCalendar', async () => {
            const { data, error } = await ctx.supabase.from('golf_events').select('id, title').eq('id', fromEventId).eq('team_id', ctx.teamId).maybeSingle();
            if (error) throw new ReadFailed('fromCalendar', error);
            return data ? { eventId: data.id, title: data.title } : null;
          })
        : Promise.resolve({ ok: true as const, value: null }),
      section('form', 'itineraries', () => readTrips(ctx, info.today)),
    ]);
    const roundIds = idx >= 0 ? read.events[idx]!.rounds.map((r) => r.roundEventId) : [];
    const courses = Object.values(read.courses).map((c) => ({ id: c.id, name: c.name, tees: c.tees ? [c.tees] : [] }));
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        teamId: ctx.teamId,
        timezone: info.team.timezone,
        today: info.today,
        mode: eventId ? 'edit' : 'new',
        eventId,
        initial: { ...draftOf(idx >= 0 ? read.events[idx]! : null, idx >= 0 ? read.raws[idx]!.t : null, givers, new Map(idx >= 0 ? read.raws[idx]!.rounds.map((r) => [r.round_event_id, { id: r.tee_id, name: r.teeName ?? null, allDay: r.allDay === true }]) : [])), itineraryId: trips.ok ? (tripFor(trips.value, roundIds)?.id ?? null) : null },
        courses,
        qualifiers: quals.ok ? quals.value.map((q) => ({ id: q.id, name: q.name, status: q.status === 'completed' || q.status === 'closed' ? ('closed' as const) : ('open' as const) })) : [],
        staff: staff.ok ? staff.value.map((s) => ({ id: s.userId, name: s.name })) : [],
        itineraries: trips.ok ? tripChoices(trips.value, roundIds, idx >= 0 && read.events[idx]!.startDate < info.today ? read.events[idx]!.startDate : info.today) : [],
        fromCalendar: from.ok ? from.value : null,
        errors: { ...(staff.ok ? {} : { staff: true as const }), ...(quals.ok ? {} : { qualifiers: true as const }), ...(trips.ok ? {} : { itineraries: true as const }) },
      },
    };
  });
}

/**
 * F-05: an event's B team, or null when the squad column is not there yet (held migration 20261116091000). A read that
 * fails otherwise fails the whole lineup (ReadFailed, logged by the guard): without it the B players would read as A
 * individuals and a save would drop their squad, so the builder shows its error and Try again instead of a lineup.
 */
async function readBTeam(ctx: TourCtx, eventId: string): Promise<NonNullable<ChTourLineupData['bTeam']> | null> {
  const { data, error } = await tourTable(ctx.supabase, 'golf_tournament_entries')
    .select('player_id, role, slot, squad' as never)
    .eq('tournament_id', eventId)
    .eq('squad' as never, 'B' as never);
  if (error) {
    if (isTourSchemaMissing(error)) return null;
    throw new ReadFailed('bTeam', error);
  }
  const rows = (data ?? []) as unknown as Array<{ player_id: string; role: string; slot: number | null }>;
  return {
    slots: rows
      .filter((r) => r.role === 'individual')
      .sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99))
      .map((r) => ({ playerId: r.player_id, slot: r.slot })),
    alternate: rows.find((r) => r.role === 'alternate')?.player_id ?? null,
  };
}

/**
 * The confirmed qualifier that picks for one of this event's rounds, with its team: the places on score by finish, then the
 * coach's picks. A tournament links its qualifier by round (`target_tournament_id` is a `golf_events` id). One still
 * open, being played, or reopened gives nothing, and neither does a player's own load.
 */
async function readQualifierTeam(ctx: TourCtx, roundEventIds: readonly string[]): Promise<ChTourLineupData['qualifier']> {
  if (ctx.role !== 'coach' || !roundEventIds.length) return null;
  const linked = check(
    'qualifier',
    await ctx.supabase
      .from('golf_qualifiers')
      .select('id, name, selection_state')
      .eq('team_id', ctx.teamId)
      .eq('is_test', false)
      .in('target_tournament_id', [...roundEventIds])
      .order('start_date', { ascending: false }),
  );
  const q = linked.find((x) => parseSelectionState(x.selection_state) === 'selected');
  if (!q) return null;
  const rows = check('qualifierTeam', await ctx.supabase.from('golf_qualifier_selections').select('player_id, selection_type, selected_at').eq('qualifier_id', q.id));
  const onScore = rows.filter((r) => r.selection_type !== 'coach_pick').map((r) => r.player_id);
  const chosen = rows.filter((r) => r.selection_type === 'coach_pick').sort((a, b) => a.selected_at.localeCompare(b.selected_at)).map((r) => r.player_id);
  if (onScore.length > 1) {
    // Confirming stamps every place on score at once, and a place chosen at a tied cut before that, so the order comes from the
    // qualifier's own standings. It decides who takes spot 1 and who is the alternate, so an unread one is an error, not a guess.
    const ws = await loadQualifyingWorkspace(ctx.supabase, q.id);
    if (!ws) throw new Error('Clubhouse: the qualifier’s order didn’t load');
    const place = new Map(ws.candidates.map((c, i) => [c.player_id, i]));
    onScore.sort((a, b) => (place.get(a) ?? Infinity) - (place.get(b) ?? Infinity) || 0);
  }
  const picks = [...onScore, ...chosen];
  return picks.length ? { id: q.id, name: q.name, picks } : null;
}

export async function loadTournamentLineup(ctx: TourCtx, eventId: string): Promise<TourLoad<ChTourLineupData>> {
  return guard<ChTourLineupData>('lineup', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    // Every event of the team: a player's form and how often they counted come from the other events.
    const [read, players, limitRead, bRead] = await Promise.all([
      readEvents(ctx, info.team.timezone),
      readPlayers(ctx, seasonEnd),
      // F-05: the roster limit, counted as the Roster header counts it. Never throws: a missing table is the division default.
      readRosterLimit(ctx.supabase, ctx.teamId, { withExemptions: ctx.role === 'coach' }),
      // F-05: the B team. Its column arrives with held migration 20261116091000; before then the builder offers none.
      readBTeam(ctx, eventId),
    ]);
    const event = read.events.find((e) => e.id === eventId);
    if (!event) return { kind: 'missing' };
    const raw = read.raws.find((r) => r.t.id === eventId);
    const fed = await section('lineup', 'qualifier', () => readQualifierTeam(ctx, event.rounds.map((r) => r.roundEventId)));
    const lineup = event.entries.filter((x) => x.role === 'lineup');
    // The shared event shape reads every entry as the A squad, so a B player shows there as an individual or an
    // alternate: the A side here leaves them out.
    const bIds = new Set(bRead ? [...bRead.slots.map((x) => x.playerId), ...(bRead.alternate ? [bRead.alternate] : [])] : []);
    const rosterCount = countRoster(
      players.filter((p) => !p.alumni).map((p) => p.id),
      limitRead.exemptions,
      limitRead.limit,
    );
    const chip = rosterChip(rosterCount);
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        timezone: info.team.timezone,
        event,
        players,
        // Form, count rate and the count-chance band come from the finished events (D-93: no band under six rounds).
        // The projected range is the projection engine's, which is not built: null, never an invented figure.
        candidates: players.filter((p) => !p.alumni).map((p) => ({ playerId: p.id, availability: p.availability, qualifying: null, ...candidateStats(p.id, read.events, eventId, event.courseIds) })),
        slots: Array.from({ length: event.format.players }, (_, i) => ({ slot: i + 1, playerId: lineup.find((x) => x.slot === i + 1)?.playerId ?? null, reason: null, squad: 'A' as const })),
        alternate: event.entries.find((x) => x.role === 'alternate' && !bIds.has(x.playerId))?.playerId ?? null,
        individuals: event.entries.filter((x) => x.role === 'individual' && !bIds.has(x.playerId)).map((x) => x.playerId),
        ...(bRead ? { bTeam: bRead } : {}),
        projection: null,
        projectionShort: [],
        lineup: event.lineup,
        version: raw?.t.version ?? null,
        qualifier: fed.ok ? fed.value : null,
        errors: fed.ok ? {} : { qualifier: true },
        ...(chip ? { rosterLimit: { chip: rosterCount.over > 0 ? `${chip}, ${rosterCount.over} over` : chip, over: rosterCount.over, text: rosterCount.over > 0 ? rosterOverText(rosterCount) : null } } : {}),
      },
    };
  });
}

/**
 * The live round (a round of the event: the one in play, else the next, else the last, or `?round=`). The hole-by-hole
 * feed, moments and presence are held file 6 (100500, not written), so they stay empty. What is live is real: the entered
 * and linked totals the event already holds, and the holes a linked GolfHelm round has scored so far (`golf_holes`, the
 * rows Fairway's round tracker writes), combined by the scoring engine into the team's live line (`live-model.ts`).
 * Tournament tables are not in the realtime publication, so the screen re-reads this on a timer.
 */
export async function loadTournamentLive(ctx: TourCtx, eventId: string, roundNumber: number | null = null): Promise<TourLoad<ChTourLiveSnapshot>> {
  return guard<ChTourLiveSnapshot>('live', async () => {
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [read, players] = await Promise.all([readEvents(ctx, info.team.timezone, { ids: [eventId] }), readPlayers(ctx, seasonEnd)]);
    const event = read.events[0];
    if (!event) return { kind: 'missing' };
    const round =
      (roundNumber != null ? event.rounds.find((r) => r.number === roundNumber) : undefined) ??
      event.rounds.find((r) => r.status === 'live' || r.status === 'suspended') ??
      event.rounds.find((r) => r.status === 'upcoming') ??
      event.rounds[event.rounds.length - 1];
    if (!round) return { kind: 'missing' };
    const course: ChTourCourse = read.courses[round.courseId] ?? { id: round.courseId, name: '', tees: '', par: round.par, rating: null, holes: [] };
    // The holes of every linked GolfHelm round (golf_holes, the rows Fairway's tracker and the hole sheet write): a round
    // still being played shows its holes so far; a finished card shows all of them.
    const open = event.playerRounds.filter((p) => p.roundNumber === round.number && p.roundId).map((p) => p.roundId!);
    const holes = await section('live', 'holes', () =>
      allIn<TourHoleRow>('liveHoles', open, (chunk, from, to) => ctx.supabase.from('golf_holes').select('round_id, hole_number, par, score').in('round_id', chunk).order('round_id').order('hole_number').range(from, to)),
    );
    const byRound = new Map<string, LiveHoleRow[]>();
    for (const h of holes.ok ? holes.value : []) byRound.set(h.round_id, [...(byRound.get(h.round_id) ?? []), { roundId: h.round_id, hole: h.hole_number, par: h.par, score: h.score }]);
    const built = buildLive(event, round, byRound);
    // What each player's row holds now, so the score sheet opens on all of it and saves only what the coach changes.
    const notes = await section('live', 'notes', () =>
      all<Pick<TourScoreNoteRow, 'player_id' | 'note'>>('scoreNotes', (from, to) =>
        tourTable(ctx.supabase, 'golf_tournament_score_notes').select(TOUR_COLUMNS.golf_tournament_score_notes).eq('round_event_id', round.roundEventId).order('player_id').range(from, to),
      ),
    );
    const noteOf = new Map((notes.ok ? notes.value : []).map((n) => [n.player_id, n.note]));
    const raw = read.raws.find((r) => r.t.id === event.id);
    const scoreSheets: Record<string, ChTourScoreSheet> = {};
    for (const p of raw?.playerRounds ?? []) {
      if (p.round_event_id !== round.roundEventId) continue;
      const card = p.round_id ? raw?.linked[p.round_id] : undefined;
      scoreSheets[p.player_id] = {
        total: p.entered_total ?? (card?.completed ? card.total : null),
        front: p.entered_front,
        back: p.entered_back,
        status: p.status,
        wdAfterHole: p.wd_after_hole,
        note: noteOf.get(p.player_id) ?? null,
        roundId: p.round_id,
      };
    }
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        timezone: info.team.timezone,
        seq: 0,
        event,
        round,
        players,
        course,
        lanes: built.lanes,
        team: built.team,
        field: event.field,
        presence: [],
        appScoring: 'off',
        moments: [],
        projection: null,
        scoreSheets,
        errors: { ...(holes.ok ? {} : { holes: true as const }), ...(notes.ok ? {} : { notes: true as const }) },
      },
    };
  });
}

// ── The player's view ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * A player's Tournaments: the events and their dates, and their own rows only (reveal, results, notes and reflections
 * are held file 4's surfaces: not read here, so a draft lineup or a teammate's score never reaches the player).
 */
export async function loadPlayerTournaments(ctx: TourCtx, eventId: string | null): Promise<TourLoad<ChTourPlayerData>> {
  return guard<ChTourPlayerData>('player', async () => {
    if (!ctx.playerId) return { kind: 'missing' };
    const info = await readTeam(ctx);
    const seasonEnd = Number(seasonIdOf(info.today).slice(0, 4)) + 1;
    const [read, players] = await Promise.all([readEvents(ctx, info.team.timezone, { own: ctx.playerId, ...(eventId ? { ids: [eventId] } : {}) }), readPlayers(ctx, seasonEnd)]);
    const me = players.find((p) => p.id === ctx.playerId);
    if (!me) return { kind: 'missing' };
    const season = seasonIdOf(info.today);
    // The player reads their own rows only (D-85), and who plays is not theirs to read (entries and round lineups are the
    // coach's until held file 4), so the event shape carries no field: their scores come straight from their own rows.
    const ownRounds = (e: ChTourEvent, from: EventsRead = read): ChTourPlayerRound[] => {
      const raw = from.raws.find((r) => r.t.id === e.id);
      if (!raw) return [];
      return raw.playerRounds.flatMap((row): ChTourPlayerRound[] => {
        const r = e.rounds.find((x) => x.roundEventId === row.round_event_id);
        if (!r) return [];
        const linked = row.round_id ? raw.linked[row.round_id] : undefined;
        const total = row.entered_total ?? (linked?.completed ? linked.total : null);
        return [{ eventId: e.id, roundEventId: r.roundEventId, roundNumber: r.number, playerId: ctx.playerId!, role: 'lineup', slot: null, squad: 'A', total, toPar: total != null ? total - r.par : null, status: row.status, source: row.entered_total != null ? 'coach' : 'card', trust: e.trust, roundId: row.round_id, holesKnown: false, shotData: false, count: 'none' }];
      });
    };
    const mineOf = (e: ChTourEvent, from: EventsRead) => {
      const own = ownRounds(e, from);
      const scored = own.filter((p) => scoreCounts(p, roundOf(e, p)));
      if (!scored.length) return null;
      // Round by round for the list's table, from the same rows the total adds up: a round that doesn't count stays null.
      const scores = e.rounds.map((r) => {
        const p = scored.find((x) => x.roundEventId === r.roundEventId);
        return { number: r.number, total: p?.total ?? null, toPar: p?.toPar ?? null };
      });
      return { place: null, total: scored.reduce((s, p) => s + (p.total ?? 0), 0), toPar: scored.reduce((s, p) => s + (p.toPar ?? 0), 0), rounds: scored.length, scores };
    };
    const rowOf = (e: ChTourEvent, from: EventsRead = read) => ({ eventId: e.id, name: e.name, startDate: e.startDate, endDate: e.endDate, courseName: from.courses[e.courseIds[0] ?? '']?.name ?? '', courseId: e.courseIds.length === 1 ? e.courseIds[0]! : null, status: e.status, show: e.show, days: e.rounds.map((r) => ({ number: r.number, date: r.date, startType: r.startType, firstTeeAt: r.firstTeeAt })), mine: mineOf(e, from) });
    // Every season so far: the page shows one at a time under Played. On an event's own page this is that event alone.
    const list = read.events
      .filter((e) => e.seasonId <= season && !e.cancelled)
      .sort((a, b) => (a.status === 'complete') === (b.status === 'complete') ? (a.status === 'complete' ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate)) : a.status === 'complete' ? 1 : -1)
      .map((e) => rowOf(e));
    // The calendar's tournaments their coach has not set up here yet (TRN-C35): on the list only.
    const calendar = eventId ? null : await section('player', 'calendar', () => readUntracked(ctx, info, read.events));
    const open = eventId ? read.events.find((e) => e.id === eventId) : null;
    if (eventId && !open) return { kind: 'missing' };
    // Their reflection and the notes their coach shared with them (the policies return only those).
    const [reflection, notes, trips, past] = open
      ? await Promise.all([
          section('player', 'reflection', async () => {
            const rows = await all<TourReflectionRow>('reflection', (from, to) =>
              tourTable(ctx.supabase, 'golf_tournament_reflections').select(TOUR_COLUMNS.golf_tournament_reflections).eq('tournament_id', open.id).eq('player_id', ctx.playerId!).order('player_id').range(from, to),
            );
            return rows[0] ?? null;
          }),
          section('player', 'notes', () =>
            all<TourPlayerNoteRow>('sharedNotes', (from, to) =>
              tourTable(ctx.supabase, 'golf_tournament_player_notes').select(TOUR_COLUMNS.golf_tournament_player_notes).eq('tournament_id', open.id).eq('player_id', ctx.playerId!).order('player_id').range(from, to),
            ),
          ),
          section('player', 'trip', () => readTrips(ctx, info.today)),
          // Before they go: their own rounds at earlier events on the same course. Once it starts the page is their scores.
          open.show === 'upcoming' && open.startDate >= info.today && !open.cancelled
            ? section('player', 'past', async () => {
                // Only the events played here are read, never the whole calendar (TRN-C62).
                const ids = (await readEarlierHere(ctx, open)).slice(0, PAST_HERE).map((t) => t.id);
                if (!ids.length) return [];
                const here = await readEvents(ctx, info.team.timezone, { own: ctx.playerId!, ids });
                return here.events
                  .filter((e) => !e.cancelled && e.courseIds.length === 1)
                  .map((e) => rowOf(e, here))
                  .filter((x) => x.mine);
              })
            : null,
        ])
      : [null, null, null, null];
    // The reveal: the player's own role and spot once the coach has published (held migration 20261024100300). Without it
    // (not published, or the function not applied yet) there is none, which is the same "not shown" answer.
    const myLineup = open
      ? await section('player', 'reveal', async () => {
          const { data, error } = await ctx.supabase.rpc('golf_tournament_my_lineup' as never, { p_tournament_id: open.id } as never);
          if (error) {
            if (isTourSchemaMissing(error)) return null;
            throw new ReadFailed('myLineup', error);
          }
          return (data ?? null) as MyLineupRow | null;
        })
      : null;
    // Whether a score counted needs the round's lineup scores, which a teammate may read once the round is final (D-85).
    const scoresByRound = new Map<string, Map<string, FinalScore>>();
    let scoresUnread = false;
    // Judged on the per-round role (a substitution makes the published role stale), never the tournament-level one.
    if (open && myLineup?.ok && myLineup.value?.rounds.some((x) => x.my_role === 'lineup')) {
      const finalIds = open.rounds.filter((r) => r.status === 'final' || r.status === 'official').map((r) => r.roundEventId);
      const scored = await section('player', 'finalScores', async () => {
        const rows = await allIn<TourPlayerRoundRow>('finalScores', finalIds, (chunk, from, to) =>
          tourTable(ctx.supabase, 'golf_tournament_player_rounds').select(TOUR_COLUMNS.golf_tournament_player_rounds).in('round_event_id', chunk).order('player_id').range(from, to),
        );
        const linkedIds = rows.map((r) => r.round_id).filter((x): x is string => !!x);
        // Teammates' rounds: their total and status only, through golf_teammate_round_totals (owner decision Q6, held
        // 20261202140000); a player's session no longer reads a teammate's golf_rounds row.
        const linked: Array<{ id: string; status: string | null; total_score: number | null }> = [];
        for (const chunk of chunkIds([...new Set(linkedIds)])) {
          const res = await readTeammateRoundTotals(ctx.supabase, chunk);
          if (res.error) throw new ReadFailed('finalLinked', res.error);
          linked.push(...res.data);
        }
        return { rows, linked };
      });
      scoresUnread = !scored.ok;
      if (scored.ok) {
        for (const r of scored.value.rows) {
          const l = scored.value.linked.find((x) => x.id === r.round_id);
          // Their own total as the page shows it (a card scored hole by hole included); a teammate's is the submitted total only.
          const mine = r.player_id === ctx.playerId ? ownRounds(open).find((p) => p.roundEventId === r.round_event_id) : undefined;
          const total = mine ? mine.total : (r.entered_total ?? (l?.status === 'completed' ? l.total_score : null));
          const unread = !mine && total == null && r.round_id != null && r.status === 'ok';
          const byPlayer = scoresByRound.get(r.round_event_id) ?? new Map<string, FinalScore>();
          byPlayer.set(r.player_id, { total, status: r.status, ...(unread ? { unread: true as const } : {}) });
          scoresByRound.set(r.round_event_id, byPlayer);
        }
      }
    }
    const reveal = open && myLineup?.ok ? revealOf(myLineup.value, { playerId: ctx.playerId!, format: open.format, rounds: open.rounds, players, scoresByRound, scoresUnread }) : null;
    // Their own card for the round in play (hole-by-hole scoring): the course's holes and what their linked round has.
    let card: ChTourPlayerEvent['card'] = null;
    let cardUnread = false;
    const playing = open?.rounds.find((r) => r.status === 'live');
    if (open && playing && myLineup?.ok) {
      const ownRow = read.raws.find((r) => r.t.id === open.id)?.playerRounds.find((p) => p.round_event_id === playing.roundEventId);
      const strokes = new Map<number, number | null>();
      if (ownRow?.round_id) {
        const holes = await section('player', 'cardHoles', () =>
          all<{ hole_number: number; score: number | null }>('cardHoles', (from, to) => ctx.supabase.from('golf_holes').select('hole_number, score').eq('round_id', ownRow.round_id!).order('hole_number').range(from, to)),
        );
        if (holes.ok) for (const h of holes.value) strokes.set(h.hole_number, h.score);
        else cardUnread = true;
      }
      card = cardOf(playing, myLineup.value?.rounds.find((x) => x.round_event_id === playing.roundEventId), read.courses[playing.courseId]?.holes ?? [], open.format.holes, strokes, ownRow?.entered_total != null);
      // Holes that can't be read are not an empty card: scoring over it would start at the first hole again.
      cardUnread &&= card != null;
      if (cardUnread) card = null;
    }
    const shared = notes?.ok
      ? notes.value.flatMap((n) =>
          ([['Shot of the day', n.shot_of_day], ['A decision to think about', n.decision], ['Next focus', n.next_focus]] as const)
            .filter(([, text]) => !!text?.trim())
            .map(([label, text]) => ({ label, text: text!.trim(), author: 'Your coach', updatedAt: n.updated_at })),
        )
      : [];
    return {
      kind: 'ready',
      data: {
        now: ctx.now,
        me,
        team: info.team,
        list,
        calendar: calendar?.ok ? calendar.value : [],
        event: open
          ? {
              // The player's copy of the event carries no lineup, no receipt and no teammates' scores (D-85).
              event: { ...open, entries: [], playerRounds: ownRounds(open), team: { rounds: [], result: null }, field: null, lineup: { ...open.lineup, seen: null } },
              courseNames: open.courseIds.flatMap((id) => read.courses[id]?.name ?? []),
              courses: open.courseIds.flatMap((id) => read.courses[id] ?? []),
              past: past?.ok ? past.value : [],
              // Whether this player is in the lineup is the reveal (golf_tournament_my_lineup, held 20261024100300).
              reveal,
              trip: trips?.ok ? tripFor(trips.value, open.rounds.map((r) => r.roundEventId)) : null,
              // No team result: it needs the round lineups and the field's scores, which RLS keeps the coach's (20261024100100;
              // held file 4 would widen them), so the page draws only the player's own line and names no team section.
              sharedNotes: shared,
              card,
              reflection: reflection?.ok ? { state: reflection.value ? 'saved' : 'unwritten', body: reflection.value?.body ?? '', updatedAt: reflection.value?.updated_at ?? null } : null,
              moments: [],
              following: false,
            }
          : null,
        window: { in: false, until: null, day: null },
        // The player's season line (counted, per 18) is held file 4's: zeros here are never drawn.
        season: { counted: 0, of: 0, rounds: 0, roundsTarget: null, perEighteen: { event: null, qualifier: null, practice: null }, n: { event: 0, qualifier: 0, practice: 0 }, early: true },
        errors: { ...(calendar && !calendar.ok ? { calendar: true as const } : {}), ...(open && reflection && !reflection.ok ? { reflection: true as const } : {}), ...(open && notes && !notes.ok ? { notes: true as const } : {}), ...(open && myLineup && !myLineup.ok ? { reveal: true as const } : {}), ...(scoresUnread ? { finals: true as const } : {}), ...(trips && !trips.ok ? { trip: true as const } : {}), ...(past && !past.ok ? { past: true as const } : {}), ...(cardUnread ? { card: true as const } : {}) },
      },
    };
  });
}
