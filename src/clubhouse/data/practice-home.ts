import { planWindow, readPlanWindows, type PlanWindows } from '@/lib/golf/practice-plan-time';
import { formatFixed } from '../lib/format';
import 'server-only';
import { TERMS } from '../lib/glossary';
import { createClient } from '@/lib/supabase/server';
import { resolveCoachChatContext } from '@/lib/coachhelm/v3/chat/context';
import { getTeamStrokesGained } from '@/lib/coachhelm/v3/chat/practice-reads';
import { loadTeamStrokesGained } from './team-sg';
import { activeBody, keepActivePlayers, liftHelperNotes, parsePlanBody, parseVersionBody, validatePlan, type PlanBodyV2, type PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import { activeMemberIds } from '@/lib/golf/practice-roster';
import { versionDrills } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { practiceTables, type PracticePlanRow, type PracticePlanVersionRow, type TeamDrillRow } from '@/lib/golf/practice-db';
import { readLiveVersion } from '@/lib/golf/practice-live-version';
import { readPlayerLive } from '@/lib/golf/practice-player-read';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { profilesById, readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { isoDay, formatWith } from '../lib/dates';
import { chLogServer } from '../lib/track-server';
import { editedAfterPublish, loadPlayerPractice } from './practice-plan';
import { loadRowFollow } from './practice-home-follow';
import { loadTeamZone } from './season';
import { HOME_TRIP_COLUMNS, tripBack, tripTitle, type ChHomeTripRow } from './home-trips';
import { eventDaySpan } from '@/lib/calendar/timezone';
import { blockDaySegs, fmtMinutes, keyOfDrill } from '../screens/practice/builder/builder-model';
import { isCoachHelmEnabledForCoach } from '@/lib/coachhelm/core/gate';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { frozenAreas, toInsightPractice } from './practice-insights-shape';
import { playerTime } from './practice-widgets-shape';
import { clockAt, clockBare, dayAt, dayShort, dayWords, eventDay, practiceOver, span, windowBeside, ymd } from './practice-home-time';
import type { ChBankDrill, ChBuilderData, ChPlayerComingRow, ChPlayerPracticeHome, ChPracticeEvent, ChPracticeHome, ChPracticeLoad, ChPracticeRow, ChPracticeState, ChPracticeTile, ChPracticeUpNext } from './practice-home-shape';

type Sb = Awaited<ReturnType<typeof createClient>>;
interface EventRow {
  id: string;
  title: string;
  start_time: string;
  end_time: string | null;
  location: string | null;
  all_day: boolean | null;
  /** A practice the coach called off. Cancelling is soft (the row stays), so a read by id must drop it itself (DF-C-08). */
  cancelled_at?: string | null;
  status?: string | null;
}
type PlanRow = PracticePlanRow;
const EVENT_COLUMNS = 'id, title, start_time, end_time, location, all_day, status, cancelled_at';
const isCancelled = (e: EventRow) => e.status === 'cancelled' || e.cancelled_at != null;

const HREF = '/golf/dashboard/practice/plan/';
const DAY = 86_400_000;
/** The most plans Home reads at once, newest edits first. More than this is said on the page ("200 of 230"), never dropped unsaid. */
export const HOME_PLAN_CAP = 200;
/** Ids per `.in()` read: a long list of ids is a long URL, and PostgREST refuses past its limit (helm-supabase). */
const IN_CHUNK = 100;
const chunks = <T,>(list: T[], size = IN_CHUNK): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/**
 * Where a plan row opens. A practice that has ended makes its plan a record (RULES R17): it opens the plan, never the builder,
 * draft or not. A coming draft opens the builder; a coming published plan opens its page.
 */
const planHref = (p: Pick<PlanRow, 'id' | 'status'>, ended: boolean) => (p.status === 'draft' && !ended ? `${HREF}${p.id}/edit` : `${HREF}${p.id}`);
const hhmm = clockBare;
const clock = clockAt;
const dayLong = (d: Date, zone: string) => formatWith(d, { weekday: 'long', month: 'short', day: 'numeric', timeZone: zone });
/** The team-zone date as yyyy-mm-dd. */
const dayKey = (d: Date, zone: string) => isoDay(d, zone);
/** Whether a practice is over. An all-day practice runs to the end of its last day on the team's calendar; one with no end time, by its plan (`practiceOver`). */
const isOver = (e: EventRow, now: Date, zone: string, plan: PlanBodyV2 | null = null): boolean => {
  if (!e.all_day) return practiceOver(new Date(e.start_time), e.end_time ? new Date(e.end_time) : null, plan ? bodyMinutes(plan) : null, now, zone);
  const days = eventDaySpan({ start_time: e.start_time, end_time: e.end_time, all_day: true }, zone);
  return (days ? ymd(days.last) : e.start_time.slice(0, 10)) < dayKey(now, zone);
};
/** Its minutes, for a week's hours: a timed practice's own length; an all-day practice has none to count (DF-C-09: it added 24 hours). */
const minutesOf = (e: EventRow): number | null => (!e.all_day && e.end_time ? Math.round((Date.parse(e.end_time) - Date.parse(e.start_time)) / 60_000) : null);
/** A practice at its plan's time, with `onCalendar` when the calendar says another. */
function placed(event: EventRow, windows: PlanWindows, zone: string): { event: EventRow; onCalendar?: string } {
  const w = planWindow(event, windows.byEvent.get(event.id));
  return w.differs ? { event: w.plan, onCalendar: windowBeside(event, w.plan, zone) } : { event: w.plan };
}

/** The first two blocks in words, each at its time. An all-day practice has no start to time them from, so they are named only. */
function blockLine(body: PlanBodyV2 | null, start: Date, zone: string, allDay = false): string {
  if (!body) return '';
  let at = start.getTime();
  const out: string[] = [];
  for (const b of body.variants.main.blocks.slice(0, 2)) {
    out.push(allDay ? b.title : `${hhmm(new Date(at), zone)} ${b.title}`);
    at += b.len * 60_000;
  }
  return out.join(' · ');
}

/** A plan's length: its main layout's blocks, end to end. */
const bodyMinutes = (body: PlanBodyV2): number => body.variants.main.blocks.reduce((n, b) => n + b.len, 0);

function scheduleRows(body: PlanBodyV2, start: Date, zone: string, parts: ReadonlyMap<string, string[]>): ChPracticeUpNext['rows'] {
  let at = start.getTime();
  return body.variants.main.blocks.map((b) => {
    const time = hhmm(new Date(at), zone);
    at += b.len * 60_000;
    const place = b.kind === 'stations' ? `${b.stations.length} stations` : b.kind === 'course' ? `Holes ${b.holeFrom} to ${b.holeTo}` : b.place;
    return { time, title: b.title, place, min: b.len, kind: b.kind, parts: parts.get(b.id) ?? [] };
  });
}

/**
 * Up next's strip, coloured as the builder colours it, and the parts of the game each block works on, from the same one read of the
 * drill bank. It is read only when the plan names a drill; a bank that won't read leaves the strip plain and the blocks unmarked.
 */
async function dayOf(sb: Sb, teamId: string, body: PlanBodyV2): Promise<{ segs: NonNullable<ChPracticeUpNext['day']>; parts: Map<string, string[]> }> {
  const blocks = body.variants.main.blocks;
  const refsOf = (b: (typeof blocks)[number]) => (b.kind === 'team' ? [b.drill] : b.kind === 'stations' ? b.stations.map((st) => st.drill) : []);
  const named = blocks.some((b) => refsOf(b).some(Boolean));
  const bank = named ? new Map((await drillBank(sb, teamId, body).then((b) => b.drills, () => [] as ChBankDrill[])).map((d) => [d.ref, d])) : new Map<string, ChBankDrill>();
  return {
    // Each stretch keeps its id ("block" or "block:station"), so the strip's spoken words count blocks, not a rotation's stations.
    segs: blocks.flatMap((b) => blockDaySegs(b, (d) => (d ? (bank.get(keyOfDrill(d))?.kind ?? 'plain') : 'plain'))),
    parts: new Map(blocks.map((b) => [b.id, [...new Set(refsOf(b).flatMap((d) => (d ? [bank.get(keyOfDrill(d))?.area ?? ''] : [])).filter(Boolean))]])),
  };
}

function stateOf(p: PlanRow | undefined, ended: boolean): ChPracticeState {
  if (!p) return 'No plan';
  if (p.status === 'draft') return 'Draft';
  if (ended) return 'Done';
  return editedAfterPublish(p) ? 'Edits not published' : 'Published';
}

/** Monday to Sunday of the team-zone week holding `now`. */
function weekDays(now: Date, zone: string): Array<{ key: string; at: Date }> {
  const key = dayKey(now, zone);
  const [y, m, d] = key.split('-').map(Number);
  const noon = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
  const back = (new Date(noon).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const at = new Date(noon + (i - back) * DAY);
    return { key: at.toISOString().slice(0, 10), at };
  });
}

/** `says`: what a player's tile carries for Home beside its time (its plan or none, its title and place). */
function weekTiles<T extends { event: EventRow; state: ChPracticeState; href: string | null; eventId: string | null; says?: { hasPlan: boolean; title: string; place: string } }>(items: T[], now: Date, zone: string, trips: ChHomeTripRow[] = []): ChPracticeTile[] {
  const today = dayKey(now, zone);
  const awayOn = (key: string) => trips.find((t) => t.departure_date && t.departure_date <= key && key <= (tripBack(t) ?? ''));
  return weekDays(now, zone).map(({ key, at }) => ({
    ...(awayOn(key) ? { away: tripTitle(awayOn(key)!) } : {}),
    key,
    day: formatWith(at, { weekday: 'short', timeZone: 'UTC' }),
    date: formatWith(at, { day: 'numeric', timeZone: 'UTC' }),
    today: key === today,
    items: items
      .filter((x) => eventDay(x.event, zone) === key)
      .sort((a, b) => a.event.start_time.localeCompare(b.event.start_time))
      .map((x) => ({ time: x.event.all_day ? 'All day' : clock(new Date(x.event.start_time), zone), state: x.state, href: x.href, eventId: x.eventId, ...x.says })),
  }));
}

/** The first day a week holding `now` can start on, whatever the team's zone: trips are read from here before the zone is known. */
const tripsFrom = (now: Date): string => new Date(now.getTime() - 8 * DAY).toISOString().slice(0, 10);

/** The team's trips not over before this week (EAR-C51), as Home and Team Hub read them: a test trip is never shown. A read that failed is logged and the week draws without them. */
async function weekTrips(sb: Sb, teamId: string, now: Date): Promise<ChHomeTripRow[]> {
  const from = tripsFrom(now);
  const { data, error } = await sb.from('golf_travel_itineraries').select(HOME_TRIP_COLUMNS).eq('team_id', teamId).eq('is_test', false).or(`return_date.gte.${from},and(return_date.is.null,departure_date.gte.${from})`).order('departure_date', { ascending: true }).limit(20);
  if (error) chLogServer('practice.home', 'trips', error, 'practice_plans');
  return (data ?? []) as ChHomeTripRow[];
}

/** The team's name and its clock: the settings zone every Clubhouse loader reads (`loadTeamZone`; DF-C-07, never `golf_teams.timezone`). */
async function teamBasics(sb: Sb, teamId: string) {
  const [{ data, error }, zone] = await Promise.all([sb.from('golf_teams').select('name, organization_id').eq('id', teamId).maybeSingle(), loadTeamZone(sb, teamId, 'practice')]);
  // Every caller turns null into the page's "didn't load"; the failure is reported here, once.
  if (error) chLogServer('practice', 'team', error, 'practice_plans');
  return error || !data ? null : { name: data.name ?? '', zone, org: data.organization_id };
}

/** The active roster with names, read as the plan page reads it (practice-plan.ts `context`): names through golf_player_profiles, not an embed. */
async function activeRoster(sb: Sb, teamId: string): Promise<Array<{ id: string; name: string }> | null> {
  const [{ data, error }, profiles] = await Promise.all([
    sb.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'active'),
    readGolfPlayerProfiles(sb, { teamIds: [teamId] }),
  ]);
  if (error || profiles.error) {
    chLogServer('practice', 'roster', error ?? profiles.error, 'practice_plans');
    return null;
  }
  const byId = profilesById(profiles.data);
  return (data ?? []).flatMap((m) => {
    const p = m.player_id ? byId.get(m.player_id) : undefined;
    return m.player_id && p ? [{ id: m.player_id, name: [p.first_name, p.last_name].filter(Boolean).join(' ') }] : [];
  });
}

/** The roster by last name, then first: the stable order an even split deals players in (RULES R7). */
const byLastName = (list: Array<{ id: string; name: string }>) => {
  const key = (n: string) => { const parts = n.trim().split(/\s+/); return `${parts[parts.length - 1] ?? ''} ${parts.slice(0, -1).join(' ')}`.toLowerCase(); };
  return [...list].sort((a, b) => key(a.name).localeCompare(key(b.name)) || a.id.localeCompare(b.id));
};

/** Starts a read now (a Supabase query runs only once awaited) and keeps an early return from leaving its failure unhandled. */
const started = <T,>(read: PromiseLike<T>): Promise<T> => {
  const p = Promise.resolve(read);
  p.catch(() => {});
  return p;
};

/** The coach's Practice. A missing table is "not on yet", any other failed read is the page's own "didn't load", never an empty list. */
export async function loadCoachPracticeHome(teamId: string, now: Date = new Date()): Promise<ChPracticeLoad<ChPracticeHome>> {
  const sb = await createClient();
  const db = practiceTables(sb);
  // PMAC-12: the team row, the plans, the practices in the window and the roster need only the team id, so they start
  // together (they ran in three waves); their answers are read in the order they were, so every outcome is as it was.
  const teamRead = started(teamBasics(sb, teamId));
  // New plan offers CoachHelm only when CoachHelm is on for this coach and team, as the builder's helper does (never rejects).
  const helperRead = started(helperGate(sb, teamId));
  const tripsRead = started(weekTrips(sb, teamId, now));
  const plansRead = started(db.from('golf_practice_plans').select('id, title, status, event_id, version, published_version, edited_after_publish, updated_at, body, step, team_id, active_variant', { count: 'exact' }).eq('team_id', teamId).eq('kind', 'event').order('updated_at', { ascending: false }).limit(HOME_PLAN_CAP));
  const windowRead = started(
    Promise.all([
      sb.from('golf_events').select(EVENT_COLUMNS).eq('team_id', teamId).eq('event_type', 'practice').is('cancelled_at', null).gte('start_time', new Date(now.getTime() - 8 * DAY).toISOString()).lte('start_time', new Date(now.getTime() + 21 * DAY).toISOString()).order('start_time').limit(120),
      activeRoster(sb, teamId),
    ]),
  );
  const team = await teamRead;
  if (!team) return { status: 'failed' };
  const { name: teamName, zone } = team;
  const plansRes = await plansRead;
  if (plansRes.error) {
    if (isPracticeMissing(plansRes.error.code)) return { status: 'unavailable' };
    chLogServer('practice.home', 'plans', plansRes.error, 'practice_plans');
    return { status: 'failed' };
  }
  const plans = (plansRes.data ?? []) as PlanRow[];
  const [upcoming, roster] = await windowRead;
  if (upcoming.error) chLogServer('practice.home', 'practices', upcoming.error, 'practice_plans');
  if (upcoming.error || !roster) return { status: 'failed' };
  const byEvent = new Map(plans.filter((p) => p.event_id).map((p) => [p.event_id!, p]));
  const known = new Map<string, EventRow>((upcoming.data ?? []).map((e) => [e.id, e]));
  // Plans whose practice is outside the window are read by id. That read must drop a cancelled practice itself, as the window's
  // read does: before, a practice the coach called off came back here as a row, a day on the week and Up next (DF-C-08). Its plan
  // stays copyable (`copies`): the blocks a coach wrote for a practice that didn't happen are still theirs to reuse.
  const calledOff = new Map<string, EventRow>();
  const missing = plans.map((p) => p.event_id).filter((id): id is string => !!id && !known.has(id));
  if (missing.length) {
    // In chunks: every plan's practice is read, never the first 200 of them (audit 1 Dec 2026, silent caps).
    const older = await Promise.all(chunks(missing).map((ids) => sb.from('golf_events').select(EVENT_COLUMNS).in('id', ids)));
    const olderError = older.find((r) => r.error)?.error;
    if (olderError) {
      chLogServer('practice.home', 'older practices', olderError, 'practice_plans');
      return { status: 'failed' };
    }
    for (const e of older.flatMap((r) => r.data ?? [])) (isCancelled(e) ? calledOff : known).set(e.id, e);
  }
  // O-2, PRAC-C9: a plan with its own time shows it on its row, in Up next and on the week strip, with the calendar's beside it where
  // they differ. A practice with no plan has only the calendar's. A failed read shows the calendar's time and is reported.
  const ownTimes = await readPlanWindows(sb, plans.flatMap((p) => (p.event_id ? [p.event_id] : [])));
  if (ownTimes.error) chLogServer('practice.home', 'plan times', ownTimes.error, 'practice_plans');
  // PRAC-C8: a published plan with edits is drawn as players have it, its live version. The plan's own body is then the edits,
  // which only the coach has. With nothing edited the two are the same, so no version is read.
  const live = await readLiveBodies(sb, plans.filter(editedAfterPublish));
  /** The coach's own copy, in the layout that is on: a rain day is drawn and timed from the rain plan (PRAC-C12). */
  const draftOf = (p: PlanRow): PlanBodyV2 | null => {
    const draft = parsePlanBody(p.body);
    return draft && activeBody(draft, p.active_variant);
  };
  /** What the page draws for a plan: its body and title, or `unread` when the live version of an edited plan didn't read. */
  const shownOf = (p: PlanRow): { title: string; body: PlanBodyV2 | null; unread: boolean } => {
    if (!editedAfterPublish(p)) return { title: p.title ?? '', body: draftOf(p), unread: false };
    const v = live.get(p.id);
    return v ? { ...v, unread: !v.body } : { title: p.title ?? '', body: null, unread: true };
  };
  /** The plan a practice runs to when the calendar has no end: what players have, or the coach's own copy when that didn't read. */
  const runsTo = (p: PlanRow | undefined): PlanBodyV2 | null => (p ? (shownOf(p).body ?? draftOf(p)) : null);
  type Row = ChPracticeRow & { at: string; ended: boolean; weekday: number; minutes: number; plainTitle: string };
  const rowOf = (p: PlanRow, event: EventRow): Row => {
    const { event: e, onCalendar } = placed(event, ownTimes, zone);
    const start = new Date(e.start_time);
    const ended = isOver(e, now, zone, runsTo(p));
    const body = draftOf(p);
    const state = stateOf(p, ended);
    const weekday = new Date(`${eventDay(e, zone)}T12:00:00Z`).getUTCDay();
    // A copy is made from the plan's own body, so its length is that body's.
    const minutes = body ? bodyMinutes(body) : 0;
    const shown = shownOf(p);
    return { id: p.id, day: dayWords(e, zone, dayShort), title: shown.title || e.title, time: span(e, zone), line: blockLine(shown.body, start, zone, !!e.all_day), state, href: planHref(p, ended), at: e.start_time, ended, weekday, minutes, plainTitle: p.title || e.title, ...(onCalendar ? { onCalendar } : {}) };
  };
  const rows = plans.flatMap((p): Row[] => {
    const e = p.event_id ? known.get(p.event_id) : undefined;
    return e ? [rowOf(p, e)] : [];
  });
  const offRows = plans.flatMap((p): Row[] => {
    const e = p.event_id ? calledOff.get(p.event_id) : undefined;
    return e ? [rowOf(p, e)] : [];
  });
  const bare = ({ at: _a, ended: _e, weekday: _w, minutes: _m, plainTitle: _t, ...r }: Row): ChPracticeRow => r;
  const soonest = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);
  const drafts = rows.filter((r) => r.state === 'Draft' && !r.ended).sort(soonest).map(bare);
  const published = rows.filter((r) => r.state !== 'Draft' && !r.ended).sort(soonest).map(bare);
  // PRAC-C10: a called-off practice's plan stays in sight, said as cancelled, until two weeks after its day; its copy stays longer.
  const calledOffRows = offRows
    .filter((r) => Date.parse(r.at) >= now.getTime() - CALLED_OFF_DAYS * DAY)
    .sort(soonest)
    .map((r): ChPracticeRow => ({ ...bare(r), state: 'Cancelled', href: `${HREF}${r.id}` }));
  const past = rows.filter((r) => r.ended).sort((a, b) => b.at.localeCompare(a.at)).map(bare);
  // PRAC-8: the rows' follow-up line, batched for the team. Started now, read before the page returns; it never fails Home.
  const planById = new Map(plans.map((p) => [p.id, p]));
  const followRead = started(loadRowFollow(sb, { seen: published.filter((r) => r.state === 'Published' || r.state === 'Edits not published'), past: past.map((r) => ({ id: r.id, liveVersion: planById.get(r.id)?.published_version ?? null })), roster: new Set(roster.map((r) => r.id)) }));

  const events = [...known.values()];
  const week = weekTiles(
    events.map((onEvent) => {
      const p = byEvent.get(onEvent.id);
      const event = p ? placed(onEvent, ownTimes, zone).event : onEvent;
      const ended = isOver(event, now, zone, runsTo(p));
      // A practice that has ended without a plan opens nothing: New plan plans what is coming, and its sheet lists only that (W15).
      return { event, state: stateOf(p, ended), href: p ? planHref(p, ended) : null, eventId: p || ended ? null : event.id };
    }),
    now,
    zone,
    await tripsRead,
  );
  const keys = new Set(week.map((t) => t.key));
  // PRAC-C9: the calendar's hours are the practices' own windows; the planned ones are the plans' blocks, on the days they run.
  const weekMinutes = { calendar: 0, planned: 0 };
  for (const e of events) {
    if (keys.has(eventDay(e, zone))) weekMinutes.calendar += minutesOf(e) ?? 0;
    const body = runsTo(byEvent.get(e.id));
    if (body && keys.has(eventDay(placed(e, ownTimes, zone).event, zone))) weekMinutes.planned += bodyMinutes(body);
  }
  const open: ChPracticeEvent[] = events
    .filter((e) => !byEvent.has(e.id) && !isOver(e, now, zone) && Date.parse(e.start_time) <= now.getTime() + 14 * DAY)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((e) => ({ id: e.id, label: dayWords(e, zone, dayLong), detail: [span(e, zone), e.location].filter(Boolean).join(' · '), title: e.title, place: e.location ?? '', allDay: !!e.all_day, ...(e.all_day && e.end_time && e.end_time.slice(0, 10) > e.start_time.slice(0, 10) ? { severalDays: true } : {}), minutes: minutesOf(e), date: eventDay(e, zone), clock: e.all_day ? undefined : formatWith(new Date(e.start_time), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone }) }));

  // Up next is chosen by the time each practice actually runs: a plan's own time (O-2) when it has one, the event's
  // otherwise.
  const placedAs = (event: EventRow) => {
    const { event: planned, onCalendar } = placed(event, ownTimes, zone);
    return { planned, onCalendar };
  };
  const next = events
    .map((event) => ({ event, ...(byEvent.has(event.id) ? placedAs(event) : { planned: event, onCalendar: undefined }) }))
    .filter(({ planned }) => !isOver(planned, now, zone, runsTo(byEvent.get(planned.id))) && !planned.all_day)
    .sort((a, b) => a.planned.start_time.localeCompare(b.planned.start_time))[0];
  let upNext: ChPracticeUpNext | null = null;
  if (next) {
    const { event: nextEvent, planned, onCalendar } = next;
    const p = byEvent.get(nextEvent.id);
    const shown = p ? shownOf(p) : null;
    const body = shown?.body ?? null;
    const edits = p && editedAfterPublish(p) ? draftOf(p) : null;
    const start = new Date(planned.start_time);
    const end = planned.end_time && !planned.all_day ? new Date(planned.end_time) : null;
    const state = p ? stateOf(p, false) : undefined;
    // What a coach still builds on: the edits of a published plan, else the plan itself.
    const working = edits ?? body;
    const openMin = end && working?.variants.main.blocks.length ? Math.round((end.getTime() - start.getTime()) / 60_000) - bodyMinutes(working) : 0;
    const day = body ? await dayOf(sb, teamId, body) : null;
    const active = new Set(roster.map((r) => r.id));
    upNext = {
      title: shown?.title || nextEvent.title,
      // The strip's two ends: the practice's start and where the plan's last block ends (the strip draws the plan, not the calendar's window).
      from: clock(start, zone),
      to: body ? clock(new Date(start.getTime() + bodyMinutes(body) * 60_000), zone) : undefined,
      when: [dayShort(start, zone), span(planned, zone), nextEvent.location].filter(Boolean).join(' · '),
      ...(onCalendar ? { onCalendar } : {}),
      rows: body && day ? scheduleRows(body, start, zone, day.parts) : [],
      day: day?.segs,
      ...(body
        ? {
            focus: body.focus.trim(),
            ...(body.arrivalBufferMin ? { beThere: clock(new Date(start.getTime() - body.arrivalBufferMin * 60_000), zone) } : {}),
            ...(active.size ? { inPlan: { n: new Set(body.players.filter((id) => active.has(id))).size, of: active.size } } : {}),
            groups: body.groups.filter((g) => g.players.length).map((g) => g.name),
          }
        : {}),
      state,
      ...(state === 'Draft' && body ? { blocks: body.variants.main.blocks.length, errors: validatePlan(body, { eventStart: start, eventEnd: end ?? undefined, zone }).errors.length } : {}),
      ...(openMin >= OPEN_FROM ? { openMin } : {}),
      ...(body ? { minutes: bodyMinutes(body) } : {}),
      ...(edits ? { draftMinutes: bodyMinutes(edits) } : {}),
      ...(shown?.unread ? { liveUnread: true } : {}),
      planHref: p && p.status === 'published' ? `${HREF}${p.id}` : null,
      editHref: p ? `${HREF}${p.id}/edit` : null,
      eventId: p ? null : nextEvent.id,
      ...(p && parsePlanBody(p.body)?.variants.rain ? { rain: { planId: p.id, version: p.version, active: p.active_variant === 'rain' ? 'rain' : 'main', published: p.status === 'published', edited: editedAfterPublish(p) } } : {}),
    };
    // PRAC-1: on the day, Up next becomes On now. Read only inside Run's window, and only the live version (R13).
    const running = p && p.status === 'published' && p.published_version != null && now.getTime() >= start.getTime() - RUN_LEAD_MS ? await readLiveBody(sb, p.id, p.published_version) : null;
    if (running) upNext.run = { body: running, start: start.toISOString(), zone, serverNow: now.getTime() };
  }
  const follow = await followRead;
  const seen = next && follow.get(byEvent.get(next.event.id)?.id ?? '')?.seen;
  if (upNext && seen) upNext.seen = seen;
  const withFollow = (r: ChPracticeRow): ChPracticeRow => (follow.has(r.id) ? { ...r, follow: follow.get(r.id) } : r);
  return {
    status: 'ready',
    data: { teamName, week, weekLine: weekWords(weekMinutes), weekMinutes, upNext, drafts, published: published.map(withFollow), past: past.map(withFollow), calledOff: calledOffRows, open, copies: [...rows.filter((r) => r.state !== 'Draft' || r.ended).sort((a, b) => b.at.localeCompare(a.at)).map((r) => ({ id: r.id, label: `${r.title} · ${r.day}`, title: r.plainTitle, weekday: r.weekday, minutes: r.minutes })).slice(0, 20), ...offRows.map((r) => ({ id: r.id, label: `${r.title} · ${r.day} · Cancelled`, title: r.plainTitle, weekday: r.weekday, minutes: r.minutes }))], roster: byLastName(roster).map((r) => r.id), firstRun: plans.length === 0, zone, plansRead: { shown: plans.length, total: plansRes.count ?? plans.length }, helperOn: (await helperRead).on },
  };
}

/** The week's hours in words: what the calendar holds, and beside it what is planned once anything is (PRAC-C9). */
function weekWords({ calendar, planned }: { calendar: number; planned: number }): string | null {
  if (!planned) return calendar ? `${fmtMinutes(calendar)} of practice this week` : null;
  return calendar ? `${fmtMinutes(calendar)} on the calendar this week · ${fmtMinutes(planned)} planned` : `${fmtMinutes(planned)} planned this week`;
}

/** PRAC-C34: fewer minutes than this between the last block and the practice's end is a tidy finish, not a gap. */
const OPEN_FROM = 10;

/** How long after its day a called-off practice's plan keeps its row on Home. */
const CALLED_OFF_DAYS = 14;

/** Run's window opens this long before the start (PlanRun's runPhase): from then Home's Up next is On now. */
const RUN_LEAD_MS = 2 * 60 * 60_000;

/** A plan's live version body, as Run reads it; null when it didn't read (logged) or isn't a plan body. */
async function readLiveBody(sb: Awaited<ReturnType<typeof createClient>>, planId: string, version: number): Promise<PlanBodyV2 | null> {
  const { data, error } = await practiceTables(sb).from('golf_practice_plan_versions').select('body').eq('plan_id', planId).eq('version', version).maybeSingle();
  if (error) {
    chLogServer('practice.home', 'on now', error, 'practice_plans');
    return null;
  }
  return data ? parseVersionBody((data as { body: unknown }).body) : null;
}

/** Each plan's live version, by plan id: its title and blocks as players have them. A read that failed is logged and left out. */
async function readLiveBodies(sb: Sb, plans: PlanRow[]): Promise<Map<string, { title: string; body: PlanBodyV2 | null }>> {
  const versionOf = new Map(plans.flatMap((p) => (p.published_version != null ? [[p.id, p.published_version] as const] : [])));
  const out = new Map<string, { title: string; body: PlanBodyV2 | null }>();
  if (!versionOf.size) return out;
  const reads = await Promise.all(
    chunks([...versionOf.keys()]).map((ids) =>
      practiceTables(sb).from('golf_practice_plan_versions').select('plan_id, version, title, body').in('plan_id', ids).in('version', [...new Set(ids.map((id) => versionOf.get(id)!))]),
    ),
  );
  for (const { data, error } of reads) {
    if (error) chLogServer('practice.home', 'live versions', error, 'practice_plans');
    for (const v of (error ? [] : (data ?? [])) as Array<Pick<PracticePlanVersionRow, 'plan_id' | 'version' | 'title' | 'body'>>) if (versionOf.get(v.plan_id) === v.version) out.set(v.plan_id, { title: v.title, body: parseVersionBody(v.body) });
  }
  return out;
}

/** How far ahead a player's list names practices with no plan yet. Past a week a missing plan is no news; the nearest practice always shows. */
const NO_PLAN_AHEAD = 7 * DAY;

/** How many of the newest live plans a player's Practice keeps for Past plans. Coming plans are kept in full, whatever this says. */
export const PLAYER_PAST_CAP = 60;

/**
 * A player's Practice: only live versions of the team's plans, through `golf_practice_plan_player_live` (players can't select the
 * versions table; each body comes back cut to the caller's own group, and a called-off practice's plan is not returned). The next
 * one is drawn as their own path. The coming practices are read first and their plans kept whatever their age, so Thursday's plan
 * is on the page however many plans were published since (audit 1 Dec 2026). Past plans are the newest others, up to PLAYER_PAST_CAP.
 * A practice on the calendar with no live plan is still theirs (PRAC-C3): it is on its day and in the list with its time and place.
 */
/** What the player's own scores are named and linked with: each drill as it was published, and the plans this player can open. Stays on the server. */
export interface PlayerPlanNames {
  drills: ReadonlyMap<string, string>;
  plans: ReadonlySet<string>;
}
export async function loadPlayerPracticeHome(teamId: string, playerId: string, now: Date = new Date()): Promise<ChPracticeLoad<ChPlayerPracticeHome> & { names?: PlayerPlanNames }> {
  const sb = await createClient();
  // PMAC-12: none of these needs the team row, so all three start at once. The coming practices start a day back, so one under
  // way today is in; the window's read drops called-off practices, as the coach's does.
  const teamRead = started(teamBasics(sb, teamId));
  const tripsRead = started(weekTrips(sb, teamId, now));
  const liveRead = started(readPlayerLive(sb, { teamId }, playerId));
  const soonRead = started(sb.from('golf_events').select(EVENT_COLUMNS).eq('team_id', teamId).eq('event_type', 'practice').is('cancelled_at', null).gte('start_time', new Date(now.getTime() - DAY).toISOString()).order('start_time').limit(120));
  const team = await teamRead;
  if (!team) return { status: 'failed' };
  const { zone } = team;
  const { data, error } = await liveRead;
  if (error) {
    if (isPracticeMissing(error.code)) return { status: 'unavailable' };
    chLogServer('practice.home', 'live plans', error, 'practice_plans');
    return { status: 'failed' };
  }
  const soon = await soonRead;
  if (soon.error) {
    chLogServer('practice.home', 'coming practices', soon.error, 'practice_plans');
    return { status: 'failed' };
  }
  const soonEvents = (soon.data ?? []) as EventRow[];
  const inWindow = new Set(soonEvents.map((e) => e.id));
  // One live version a plan (the function answers newest first): the coming practices' plans whatever their age, then the newest
  // others for Past plans, up to PLAYER_PAST_CAP.
  const all = (Array.isArray(data) ? data : []) as PracticePlanVersionRow[];
  const coming = all.filter((v) => !!v.event_id && inWindow.has(v.event_id));
  const others = all.filter((v) => !v.event_id || !inWindow.has(v.event_id)).slice(0, PLAYER_PAST_CAP);
  const byPlan = new Map<string, PracticePlanVersionRow>();
  for (const v of [...coming, ...others]) if (!byPlan.has(v.plan_id)) byPlan.set(v.plan_id, v);
  const live = [...byPlan.values()];
  const ids = [...new Set(live.map((v) => v.event_id).filter((id): id is string => !!id && !inWindow.has(id)))];
  const older = await Promise.all(chunks(ids).map((part) => sb.from('golf_events').select(EVENT_COLUMNS).eq('team_id', teamId).in('id', part)));
  const olderError = older.find((r) => r.error)?.error;
  if (olderError) {
    chLogServer('practice.home', 'practices', olderError, 'practice_plans');
    return { status: 'failed' };
  }
  const eventsRes = { data: [...soonEvents, ...older.flatMap((r) => (r.data ?? []) as EventRow[])] };
  // A practice the coach called off is no practice to a player (DF-P-09): its live plan stays until the coach takes it down, so the
  // read drops it here, as Home and Calendar do, and as the plan page reads it as gone.
  // O-2: a published plan with its own time shows it (the windows read answers players once a plan is published).
  const windows = await readPlanWindows(sb, live.flatMap((v) => (v.event_id ? [v.event_id] : [])));
  if (windows.error) chLogServer('practice.home', 'plan times', windows.error, 'practice_plans');
  const eventOf = new Map(eventsRes.data.filter((e) => !isCancelled(e)).map((e) => [e.id, placed(e, windows, zone)]));
  const rows = live.flatMap((v) => {
    const at = v.event_id ? eventOf.get(v.event_id) : undefined;
    if (!at) return [];
    const { event: e, onCalendar } = at;
    const start = new Date(e.start_time);
    const body = parseVersionBody(v.body);
    const ended = isOver(e, now, zone, body);
    const row: ChPracticeRow = { id: v.plan_id, day: dayWords(e, zone, dayShort), title: v.title || e.title, time: span(e, zone), line: blockLine(body, start, zone, !!e.all_day), state: ended ? 'Done' : 'Published', href: `${HREF}${v.plan_id}`, ...(onCalendar ? { onCalendar } : {}) };
    return [{ row, event: e, ended }];
  });
  const upcoming = rows.filter((r) => !r.ended).sort((a, b) => a.event.start_time.localeCompare(b.event.start_time));
  // The calendar's practices no live plan covers. One that is over is kept for today only, so today never reads as a day off.
  const planned = new Set(rows.map((r) => r.event.id));
  const bare = soonEvents
    .filter((e) => !isCancelled(e) && !planned.has(e.id))
    .map((event) => ({ event, ended: isOver(event, now, zone) }))
    .filter((r) => !r.ended || eventDay(r.event, zone) === dayKey(now, zone));
  const past = rows.filter((r) => r.ended).sort((a, b) => b.event.start_time.localeCompare(a.event.start_time));
  const first = upcoming[0];
  let next: ChPlayerPracticeHome['next'] = null;
  if (first) {
    const mine = await loadPlayerPractice(first.row.id, playerId, now);
    // The next practice is the page's lead: a read of it that failed fails the page, never "no practice coming up".
    if (mine.status === 'failed') return { status: 'failed' };
    if (mine.status === 'ready') next = { planHref: first.row.href, planId: first.row.id, version: mine.data.version, zone, title: mine.data.title, when: mine.data.when, at: mine.data.at, context: mine.data.context, focus: mine.data.focus, group: mine.data.group, stops: mine.data.stops, startsAt: mine.data.starts?.at, ...(first.row.onCalendar ? { onCalendar: first.row.onCalendar } : {}) };
  }
  const bareComing = bare.filter((r) => !r.ended).map((r) => r.event).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const nearest = bareComing[0];
  const lead = nearest && (!first || nearest.start_time < first.event.start_time) ? nearest : null;
  const waiting: ChPlayerPracticeHome['waiting'] = lead
    ? { id: lead.id, title: lead.title, day: dayWords(lead, zone, (d, z) => formatWith(d, { weekday: 'long', timeZone: z })), date: dayWords(lead, zone, dayShort), time: span(lead, zone), place: lead.location ?? '' }
    : null;
  const listed: Array<{ at: string; row: ChPlayerComingRow }> = [
    ...upcoming.slice(1).map((r) => ({ at: r.event.start_time, row: r.row })),
    ...bareComing
      .filter((e) => e !== lead && Date.parse(e.start_time) - now.getTime() <= NO_PLAN_AHEAD)
      .map((e) => ({ at: e.start_time, row: { id: e.id, day: dayWords(e, zone, dayShort), title: e.title, time: span(e, zone), place: e.location ?? '', line: 'No plan yet', state: 'No plan' as const, href: null } })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const week = weekTiles(
    [
      ...rows.map((r) => ({ event: r.event, state: r.row.state, href: r.row.href, eventId: null, says: { hasPlan: true, title: r.row.title, place: r.event.location ?? '' } })),
      ...bare.map((r) => ({ event: r.event, state: r.ended ? ('Done' as const) : ('No plan' as const), href: null, eventId: null, says: { hasPlan: false, title: r.event.title, place: r.event.location ?? '' } })),
    ],
    now,
    zone,
    await tripsRead,
  );
  // The player's own time: each live plan they are in, its blocks already cut to their own stations, on the day it ran or will run.
  const time = playerTime(
    live.flatMap((v) => {
      const e = v.event_id ? eventOf.get(v.event_id)?.event : undefined;
      const body = parseVersionBody(v.body);
      if (!e || !body?.players.includes(playerId)) return [];
      const areaOf = frozenAreas(v.body);
      return [toInsightPractice({ planId: v.plan_id, title: v.title || 'Practice', blocks: body.variants.main.blocks, players: [], event: { start: e.start_time, allDay: !!e.all_day, day: eventDay(e, zone) }, zone, now: now.getTime(), areaOf: (r) => areaOf(r) ?? null })];
    }),
    dayKey(now, zone),
  );
  const names: PlayerPlanNames = {
    plans: new Set(rows.map((r) => r.row.id)),
    // Newest plan first, so a renamed drill goes by its newest name.
    drills: new Map([...live].reverse().flatMap((v) => Object.entries(versionDrills(v.body) ?? {}).flatMap(([key, card]) => (key.startsWith('team:') && typeof (card as { name?: unknown }).name === 'string' ? [[key.slice(5), (card as { name: string }).name] as const] : [])))),
  };
  return { status: 'ready', names, data: { zone, time, next, waiting, week, upcoming: listed.map((r) => r.row), past: past.map((r) => r.row) } };
}

const LIB_AREA: Record<string, { area: string; kind: ChBankDrill['kind'] }> = {
  putting: { area: 'Putting', kind: 'skill' },
  short_game: { area: TERMS.shortGame.long, kind: 'skill' },
  approach: { area: 'Approach', kind: 'skill' },
  tee: { area: 'Tee', kind: 'skill' },
  course_management: { area: 'Course', kind: 'random' },
  scoring: { area: 'Course', kind: 'random' },
  pressure: { area: 'Mental', kind: 'pressure' },
};
const AREA_LABEL: Record<string, string> = { putting: 'Putting', short_game: TERMS.shortGame.long, bunker: 'Bunker', approach: 'Approach', tee: 'Tee', course: 'Course', fitness: 'Fitness', mental: 'Mental' };

/**
 * Your drills, then GolfHelm's. A team bank that isn't there yet leaves the library. A read that fails leaves what did
 * read and sets `failed` (GAP-S-28), so the builder says the bank is short instead of drawing it as a short bank.
 */
/** The team drills a plan names, in either layout (main and rain), by id. */
export function teamDrillIds(body: PlanBodyV2 | null): string[] {
  if (!body) return [];
  const ids = new Set<string>();
  for (const layout of [body.variants.main, body.variants.rain]) {
    for (const b of layout?.blocks ?? []) {
      const refs = b.kind === 'team' ? [b.drill] : b.kind === 'stations' ? b.stations.map((st) => st.drill) : [];
      for (const r of refs) if (r?.src === 'team') ids.add(r.id);
    }
  }
  return [...ids];
}

/**
 * The bank is read whole, a page at a time (audit 1 Dec 2026: it stopped at 200 drills unsaid). A plan's archived team drills
 * come with it as `source: 'Archived'`: the slot still names its drill (RULES R8: never "not in the bank"), and the bank's lists,
 * which show Your bank and GolfHelm only, never offer one to pick.
 */
async function drillBank(sb: Sb, teamId: string, body: PlanBodyV2 | null = null): Promise<{ drills: ChBankDrill[]; failed: boolean }> {
  type Own = Pick<TeamDrillRow, 'id' | 'name' | 'area' | 'kind' | 'minutes'>;
  const named = teamDrillIds(body);
  const [team, lib, archived] = await Promise.all([
    fetchAllRowsResult<Own>((from, to) => practiceTables(sb).from('golf_team_drills').select('id, name, area, kind, minutes').eq('team_id', teamId).is('archived_at', null).order('name').order('id').range(from, to)),
    fetchAllRowsResult<{ id: string; title: string; category: string | null; duration_min: number | null }>((from, to) => sb.from('golf_drills').select('id, title, category, duration_min').order('title').order('id').range(from, to)),
    named.length ? Promise.all(chunks(named).map((ids) => practiceTables(sb).from('golf_team_drills').select('id, name, area, kind, minutes').eq('team_id', teamId).not('archived_at', 'is', null).in('id', ids))) : Promise.resolve([]),
  ]);
  const teamFailed = !!team.error && !isPracticeMissing(team.error.code ?? null);
  const archivedError = archived.find((r) => r.error)?.error;
  if (teamFailed) chLogServer('practice.home', 'team drills', team.error, 'practice_plans');
  if (lib.error) chLogServer('practice.home', 'library drills', lib.error, 'practice_plans');
  if (archivedError) chLogServer('practice.home', 'archived drills', archivedError, 'practice_plans');
  const own = team.error ? [] : (team.data ?? []);
  const gone = archivedError ? [] : archived.flatMap((r) => (r.data ?? []) as Own[]);
  return {
    failed: teamFailed || !!lib.error || !!archivedError,
    drills: [
      ...own.map((d): ChBankDrill => ({ ref: `team:${d.id}`, name: d.name, area: AREA_LABEL[d.area] ?? d.area, kind: d.kind, minutes: d.minutes, source: 'Your bank' })),
      ...gone.map((d): ChBankDrill => ({ ref: `team:${d.id}`, name: `${d.name} (archived)`, area: AREA_LABEL[d.area] ?? d.area, kind: d.kind, minutes: d.minutes, source: 'Archived', archived: true })),
      ...(lib.error ? [] : (lib.data ?? [])).map((d): ChBankDrill => ({ ref: `lib:${d.id}`, name: d.title, area: LIB_AREA[d.category ?? '']?.area ?? 'Course', kind: LIB_AREA[d.category ?? '']?.kind ?? 'skill', minutes: d.duration_min ?? 15, source: 'GolfHelm' })),
    ],
  };
}

const SG_NAMES: Record<string, string> = { tee: 'Off the tee', approach: 'Approach', short: TERMS.shortGame.long, putting: 'Putting' };

type HelperCtx = Awaited<ReturnType<typeof resolveCoachChatContext>>;

/**
 * Whether the builder's helper is on: CoachHelm's own switch, globally, for this coach and for the team, as Ask's turn route
 * checks it (GAP row 18: it was `true` for everyone, so a team with CoachHelm off was offered a helper whose every turn was
 * refused). Closed when the coach's context or the switch does not read, as the shell's Ask key is.
 */
async function helperGate(sb: Sb, teamId: string): Promise<{ on: boolean; ctx: HelperCtx | null }> {
  // A context read that throws, or answers nothing, is off: the switch can't be read.
  const ctx = await Promise.resolve()
    .then(() => resolveCoachChatContext(sb))
    .catch((err: unknown) => {
    chLogServer('practice.builder', 'helper context', err, 'practice_plans');
    return null;
  });
  if (!ctx || ctx.team_id !== teamId) return { on: false, ctx: null };
  const on = await isCoachHelmEnabledForCoach(ctx.coach_id).then(
    (gate) => gate.effectivelyEnabled,
    (err: unknown) => {
      chLogServer('practice.builder', 'helper switch', err, 'practice_plans');
      return false;
    },
  );
  return { on, ctx };
}

/** What the helper's card leads with: the team's biggest loss and the next event after this practice. Only what was read; a failed read is a line left out. */
async function helperFacts(sb: Sb, teamId: string, after: Date, zone: string, ctx: HelperCtx | null): Promise<Array<{ lead: string; text: string }>> {
  const facts: Array<{ lead: string; text: string }> = [];
  // Best-effort lines: a failed read leaves its line out, and is reported.
  if (ctx && ctx.team_id === teamId) {
    const sg = await getTeamStrokesGained((window) => loadTeamStrokesGained(sb, { timezone: ctx.timezone, playerIds: ctx.roster.map((p) => p.id) }, window), { id: ctx.team_id, name: ctx.team_name }, { window: 'last10' }).catch((err: unknown) => {
      chLogServer('practice.builder', 'helper strokes gained', err, 'practice_plans');
      return null;
    });
    const areas = (sg?.detail as { areas?: Record<string, number | null> } | undefined)?.areas;
    const worst = areas ? Object.entries(areas).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] < 0).sort((a, b) => a[1] - b[1])[0] : undefined;
    if (worst) facts.push({ lead: SG_NAMES[worst[0]] ?? worst[0], text: `loses ${formatFixed(Math.abs(worst[1]))} a round, the most of any part of the game` });
  }
  const { data, error } = await sb.from('golf_events').select('title, start_time').eq('team_id', teamId).in('event_type', ['tournament', 'qualifier']).is('cancelled_at', null).gt('start_time', after.toISOString()).lte('start_time', new Date(after.getTime() + 14 * DAY).toISOString()).order('start_time').limit(1).maybeSingle();
  if (error) chLogServer('practice.builder', 'helper next event', error, 'practice_plans');
  if (!error && data) facts.push({ lead: data.title, text: `starts ${formatWith(new Date(data.start_time), { weekday: 'long', timeZone: zone })}` });
  return facts;
}

/** A coach's plan, as the builder edits it: its draft body, the Why lines, the event's window, the roster and the bank. RLS answers coaches of the plan's team only. */
/**
 * The plan "Start from last {weekday}" copies (RD-001): the newest published plan for this team, other than this one, whose practice started
 * before this one and fell on the same weekday in the team's zone. Built from the rows Practice home turns into `copies` (a called-off
 * practice's plan stays copyable there, so it does here). Null when there is none, or when a read fails (logged): the button just doesn't show.
 */
async function repeatFromFor(sb: Awaited<ReturnType<typeof createClient>>, plan: Pick<PlanRow, 'id' | 'team_id'>, event: Pick<EventRow, 'start_time' | 'end_time' | 'all_day'>, zone: string): Promise<{ id: string; title: string; weekday: string } | null> {
  const weekdayOf = (e: Pick<EventRow, 'start_time' | 'end_time' | 'all_day'>) => new Date(`${eventDay(e as EventRow, zone)}T12:00:00Z`).getUTCDay();
  const { data: plans, error } = await practiceTables(sb).from('golf_practice_plans').select('id, title, event_id').eq('team_id', plan.team_id).eq('status', 'published').neq('id', plan.id).not('event_id', 'is', null);
  if (error) {
    if (!isPracticeMissing(error.code)) chLogServer('practice.builder', 'repeat from', error, 'practice_plans');
    return null;
  }
  const byEvent = new Map((Array.isArray(plans) ? plans : []).flatMap((p) => (p.event_id ? [[p.event_id, p] as const] : [])));
  if (byEvent.size === 0) return null;
  const reads = await Promise.all(chunks([...byEvent.keys()]).map((ids) => sb.from('golf_events').select(EVENT_COLUMNS).in('id', ids).lt('start_time', event.start_time)));
  const failed = reads.find((r) => r.error)?.error;
  if (failed) {
    chLogServer('practice.builder', 'repeat from events', failed, 'practice_plans');
    return null;
  }
  const day = weekdayOf(event);
  const newest = reads.flatMap((r) => r.data ?? []).filter((e) => weekdayOf(e) === day).sort((a, b) => b.start_time.localeCompare(a.start_time))[0];
  const hit = newest ? byEvent.get(newest.id) : undefined;
  if (!newest || !hit) return null;
  return { id: hit.id, title: hit.title || newest.title, weekday: formatWith(dayAt(newest, zone), { weekday: 'long', timeZone: 'UTC' }) };
}

/**
 * `gone` only when the plan (or its event) answered with no row; a read that failed is `failed` (GAP-S-03), so the
 * builder never tells a coach their plan was removed because of a network blip.
 */
export async function loadPlanForBuilder(planId: string): Promise<{ status: 'ready'; data: ChBuilderData } | { status: 'gone' } | { status: 'unavailable' } | { status: 'failed' }> {
  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('*').eq('id', planId).maybeSingle();
  if (error) {
    if (isPracticeMissing(error.code)) return { status: 'unavailable' };
    chLogServer('practice.builder', 'plan', error, 'practice_plans');
    return { status: 'failed' };
  }
  const row = data as PlanRow | null;
  const body = row ? parsePlanBody(row.body) : null;
  if (!row || !body || !row.event_id) return { status: 'gone' };
  const { data: event, error: eventError } = await sb.from('golf_events').select('id, title, start_time, end_time, location, all_day, recurrence_rule, parent_event_id').eq('id', row.event_id).maybeSingle();
  if (eventError) {
    chLogServer('practice.builder', 'event', eventError, 'practice_plans');
    return { status: 'failed' };
  }
  if (!event) return { status: 'gone' };
  // What players have now, for What changed on Republish. A version that won't read leaves the plain sheet.
  const { body: live, error: liveError } = row.status === 'published' && row.published_version != null ? await readLiveVersion(practiceTables(sb), row.id, row.published_version, body) : { body: null, error: null };
  if (liveError) chLogServer('practice.builder', 'live version', liveError, 'practice_plans');
  const team = await teamBasics(sb, row.team_id);
  const [roster, members] = await Promise.all([activeRoster(sb, row.team_id), activeMemberIds(sb, row.team_id)]);
  // The team and roster reads answer for a plan that exists, so a null here is a failed read, not a removed plan.
  if (!team || !roster || !members) {
    if (!members) chLogServer('practice.builder', 'members', { message: 'active members read failed' }, 'practice_plans');
    return { status: 'failed' };
  }
  // Players who left the team come off the plan, and CoachHelm's reasoning comes out of the note players read (audit 1 Dec 2026).
  // Against the members list, not the roster: a member with no profile row is still on the team.
  const kept = keepActivePlayers(body, members);
  const lifted = liftHelperNotes(kept.body, (row.coach_why ?? {}) as Record<string, PlanWhy>);
  // O-2: the plan's own time when it has one (the row carries the columns once 20261217200000 is applied), else its event's.
  const ownRow = row as PlanRow & { starts_at?: string | null; ends_at?: string | null };
  const planTimeReady = 'starts_at' in ownRow;
  const timed = planWindow(event, ownRow.starts_at ? { start: ownRow.starts_at, end: ownRow.ends_at ?? null } : undefined).plan;
  const start = new Date(timed.start_time);
  const helper = await helperGate(sb, row.team_id);
  const helperOn = helper.on;
  const [bank, facts, coaches, filed, repeatFrom] = await Promise.all([
    drillBank(sb, row.team_id, body),
    helperOn ? helperFacts(sb, row.team_id, start, team.zone, helper.ctx) : Promise.resolve([]),
    team.org ? sb.from('golf_coaches').select('full_name').eq('organization_id', team.org) : Promise.resolve({ data: [] as Array<{ full_name: string | null }>, error: null }),
    // A read that fails leaves the default folder; `practice_plan_id` comes with the held migrations, so the column isn't in the generated types yet.
    practiceTables(sb).from('golf_documents').select('folder').eq('practice_plan_id', row.id).maybeSingle(),
    repeatFromFor(sb, row, event, team.zone),
  ]);
  if (coaches.error) chLogServer('practice.builder', 'coaches', coaches.error, 'practice_plans');
  // The folder column comes with the held migrations: only a failure other than "not there yet" is reported.
  if (filed.error && !isPracticeMissing(filed.error.code)) chLogServer('practice.builder', 'folder', filed.error, 'practice_plans');
  return {
    status: 'ready',
    data: {
      planId: row.id,
      teamId: row.team_id,
      eventId: row.event_id,
      version: row.version,
      status: row.status,
      liveBody: live,
      inSeries: !!event.recurrence_rule || !!event.parent_event_id,
      edited: editedAfterPublish(row),
      // Scheduled publish (RULES F6): the key is on the row only once 20261201100000 is applied; before that Publish at is hidden.
      publishAt: 'publish_at' in row ? (row.publish_at ?? null) : undefined,
      title: row.title ?? event.title,
      meta: [dayShort(start, team.zone), span(timed, team.zone), event.location].filter(Boolean).join(' · '),
      dayWord: formatWith(start, { weekday: 'long', timeZone: team.zone }),
      start: timed.start_time,
      end: timed.end_time,
      ownTime: !!ownRow.starts_at,
      planTimeReady,
      zone: team.zone,
      team: team.name,
      coaches: (coaches.error ? [] : (coaches.data ?? [])).map((c) => c.full_name).filter((n): n is string => !!n),
      roster,
      body: lifted.body,
      why: lifted.why,
      repaired: kept.dropped > 0 || lifted.moved > 0,
      activeVariant: row.active_variant === 'rain' ? 'rain' : 'main',
      repeatFrom,
      step: row.step === 'groups' || row.step === 'drills' || row.step === 'review' ? row.step : 'blocks',
      drills: bank.drills,
      drillsFailed: bank.failed,
      folder: filed.error ? null : ((filed.data as { folder?: string | null } | null)?.folder ?? null),
      helperOn,
      facts,
    },
  };
}
