import { planTimeOf, readPlanWindows } from '@/lib/golf/practice-plan-time';
import 'server-only';
import { formatWith, isoDay } from '../lib/dates';
import { clockAt, clockBare, clockRange, dayAt } from './practice-home-time';
import { createClient } from '@/lib/supabase/server';
import { activeBody, arriveAt, parsePlanBody, parseVersionBody, toPlayerPlan, withOwnLines, type DrillRef, type PlanBodyV2, type PlanLayout, type PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import { drillDrift, drillKey, layoutDrillRefs, rosterGaps, rosterOut, shortenedOverrun, versionDrills, versionEventEnd, type DrillCard, type DrillDrift, type DrillSnapshot, type Overrun } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { practiceTables, type PracticePlanRow, type PracticePlanVersionRow } from '@/lib/golf/practice-db';
import { withLiveLines } from '@/lib/golf/practice-live-version';
import { readPlayerLive } from '@/lib/golf/practice-player-read';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { chLogServer } from '../lib/track-server';
import { playerDrill } from './player-drill';
import { loadTeamZone } from './season';
import { sheetFormat, toSheetModel, type PlanSheetFormat, type PlanSheetModel } from '../screens/coachhelm/plan/sheet/plan-sheet-model';
import type { PlayerPracticeData } from '../screens/coachhelm/plan/player/PlayerPractice';
import type { ChPlanStatus } from '../screens/practice/CoachPlanBar';
import type { PrintDrill } from '../screens/practice/PrintStudio';

/** What a coach's plan page draws around the sheet. */
export interface CoachPlanExtras {
  /** The sheet as players have it (the live version), for print (RULES R13); null when not published or it wouldn't read. */
  livePlan: PlanSheetModel | null;
  status: ChPlanStatus;
  /** The plan's team: the route checks it is the coach's active team (audit 1 Dec 2026, P1). */
  teamId: string;
  body: PlanBodyV2;
  /** Which of the draft's layouts is on. */
  variant: 'main' | 'rain';
  /** What players have now (the live version), for Run; null when not published or it wouldn't read. */
  liveBody: PlanBodyV2 | null;
  start: Date | null;
  zone: string;
  /** The practice's event and its end now, for R15's Extend. */
  eventId: string | null;
  end: Date | null;
  /** O-2: the plan has its own time (`start`/`end` are it), not its event's. */
  ownTime: boolean;
  /** O-2: the plan-time function is there; until it is, "Move the calendar event too" Off holds Save. */
  planTimeReady: boolean;
  /** RULES R12: the drills the live version froze; null when not published, or a version written before the freeze. */
  liveDrills: DrillSnapshot | null;
  /** R12: frozen drills whose card in the bank now reads differently, or was archived. Empty when that read failed. */
  drift: DrillDrift[];
  /** R15: the practice was shortened under the published plan, which now runs past it. */
  overrun: Overrun | null;
  /** R15: how far the coach's draft runs past the practice now (0 when it fits): what Trim would take off. */
  draftOver: number;
  /** R18: active players the draft leaves out, or leaves in no group while it has Stations, with their names. */
  roster: { out: Array<{ id: string; name: string }>; missing: number; ungrouped: number };
  /** The team's active members, by name, for R18's Add. */
  names: ReadonlyMap<string, string>;
}
/**
 * `gone` only when a read answered and there is no such plan (or it is not this viewer's); `failed` when a read itself
 * failed (GAP-S-03). A network blip never tells a coach their plan was deleted. `formatFailed`: the team's sheet format
 * didn't read, so the sheet is in the standard format and the page says so (it never changes format quietly).
 */
export type PlanPageLoad = { status: 'ready'; plan: PlanSheetModel; stops?: ReturnType<typeof toPlayerPlan>; coach?: CoachPlanExtras; formatFailed?: boolean } | { status: 'gone' } | { status: 'unavailable' } | { status: 'failed' };

/** A read that failed, as opposed to one that answered with nothing. */
const FAILED = 'failed' as const;

/**
 * The practice a plan is for, its team and the team's clock. The clock is the team's settings zone (`loadTeamZone`), the one every
 * Clubhouse loader reads (DF-C-07: this read `golf_teams.timezone`, which Settings never writes). `cancelled` is a practice the coach
 * called off: the event row stays (cancelling is soft), so the caller decides what a cancelled practice's plan shows (DF-P-09).
 * null: there is no event (the plan is gone); 'failed': a read failed (GAP-S-03).
 */
async function context(sb: Awaited<ReturnType<typeof createClient>>, eventId: string | null) {
  if (!eventId) return null;
  const { data: event, error: eventError } = await sb.from('golf_events').select('start_time, end_time, all_day, team_id, location, status, cancelled_at').eq('id', eventId).maybeSingle();
  if (eventError) {
    chLogServer('practice.plan', 'event', eventError, 'practice_plans');
    return FAILED;
  }
  if (!event) return null;
  // Names come through golf_player_profiles, never a golf_players embed: a player's sheet names their group-mates, and a
  // player may not read a teammate's golf_players row once 20261017005000 is applied (every mate would read "—"). The
  // profiles are the team's, read beside the roster; only active members are kept, so a coach's "seen N of M" counts
  // the active roster as before.
  const [{ data: team, error: teamError }, { data: members, error: membersError }, profiles, zone, windows] = await Promise.all([
    sb.from('golf_teams').select('name, organization_id').eq('id', event.team_id).maybeSingle(),
    sb.from('golf_team_members').select('player_id').eq('team_id', event.team_id).eq('status', 'active'),
    readGolfPlayerProfiles(sb, { teamIds: [event.team_id] }),
    loadTeamZone(sb, event.team_id, 'practice.plan'),
    readPlanWindows(sb, [eventId]),
  ]);
  // The plan's own time (O-2) wins over its event's. A failed read shows the event's time and is reported.
  if (windows.error) chLogServer('practice.plan', 'plan time', windows.error, 'practice_plans');
  const time = planTimeOf(event, windows.byEvent.get(eventId));
  if (teamError || membersError || profiles.error) {
    chLogServer('practice.plan', 'team context', teamError ?? membersError ?? profiles.error ?? { message: 'context failed' }, 'practice_plans');
    return FAILED;
  }
  const { data: coaches, error: coachesError } = team?.organization_id ? await sb.from('golf_coaches').select('full_name').eq('organization_id', team.organization_id) : { data: [], error: null };
  // The sheet's coach names are a byline: a failed read leaves them off, and is reported.
  if (coachesError) chLogServer('practice.plan', 'coaches', coachesError, 'practice_plans');
  const active = new Set((members ?? []).map((m) => m.player_id).filter((id): id is string => !!id));
  const names = new Map<string, string>();
  for (const p of profiles.data) if (active.has(p.id)) names.set(p.id, [p.first_name, p.last_name].filter(Boolean).join(' '));
  const cancelled = event.status === 'cancelled' || event.cancelled_at != null;
  // R18 counts every active member, named or not: a member whose profile didn't come back is still on the team.
  return {
    event: { ...event, start_time: time.start_time, end_time: time.end_time },
    ownTime: time.own,
    // An all-day practice has a date and no clock, until its plan is given a time of its own.
    allDay: !!event.all_day && !time.own,
    planTimeReady: windows.ready,
    team,
    zone,
    cancelled,
    names,
    active: [...active],
    coaches: (coaches ?? []).map((c) => c.full_name).filter((n): n is string => !!n),
  };
}

/**
 * A published plan carrying edits players don't have. One source, the column the save function keeps (`edited_after_publish`): Practice home, the builder and the
 * plan page all read it. `version` counts saves and `published_version` counts publishes, so comparing them says nothing.
 */
export const editedAfterPublish = (r: Pick<PracticePlanRow, 'status' | 'edited_after_publish'>): boolean => r.status === 'published' && r.edited_after_publish === true;

/** The sheet's state line. RULES R19: a publish says who sent it, "Published by Coach Lin, Tue, Dec 1, 4:12 PM", when that reads. */
export const stateWord = (r: Pick<PracticePlanRow, 'status'>, zone: string, publishedAt: string | null, publishedBy: string | null = null): string => {
  if (r.status !== 'published') return 'Draft · not published';
  const when = publishedAt ? formatWith(new Date(publishedAt), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }) : null;
  if (publishedBy) return when ? `Published by ${publishedBy}, ${when}` : `Published by ${publishedBy}`;
  return when ? `Published ${when}` : 'Published';
};

/** Who published a version, by name, from its `published_by`; null when it can't be read, and the line leaves the name off. */
async function publisherName(sb: Awaited<ReturnType<typeof createClient>>, userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await sb.from('golf_coaches').select('full_name').eq('user_id', userId).limit(1).maybeSingle();
  if (error) {
    chLogServer('practice.plan', 'published by', error, 'practice_plans');
    return null;
  }
  return data?.full_name?.trim() || null;
}

/**
 * The team's format, for the sheet (S-FMT). A missing table, or none set, is the standard sheet. A read that fails is
 * also drawn in the standard format, but `failed` says so, so the page can tell the coach (GAP-S-03) instead of
 * quietly changing the plan's format.
 */
async function readFormat(sb: Awaited<ReturnType<typeof createClient>>, teamId: string): Promise<{ format: PlanSheetFormat | null; failed: boolean }> {
  const { data, error } = await practiceTables(sb).from('golf_practice_plan_formats').select('name, sections').eq('team_id', teamId).maybeSingle();
  if (error && !isPracticeMissing(error.code)) {
    chLogServer('practice.plan', 'format', error, 'practice_plans');
    return { format: null, failed: true };
  }
  if (error || !data) return { format: null, failed: false };
  return { format: sheetFormat(data as { name: string; sections: Array<{ key: string; name: string }> }), failed: false };
}

/** A coach's copy: the draft body and the Why lines from the coach-only column. */
export async function loadCoachPlan(planId: string): Promise<PlanPageLoad> {
  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('*').eq('id', planId).maybeSingle();
  if (error) {
    if (isPracticeMissing(error.code)) return { status: 'unavailable' };
    chLogServer('practice.plan', 'plan', error, 'practice_plans');
    return { status: 'failed' };
  }
  const row = data as PracticePlanRow | null;
  const body: PlanBodyV2 | null = row ? parsePlanBody(row.body) : null;
  if (!row || !body) return { status: 'gone' };
  // What the plan runs as: its rain layout while that one is on. `body` stays the whole draft, for the saves (PRAC-C12).
  const active = activeBody(body, row.active_variant);
  const ctx = await context(sb, row.event_id);
  if (ctx === FAILED) return { status: 'failed' };
  if (!ctx) return { status: 'gone' };
  const opens = row.status === 'published' ? await practiceTables(sb).from('golf_practice_plan_opens').select('player_id').eq('plan_id', planId) : null;
  if (opens?.error && !isPracticeMissing(opens.error.code)) chLogServer('practice.plan', 'opens', opens.error, 'practice_plans');
  // Who has opened it, and who hasn't yet, both by the names the roster read.
  const opened = opens && !opens.error ? new Set(((opens.data ?? []) as Array<{ player_id: string }>).map((o) => o.player_id)) : null;
  const seen = opened ? { names: ((opens!.data ?? []) as Array<{ player_id: string }>).map((o) => ctx.names.get(o.player_id)).filter((n): n is string => !!n), waiting: [...ctx.names].flatMap(([id, n]) => (opened.has(id) ? [] : [n])), of: ctx.names.size } : null;
  const zone = ctx.zone;
  const [{ format, failed: formatFailed }, live] = await Promise.all([
    readFormat(sb, ctx.event.team_id),
    row.status === 'published' && row.published_version != null ? practiceTables(sb).from('golf_practice_plan_versions').select('published_at, published_by, title, body').eq('plan_id', planId).eq('version', row.published_version).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  // When the plan went out is decoration on a plan known to be published (the plan row says so). Unread, the sheet says "Published"
  // with no time, which is still true; it never falls back to "Draft".
  if (live.error) chLogServer('practice.plan', 'published at', live.error, 'practice_plans');
  const liveRow = live.error ? null : (live.data as { published_at: string; published_by?: string | null; title?: string | null; body: unknown } | null);
  const publishedAt = liveRow?.published_at ?? null;
  const state = stateWord(row, zone, publishedAt, await publisherName(sb, liveRow?.published_by));
  const frozenBody = liveRow ? parseVersionBody(liveRow.body) : null;
  // The published copy prints each player's own work too. Edited since, the draft's lines may not be what went out, so they never stand in for them.
  const liveBody = frozenBody && row.published_version != null ? await withLiveLines(practiceTables(sb), planId, row.published_version, frozenBody, editedAfterPublish(row) ? null : active) : null;
  const liveDrills = liveRow ? versionDrills(liveRow.body) : null;
  const why = (row.coach_why ?? {}) as Record<string, PlanWhy>;
  const start = new Date(ctx.event.start_time);
  const end = ctx.event.end_time ? new Date(ctx.event.end_time) : null;
  const draftTitle = row.title ?? 'Practice plan';
  // The bank as it is now, for the drills either copy names. A read that fails leaves their names off the sheet and claims no drift (logged where it failed).
  const keys = [...new Set([...Object.keys(liveDrills ?? {}), ...[active, liveBody].flatMap((b) => (b ? layoutDrillRefs(b.variants.main).map(drillKey) : []))])];
  const bank = keys.length ? await liveDrillCards(sb, keys).catch(() => null) : null;
  // What went out keeps its frozen names (R12); a draft isn't frozen, so the bank's name comes first.
  const namesOf = (first: (k: string) => string | undefined, then: (k: string) => string | undefined) => new Map(keys.flatMap((k) => (first(k) || then(k) ? [[k, (first(k) || then(k))!] as const] : [])));
  const frozenName = (k: string) => liveDrills?.[k]?.name;
  const bankName = (k: string) => bank?.get(k)?.name;
  const sheet = (b: PlanBodyV2, title: string, drills: ReadonlyMap<string, string>) => toSheetModel({ body: b, why, title, team: ctx.team?.name ?? '', start, end, zone, coaches: ctx.coaches, names: ctx.names, state, format, drills }, 'coach');
  // R12: a frozen drill the bank has changed since.
  const drift = liveDrills && bank ? drillDrift(liveDrills, archivedAsGone(bank)) : [];
  const gaps = rosterGaps(body, ctx.active);
  const out = rosterOut(gaps);
  const draftEnd = start.getTime() + active.variants.main.blocks.reduce((n, b) => n + b.len, 0) * 60_000;
  const coach: CoachPlanExtras = {
    teamId: row.team_id,
    body,
    variant: row.active_variant === 'rain' ? 'rain' : 'main',
    liveBody,
    // The title frozen with the version, as the player's copy reads it (loadPlayerPlan): a title edited since publish is the draft's.
    livePlan: liveBody ? sheet(liveBody, liveRow?.title || 'Practice plan', namesOf(frozenName, bankName)) : null,
    zone,
    start,
    end,
    eventId: row.event_id,
    ownTime: ctx.ownTime,
    planTimeReady: ctx.planTimeReady,
    liveDrills,
    drift,
    // R15 reads what players have: the live body against the practice's end now, and its end at publish.
    overrun: liveBody ? shortenedOverrun(liveBody, start, end, liveRow ? versionEventEnd(liveRow.body) : null) : null,
    draftOver: end ? Math.max(0, Math.ceil((draftEnd - end.getTime()) / 60_000)) : 0,
    roster: { out: out.map((id) => ({ id, name: ctx.names.get(id) || 'A player' })), missing: gaps.missing.length, ungrouped: gaps.ungrouped.length },
    names: ctx.names,
    status: { planId, teamId: row.team_id, title: row.title ?? 'Practice plan', version: row.version, status: row.status === 'published' ? 'published' : 'draft', edited: editedAfterPublish(row), ...(body.variants.rain && (end ?? new Date(draftEnd)) > new Date() ? { rain: row.active_variant === 'rain' ? 'rain' as const : 'main' as const } : {}), seen, publishedLine: row.status === 'published' ? state : null, schedule: row.publish_at && !ctx.cancelled ? { at: row.publish_at, zone } : null, cancelled: ctx.cancelled },
  };
  return { status: 'ready', coach, formatFailed, plan: sheet(active, draftTitle, namesOf(bankName, frozenName)) };
}

/**
 * The live version a player may read, with their own Own work lines. Players can't select `golf_practice_plan_versions` (20261201090100): `golf_practice_plan_player_view`
 * returns the live version with the body cut to the caller's own group, stations, cells and pairings, so the database never hands a player another group's names.
 * `golf_practice_plans` answers coaches only, so the title and event come from the version row. A draft id, or a plan taken down, gets nothing.
 * Deployed before 20261201090000, the function is missing and `readPlayerLive` reads the live version directly, cut the same way.
 */
async function liveVersionFor(sb: Awaited<ReturnType<typeof createClient>>, planId: string, playerId: string): Promise<{ status: 'ready'; row: PracticePlanVersionRow; body: PlanBodyV2; ctx: Exclude<NonNullable<Awaited<ReturnType<typeof context>>>, typeof FAILED> } | { status: 'gone' } | { status: 'unavailable' } | { status: 'failed' }> {
  const { data, error } = await readPlayerLive(sb, { planId }, playerId);
  if (error) {
    if (isPracticeMissing(error.code)) return { status: 'unavailable' };
    chLogServer('practice.plan', 'live version', error, 'practice_plans');
    return { status: 'failed' };
  }
  const row = (Array.isArray(data) ? (data[0] ?? null) : null) as PracticePlanVersionRow | null;
  const parsed = row ? parseVersionBody(row.body) : null;
  if (!row || !parsed) return { status: 'gone' };
  const ctx = await context(sb, row.event_id);
  if (ctx === FAILED) return { status: 'failed' };
  // A practice the coach called off has no plan for a player to follow (DF-P-09): its live version stays until the coach takes it
  // down, but the player's Practice and the plan page read it as gone, as Home and Calendar already leave the practice out.
  if (!ctx || ctx.cancelled) return { status: 'gone' };
  // No lines to read leaves an Own work stop with its title; the plan still opens.
  const { data: lines, error: linesError } = await practiceTables(sb).from('golf_practice_plan_lines').select('block_id, line').eq('plan_id', planId).eq('version', row.version).eq('player_id', playerId);
  if (linesError && !isPracticeMissing(linesError.code)) chLogServer('practice.plan', 'own lines', linesError, 'practice_plans');
  const body = withOwnLines(parsed, playerId, linesError ? [] : ((lines ?? []) as Array<{ block_id: string; line: string }>));
  return { status: 'ready', row, body, ctx };
}

/** A player's copy of the sheet: no draft, no Why, no Aim, no read figure, and of the groups only their own. */
export async function loadPlayerPlan(planId: string, playerId: string): Promise<PlanPageLoad> {
  const sb = await createClient();
  const live = await liveVersionFor(sb, planId, playerId);
  if (live.status !== 'ready') return live;
  const { row, body, ctx } = live;
  const start = new Date(ctx.event.start_time);
  const { format, failed: formatFailed } = await readFormat(sb, ctx.event.team_id);
  return { status: 'ready', formatFailed, plan: toSheetModel({ body, title: row.title || 'Practice plan', team: ctx.team?.name ?? '', start, end: ctx.event.end_time ? new Date(ctx.event.end_time) : null, zone: ctx.zone, coaches: ctx.coaches, names: ctx.names, state: `Published ${formatWith(new Date(row.published_at), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: ctx.zone })}`, format, drills: new Map(Object.entries(versionDrills(row.body) ?? {}).map(([k, d]) => [k, d.name])) }, 'player', playerId), stops: toPlayerPlan(body, playerId, start) };
}

/** A player's Practice page: their own stops only, from the live version. Now and Next by the clock, in the team's zone. */
/** The day as somebody would say it: "Today", "Tomorrow", else "Friday, Jan 8". */
function dayFromNow(d: Date, now: Date, zone: string, onZone: string = zone): string {
  const [y, m, day] = isoDay(now, zone).split('-').map(Number) as [number, number, number];
  const key = isoDay(d, onZone);
  if (key === isoDay(now, zone)) return 'Today';
  if (key === new Date(Date.UTC(y, m - 1, day + 1)).toISOString().slice(0, 10)) return 'Tomorrow';
  return formatWith(d, { weekday: 'long', month: 'short', day: 'numeric', timeZone: onZone });
}

export async function loadPlayerPractice(planId: string, playerId: string, now: Date = new Date()): Promise<{ status: 'ready'; data: PlayerPracticeData } | { status: 'gone' } | { status: 'unavailable' } | { status: 'failed' }> {
  const sb = await createClient();
  const live = await liveVersionFor(sb, planId, playerId);
  if (live.status !== 'ready') return live;
  const { row, body, ctx } = live;
  const start = new Date(ctx.event.start_time);
  const zone = ctx.zone;
  const mine = toPlayerPlan(body, playerId, start);
  const group = body.groups.find((g) => g.players.includes(playerId)) ?? null;
  const nowAt = mine.stops.findIndex((s) => s.start <= now && now < s.end);
  const nextAt = nowAt >= 0 ? nowAt + 1 : mine.stops.findIndex((s) => s.start > now);
  // An all-day practice is read as the date it was written for, and its stops as an order: no start, no arrival, no clock on a stop.
  const allDay = ctx.allDay;
  const on = allDay ? dayAt(ctx.event, zone) : start;
  const onZone = allDay ? 'UTC' : zone;
  const day = formatWith(on, { weekday: 'long', timeZone: onZone });
  const end = ctx.event.end_time ? new Date(ctx.event.end_time) : null;
  const arrive = allDay ? null : arriveAt(body, start);
  const frozen = versionDrills(row.body);
  return {
    status: 'ready',
    data: {
      version: row.version,
      zone,
      // The day only: the player's group is said once, on the card under it ("Group B · with Eli and Owen").
      context: day,
      starts: { at: +start, time: formatWith(start, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }) },
      title: row.title || 'Practice plan',
      when: [allDay ? 'All day' : clockRange(start, end, zone), arrive && `Be there at ${clockAt(arrive, zone)}`, body.place || ctx.event.location].filter(Boolean).join(' · '),
      at: { day: dayFromNow(on, now, zone, onZone), start: allDay ? 'All day' : clockAt(start, zone), end: end && !allDay ? clockAt(end, zone) : '', beThere: arrive ? clockAt(arrive, zone) : '', place: body.place || ctx.event.location || '' },
      focus: body.focus,
      group: group ? { name: group.name, me: (ctx.names.get(playerId) ?? '').split(' ')[0] || undefined, mates: group.players.filter((p) => p !== playerId).map((p) => (ctx.names.get(p) ?? '').split(' ')[0]!).filter(Boolean) } : null,
      stops: mine.stops.map((s, i) => {
        const kind = stopKind(body, s.blockId);
        // R12: the drill as it was published, from the version's own freeze, never the bank as it is today.
        const ref = stopDrillRef(body, s);
        const card = (ref && frozen?.[drillKey(ref)]) ?? null;
        return { ...(allDay ? { time: '' } : { startsAt: +s.start, endsAt: +s.end, time: clockBare(s.start, zone) }), place: s.place, line: [s.title, s.note].filter(Boolean).join(' · '), now: !allDay && i === nowAt, next: !allDay && i === nextAt, kind, blockId: s.blockId, ...(ref ? { drillId: ref.id } : {}), ...(card ? { drill: playerDrill(card) } : {}) };
      }),
      // The plan's notes are written for players (the builder's Note says "Players see this", R20).
      notes: body.notes.trim() || null,
      planHref: `/golf/dashboard/practice/plan/${planId}?view=sheet`,
    },
  };
}

/** A drills read for the print appendix failed. Thrown, never answered with an empty list: "this plan has no drills" is a different fact. */
export class PlanDrillsUnreadError extends Error {
  constructor(what: string) {
    super(`The plan's drills could not be read (${what}).`);
    this.name = 'PlanDrillsUnreadError';
  }
}

/** One failed drills read: logged unless Practice simply is not there yet (the held block), then thrown for the caller to decide. */
function drillsUnread(what: string, error: { code?: string; message: string }): never {
  if (!isPracticeMissing(error.code)) chLogServer('practice.plan', `drills ${what}`, error, 'practice_plans');
  throw new PlanDrillsUnreadError(what);
}

/**
 * The print studio's extra read: the plan's drills, by the refs in its body. An empty list means the plan names no drills (or the plan
 * is not this coach's to read). A read that FAILS throws `PlanDrillsUnreadError`: the caller decides what a print without its appendix
 * is, and the appendix is never a partial list that looks whole.
 */
export async function loadPlanDrills(planId: string, live: { body: PlanBodyV2; drills: DrillSnapshot | null } | null = null): Promise<PrintDrill[]> {
  const sb = await createClient();
  // RULES R12: a published plan prints the drills as it froze them. A version from before the freeze (no `drills` key), or a ref the
  // freeze didn't hold, falls back to the drill as it is now. A draft is not frozen, so it reads the bank.
  let body: PlanBodyV2 | null = live?.body ?? null;
  if (!body) {
    const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('body, active_variant').eq('id', planId).maybeSingle();
    if (error) drillsUnread('plan', error);
    const draft = data ? parsePlanBody((data as { body: unknown }).body) : null;
    body = draft && activeBody(draft, (data as { active_variant?: string | null }).active_variant);
  }
  if (!body) return [];
  const refs = layoutDrillRefs(body.variants.main);
  const frozen = live?.drills ?? null;
  const unfrozen = refs.filter((r) => !frozen?.[drillKey(r)]);
  const read = unfrozen.length ? await liveDrillCards(sb, unfrozen.map(drillKey)) : new Map<string, DrillCard | null>();
  return refs.flatMap((r) => {
    const card = frozen?.[drillKey(r)] ?? read.get(drillKey(r)) ?? null;
    return card ? [{ ...toPrintDrill(card), where: drillWhere(body.variants.main, drillKey(r)) }] : [];
  });
}

/** Where a plan runs a drill, so a page of drills says which block and station each belongs to: "Warm-up", "Rotation, Green". */
export function drillWhere(layout: PlanLayout, key: string): string {
  const at = (d: DrillRef | null) => !!d && drillKey(d) === key;
  return layout.blocks.flatMap((b) => (b.kind === 'team' && at(b.drill) ? [b.title] : b.kind === 'stations' ? b.stations.flatMap((s, i) => (at(s.drill) ? [`${b.title}, ${s.place || `station ${i + 1}`}`] : [])) : [])).join(' · ');
}

/** A drill card as the print studio lays it out. */
export function toPrintDrill(d: DrillCard): PrintDrill {
  if (d.src === 'lib') return { name: d.name, line: [d.category?.replace('_', ' '), d.minutes ? `${d.minutes} min` : null].filter(Boolean).join(' · '), setup: d.setup ?? '', goal: '' };
  const levels = [d.levels?.par ? `Par ${d.levels.par}` : null, d.levels?.birdie ? `Birdie ${d.levels.birdie}` : null, d.levels?.eagle ? `Eagle ${d.levels.eagle}` : null].filter(Boolean).join('  ') || null;
  return { name: d.name, line: [d.area?.replace('_', ' '), d.minutes ? `${d.minutes} min` : null].filter(Boolean).join(' · '), setup: d.setup ?? '', goal: d.goal ?? '', area: d.area ?? null, diagram: (d.diagram ?? 'auto') as PrintDrill['diagram'], scoring: d.scoring ?? [], levels };
}

type TeamDrillCols = { id: string; name: string; area: string; minutes: number; setup: string; goal: string; diagram: string | null; scoring: DrillCard['scoring']; levels: DrillCard['levels']; score_format?: unknown; archived_at?: string | null };
type LibDrillCols = { id: string; title: string; category: string | null; duration_min: number | null; description: string | null };

/**
 * The drills behind "src:id" keys as they are in the bank now. A key that comes back null is archived or gone; every key asked for is
 * in the map. A read that fails throws `PlanDrillsUnreadError` (logged), never a partial answer.
 */
async function liveDrillCards(sb: Awaited<ReturnType<typeof createClient>>, keys: readonly string[]): Promise<Map<string, DrillCard | null>> {
  const refs = keys.map((k): DrillRef => ({ src: k.startsWith('lib:') ? 'lib' : 'team', id: k.slice(k.indexOf(':') + 1) }));
  const teamIds = [...new Set(refs.filter((r) => r.src === 'team').map((r) => r.id))];
  const libIds = [...new Set(refs.filter((r) => r.src === 'lib').map((r) => r.id))];
  const [team, lib] = await Promise.all([
    // chunk-audit-bounded: drills referenced by one practice plan
    teamIds.length ? practiceTables(sb).from('golf_team_drills').select('id, name, area, minutes, setup, goal, diagram, scoring, levels, score_format, archived_at').in('id', teamIds) : Promise.resolve({ data: [], error: null }),
    // chunk-audit-bounded: drills referenced by one practice plan
    libIds.length ? sb.from('golf_drills').select('id, title, category, duration_min, description').in('id', libIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (team.error) drillsUnread('team drills', team.error);
  if (lib.error) drillsUnread('library drills', lib.error);
  const out = new Map<string, DrillCard | null>(keys.map((k) => [k, null]));
  for (const d of (team.data ?? []) as TeamDrillCols[]) {
    // An archived drill still prints from a plan that names it; it is "archived since publish" only to drift (R12).
    out.set(`team:${d.id}`, { src: 'team', name: d.name, area: d.area, minutes: d.minutes, setup: d.setup, goal: d.goal, diagram: d.diagram ?? 'auto', scoring: d.scoring ?? [], levels: d.levels ?? null, scoreFormat: d.score_format ?? null, ...(d.archived_at ? { archived: true } : {}) } as DrillCard);
  }
  for (const d of (lib.data ?? []) as LibDrillCols[]) out.set(`lib:${d.id}`, { src: 'lib', name: d.title, category: d.category, minutes: d.duration_min, setup: d.description ?? '' });
  return out;
}

/**
 * R12 for the builder: the published plan's frozen drills that the bank has changed since. Empty for a draft, a version written before
 * the freeze, or when a read fails (logged): it never claims a change it couldn't see.
 */
export async function loadPlanDrift(planId: string): Promise<DrillDrift[]> {
  try {
    const sb = await createClient();
    const db = practiceTables(sb);
    const { data: plan, error } = await db.from('golf_practice_plans').select('status, published_version').eq('id', planId).maybeSingle();
    // A failed read is logged and reads as no plan: drift only adds a "changed since publish" note, it never allows anything.
    if (error) chLogServer('practice.plan', 'drift plan', error, 'practice_plans');
    if (!plan) return [];
    const row = plan as { status: string; published_version: number | null };
    if (row.status !== 'published' || row.published_version == null) return [];
    const { data: version, error: versionError } = await db.from('golf_practice_plan_versions').select('body').eq('plan_id', planId).eq('version', row.published_version).maybeSingle();
    if (versionError) chLogServer('practice.plan', 'drift version', versionError, 'practice_plans');
    const frozen = version ? versionDrills((version as { body: unknown }).body) : null;
    if (!frozen || !Object.keys(frozen).length) return [];
    return drillDrift(frozen, archivedAsGone(await liveDrillCards(sb, Object.keys(frozen))));
  } catch {
    return [];
  }
}

/** For drift, an archived drill is gone from the bank. */
function archivedAsGone(live: Map<string, DrillCard | null>): Map<string, DrillCard | null> {
  return new Map([...live].map(([k, c]) => [k, c && (c as { archived?: boolean }).archived ? null : c]));
}

/** A stop's kind, for the player's page: their group's, the whole team's, or their own work. */
function stopKind(body: PlanBodyV2, blockId: string): 'team' | 'group' | 'own' | 'course' | 'break' {
  const b = body.variants.main.blocks.find((x) => x.id === blockId);
  if (!b) return 'team';
  return b.kind === 'stations' ? 'group' : b.kind;
}

/**
 * The drill of one of a player's stops: the block's drill, or the drill of the station the rotation put them at. Two
 * stations can share a place and note (two on the putting green, no notes), so the station is the one the stop names (Codex review,
 * Dec 2026); place and note are only for a stop that names none.
 */
function stopDrillRef(body: PlanBodyV2, stop: { blockId: string; place: string; note: string; stationId?: string }) {
  const b = body.variants.main.blocks.find((x) => x.id === stop.blockId);
  const station = b?.kind === 'stations' ? (stop.stationId != null ? b.stations.find((s) => s.id === stop.stationId) : b.stations.find((s) => s.place === stop.place && s.note === stop.note)) : undefined;
  return b?.kind === 'team' ? b.drill : (station?.drill ?? null);
}
