import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { visibleReadIds } from '@/lib/coachhelm/delivery/own-reads-client';
import { categorizeNotificationRow, insightIdOfReceipt, type RawNotificationRow } from '@/app/golf/actions/unified-notifications-model';
import { chLogServer } from '../lib/track-server';
import { formatClock, isoDay, zoneDayStart } from '../lib/dates';
import { pluralWord } from '../lib/plural';
import { rebuiltHref } from '../shell/nav';
import type { MenuDay, MenuExtra, MenuNextEvent, MenuScore, MenuWait } from '../shell/menu-data';
import { eventHref } from '../screens/home/event-links';
import { loadHomeWeek, type ChHomeEvent, type ChHomeWeek } from './home';
import type { ChPlayerFigures } from './palette-figures';
import { loadPlayerAsks, type ChPlayerAsks } from './player-home';
import { fullName, loadSeasonRounds, loadTeamZone, type ChRound } from './season';
import { lastTenRounds, playerScoringAverage, roundsForFigures } from './figure-window';
import { weightedMean } from './stats-weight';

/**
 * The phone section menu's own reads (docs/clubhouse/section-menu, PLACEMENT.md build order step 4): what `MenuExtra` carries
 * beyond the shell. Read when the menu is first wanted (data/section-menu.ts, called from section-menu-state.tsx), never with
 * the shell, so no page pays for them. Each field is read on its own and falls back on its own: a read that fails leaves its
 * field out (`undefined`, "not read", and is logged), a read that answers with nothing sets it to `null` (SPEC 3.1: an empty
 * week is not a calendar that couldn't load). Everything runs on the signed-in person's client, so RLS scopes every row.
 *
 * Every figure comes from the loader its screen already uses, so the menu and the screen never print two numbers:
 * - nextEvent and tails: Home's week (`loadHomeWeek`), its Up next and its days.
 * - waits: coach, the Roster badge's join-request count and Up next's unanswered invitees; player, Home's "From your coach"
 *   counts (`loadPlayerAsks`).
 * - average: the rounds a figure may read (`roundsForFigures`) of the last 30 days, per-18 weighted as Stats' mean is.
 * - unreadInsights: the bell's CoachHelm receipts, unread, whose insight is still visible.
 * - hubNewestAuthor (player): the newest post since the player last opened Team Hub, by its author's name.
 * - scores: the same rounds by the day they were played, for the tile's line. week: Home's seven days.
 * - rosterSize (coach): active members, as Roster lists them.
 */

type Client = Awaited<ReturnType<typeof createClient>>;

export type SectionMenuTeam = { role: 'coach'; teamId: string; coachId: string; userId: string } | { role: 'player'; teamId: string; playerId: string; userId: string };

/** How far back the Stats and Rounds tiles' average reads (SPEC 3.2: "last 30 days"). */
export const MENU_AVERAGE_DAYS = 30;
/** With no round in the last MENU_AVERAGE_DAYS, the average reads the team's newest this many rounds instead, and says when the last was. */
export const MENU_AVERAGE_FALLBACK_ROUNDS = 10;
/** Unread CoachHelm receipts read at most; the tile draws `99+` past 99 and names only the newest. */
const INSIGHT_SCAN = 100;

const SURFACE = 'sectionMenu';

/** Calendar's type label for an event (SPEC 3.1 "Kind"); the menu's icon is chosen by the same words. */
const KIND: Record<ChHomeEvent['type'], string> = {
  practice: 'Practice',
  qualifier: 'Qualifier',
  tournament: 'Tournament round',
  meeting: 'Team meeting',
  travel: 'Travel',
  other: 'Event',
};

/** An hour, as Calendar draws an event with no saved end (event-links.ts `eventEnd`). */
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Home's Up next as the menu's card. A trip's departure, when saved, is its first leg (SPEC 3.1 meta line 2). An all-day
 * event or a trip is stored at UTC midnights that are calendar days, not instants, so it carries its team-local days and
 * label instead, and its start and end become the real bounds of those days in the team's zone.
 */
export function menuNextEventOf(e: ChHomeEvent, tz: string): MenuNextEvent {
  const rsvp = e.mine === 'going' ? 'accepted' : e.mine === 'needed' ? 'pending' : null;
  const first = e.date;
  const last = e.trip?.back ?? e.lastDate ?? e.date;
  const dayAfterLast = isoDay(Date.parse(`${last}T12:00:00Z`) + DAY_MS, 'UTC');
  return {
    id: e.id,
    href: eventHref(e),
    kind: KIND[e.type] ?? 'Event',
    title: e.title,
    startsAt: e.allDay ? new Date(zoneDayStart(first, tz)).toISOString() : e.startIso,
    endsAt: e.allDay ? new Date(zoneDayStart(dayAfterLast, tz)).toISOString() : (e.endIso ?? new Date(Date.parse(e.startIso) + HOUR_MS).toISOString()),
    place: e.location,
    ...(e.trip?.leaves ? { tripFirstLeg: `Leaves ${formatClock(e.trip.leaves, tz)}` } : {}),
    ...(rsvp ? { rsvp } : {}),
    // Accepted of asked, for a coach (a player's week has no teammates' replies to say).
    ...(e.going != null && e.inviteeIds?.length ? { replies: { going: e.going, invited: e.inviteeIds.length } } : {}),
    ...(e.allDay ? { days: { first, last, label: e.rangeLabel, leaves: e.trip?.leaves ?? null } } : {}),
  };
}

/** Not over yet: an all-day event until its day ends, one with no saved end for its first hour. */
const ahead = (e: ChHomeEvent, now: Date): boolean => e.allDay || (e.endIso ? Date.parse(e.endIso) : Date.parse(e.startIso) + HOUR_MS) > now.getTime();

/**
 * The rows' time tails from the week (SPEC 3.3): Practice says `Today` while a practice is still ahead today; Qualifiers and
 * Tournaments name the first day left this week with one (`Today`, or the weekday). Null when the week did not load.
 */
export function menuTailsOf(week: ChHomeWeek, now: Date): NonNullable<MenuExtra['tails']> | null {
  if (week.week.error) return null;
  const tails: NonNullable<MenuExtra['tails']> = {};
  const practiceAhead = week.todayEvents.some((e) => e.type === 'practice' && ahead(e, now));
  if (practiceAhead) tails.practice = { kind: 'when', text: 'Today' };
  const dayOf = (type: 'qualifier' | 'tournament') => week.week.days.find((d) => d.date >= week.today && d.competitionType === type);
  for (const [id, type] of [['qualifiers', 'qualifier'], ['tournaments', 'tournament']] as const) {
    const d = dayOf(type);
    if (d) tails[id] = { kind: 'when', text: d.isToday ? 'Today' : d.weekday };
  }
  return tails;
}

/** Home's seven days as the card's strip draws them. */
export function menuWeekOf(week: ChHomeWeek, now: Date): MenuDay[] {
  const todayOver = !week.todayEvents.some((e) => !e.trip && ahead(e, now));
  return week.week.days.map((d) => ({
    date: d.date,
    weekday: d.weekday,
    day: d.dayOfMonth,
    today: d.isToday,
    events: d.eventCount,
    mark: d.competitionType ?? (d.trip ? 'trip' : null),
    ...(d.isToday && d.eventCount && todayOver ? { over: true as const } : {}),
  }));
}

/** How many round days the tile's scoring line draws. */
export const MENU_SCORE_DAYS = 8;

/** Each of the newest round days' scoring, per 18 holes, oldest first: the same rounds the average counts. */
export function menuScoresOf(rounds: readonly ChRound[]): MenuScore[] {
  const days = new Map<string, ChRound[]>();
  for (const r of roundsForFigures(rounds)) if (r.total_score != null) days.set(r.round_date, [...(days.get(r.round_date) ?? []), r as ChRound]);
  return [...days]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-MENU_SCORE_DAYS)
    .flatMap(([day, on]) => {
      const value = weightedMean(on, (r) => r.total_score);
      return value == null ? [] : [{ day, value: Math.round(value * 10) / 10 }];
    });
}

/** A coach's chips (SPEC 3.1): pending join requests, then the players who haven't answered the next event. */
export function coachWaitsOf(joinRequests: number | null, next: ChHomeEvent | null): MenuWait[] | undefined {
  if (joinRequests == null) return undefined;
  const out: MenuWait[] = [];
  const roster = rebuiltHref('/golf/dashboard/roster?tab=requests', 'coach');
  if (joinRequests > 0 && roster) out.push({ count: joinRequests, text: pluralWord(joinRequests, 'join request'), href: roster });
  const awaiting = next?.replyOpen && next.awaiting ? next.awaiting.length : 0;
  // Owner, 3 Dec 2026: an event is accepted or not; never "reply" or "RSVP" (CoachQueue.tsx says the same).
  if (awaiting > 0 && next) out.push({ count: awaiting, text: 'not accepted', href: eventHref(next) });
  return out;
}

/** A player's chips (SPEC 3.1): events to accept and posts to acknowledge, Home's "From your coach" counts. */
export function playerWaitsOf(asks: ChPlayerAsks | null): MenuWait[] | undefined {
  if (!asks) return undefined;
  const hub = rebuiltHref('/golf/dashboard/team-hub', 'player') ?? '/golf/dashboard/team-hub';
  const out: MenuWait[] = [];
  if (asks.rsvps > 0) out.push({ count: asks.rsvps, text: 'to accept', href: hub });
  if (asks.acks > 0) out.push({ count: asks.acks, text: 'to acknowledge', href: hub });
  return out;
}

/** The last 30 days' scoring average and its change to par, per 18 holes, over the rounds a figure may read; null with none. */
export function menuAverageOf(rounds: readonly ChRound[]): NonNullable<MenuExtra['average']> | null {
  const counted = roundsForFigures(rounds).filter((r) => r.total_score != null);
  const value = weightedMean(counted as ChRound[], (r) => r.total_score);
  if (value == null) return null;
  return { value, toPar: weightedMean(counted as ChRound[], (r) => r.score_to_par) };
}

/** The newest MENU_AVERAGE_FALLBACK_ROUNDS rounds a figure may count. */
const recentCounted = (rounds: readonly ChRound[]): ChRound[] =>
  ([...roundsForFigures(rounds)] as ChRound[])
    .filter((r) => r.total_score != null)
    .sort((a, b) => (a.round_date < b.round_date ? 1 : a.round_date > b.round_date ? -1 : 0))
    .slice(0, MENU_AVERAGE_FALLBACK_ROUNDS);

/**
 * The average of `recentCounted`, with the day of the last one: a team whose rounds are all older than the window still has
 * an average, labelled by when it was played, never "No rounds yet".
 */
export function menuRecentAverageOf(rounds: readonly ChRound[]): NonNullable<MenuExtra['average']> | null {
  const recent = recentCounted(rounds);
  const avg = menuAverageOf(recent);
  return avg ? { ...avg, lastOn: recent[0]!.round_date, rounds: recent.length } : null;
}

/** The newest posted score, practice included: what "last round" means to the person who played it. */
export function menuLastRoundOf(rounds: readonly ChRound[]): NonNullable<MenuExtra['lastRound']> | null {
  let newest: ChRound | undefined;
  for (const r of rounds) if (r.total_score != null && (!newest || r.round_date > newest.round_date)) newest = r;
  return newest?.total_score != null ? { score: newest.total_score, toPar: newest.score_to_par, day: newest.round_date, course: newest.course_name, ...(newest.holes_played && newest.holes_played !== 18 ? { holes: newest.holes_played } : {}) } : null;
}

/** The last 30 days; with none, the newest rounds of any date (one more read); null only when there are no rounds at all. */
async function averageWithFallback(
  read: (since: string | null) => ReturnType<typeof loadSeasonRounds>,
  since: string,
): Promise<Pick<MenuExtra, 'average' | 'scores' | 'lastRound'> | undefined> {
  const res = await read(since);
  if (res.error) return failed('averageRounds', 'season rounds read failed', 'rounds');
  const inWindow = menuAverageOf(res.rounds);
  if (inWindow) return { average: inWindow, scores: menuScoresOf(res.rounds), lastRound: menuLastRoundOf(res.rounds) };
  const all = await read(null);
  if (all.error) return failed('averageRounds', 'rounds read failed', 'rounds');
  const average = menuRecentAverageOf(all.rounds);
  return { average, scores: menuScoresOf(recentCounted(all.rounds)), lastRound: menuLastRoundOf(all.rounds) };
}

/**
 * One player's scoring for a coach's search: the average their page opens on (`playerScoringAverage`, the newest ten 18-hole
 * rounds), the line over those same rounds, and their last round of any kind. Null when they are not active on the team, or a read failed (logged).
 */
export async function loadPlayerFigures(supabase: Client, teamId: string, playerId: string, deps: Pick<SectionMenuDeps, 'rounds'> = SECTION_MENU_DEPS): Promise<ChPlayerFigures | null> {
  const member = await supabase.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('player_id', playerId).eq('status', 'active').limit(1);
  if (member.error) return failed('figuresMember', member.error, 'teams') ?? null;
  if (!member.data?.length) return null;
  const read = await deps.rounds(supabase, [playerId], { surface: SURFACE, since: null });
  if (read.error) return failed('figuresRounds', 'rounds read failed', 'rounds') ?? null;
  const ten = lastTenRounds(read.rounds);
  const { avg, n } = playerScoringAverage(read.rounds);
  return {
    average: avg === null ? null : { value: avg, rounds: n },
    scores: menuScoresOf(ten),
    last: menuLastRoundOf(read.rounds),
  };
}

/** The first day the average reads, YYYY-MM-DD on the team's clock. */
export function averageSince(now: Date, tz: string): string {
  return isoDay(new Date(now.getTime() - MENU_AVERAGE_DAYS * 86_400_000), tz);
}

type ReceiptRow = Pick<RawNotificationRow, 'id' | 'type' | 'title' | 'data' | 'created_at'>;

/** Unread CoachHelm receipts, newest first, less those whose insight the reader can no longer see; null with none. */
export function unreadInsightsOf(rows: readonly ReceiptRow[], visible: ReadonlySet<string>): MenuExtra['unreadInsights'] {
  const live = rows.filter((r) => {
    if (categorizeNotificationRow(r) !== 'coachhelm') return false;
    const insight = insightIdOfReceipt(r.data);
    return !insight || visible.has(insight);
  });
  if (!live.length) return null;
  return { count: live.length, newestTitle: live[0]!.title?.trim() || 'New insight' };
}

/** A failed read: logged, and its field left unread. */
function failed(read: string, error: unknown, area?: string): undefined {
  chLogServer(SURFACE, read, error, area);
  return undefined;
}

async function readInsights(supabase: Client, userId: string): Promise<MenuExtra['unreadInsights']> {
  const res = await supabase
    .from('notifications')
    .select('id, type, title, data, created_at')
    .eq('user_id', userId)
    .is('read_at', null)
    // dispatch.ts tags every CoachHelm row with `data.coachhelm_category`; `dev_plan_assigned` is the untagged fallback
    // (categorizeNotificationRow). `type` is an enum: a LIKE on it fails (42883), so the receipt types are not matched by prefix.
    .or('data->>coachhelm_category.not.is.null,type.eq.dev_plan_assigned')
    .order('created_at', { ascending: false })
    .limit(INSIGHT_SCAN);
  if (res.error) return failed('insights', res.error, 'coachhelm');
  const rows = (res.data ?? []) as ReceiptRow[];
  const ids = [...new Set(rows.map((r) => insightIdOfReceipt(r.data)).filter((id): id is string => !!id))];
  if (!ids.length) return unreadInsightsOf(rows, new Set());
  const visible = await visibleReadIds(supabase, userId, ids);
  if (!visible) return failed('insightVisibility', new Error('the reads these notes are about could not be read'), 'coachhelm');
  return unreadInsightsOf(rows, visible);
}

async function readHubAuthor(supabase: Client, teamId: string, playerId: string): Promise<string | null | undefined> {
  const [stateRes, postRes] = await Promise.all([
    (supabase as unknown as StateQuery).from('golf_player_notification_state').select('last_announcements_seen_at').eq('player_id', playerId).maybeSingle(),
    supabase
      .from('golf_announcements')
      .select('created_by, published_at')
      .eq('team_id', teamId)
      .eq('is_test', false)
      .not('published_at', 'is', null)
      .order('published_at', { ascending: false })
      .limit(1),
  ]);
  if (stateRes.error) return failed('hubSeen', stateRes.error, 'teams');
  if (postRes.error) return failed('hubNewest', postRes.error, 'teams');
  const post = postRes.data?.[0];
  const seen = stateRes.data?.last_announcements_seen_at ?? null;
  if (!post?.created_by || !post.published_at || (seen && post.published_at <= seen)) return null;
  const coach = await supabase.from('golf_coaches').select('full_name').eq('id', post.created_by).limit(1).maybeSingle();
  if (coach.error) return failed('hubAuthor', coach.error, 'teams');
  return coach.data?.full_name?.trim() || null;
}

type StateQuery = {
  from(t: 'golf_player_notification_state'): {
    select(c: string): { eq(c: string, v: string): { maybeSingle(): Promise<{ data: { last_announcements_seen_at: string | null } | null; error: unknown }> } };
  };
};

/** Seams for the tests: every read the loader makes. Live, the loaders named in the header. */
export interface SectionMenuDeps {
  zone: (supabase: Client, teamId: string) => Promise<string>;
  week: typeof loadHomeWeek;
  asks: typeof loadPlayerAsks;
  rounds: typeof loadSeasonRounds;
  insights: typeof readInsights;
  hubAuthor: typeof readHubAuthor;
}

export const SECTION_MENU_DEPS: SectionMenuDeps = {
  zone: (supabase, teamId) => loadTeamZone(supabase, teamId, SURFACE),
  week: loadHomeWeek,
  asks: loadPlayerAsks,
  rounds: loadSeasonRounds,
  insights: readInsights,
  hubAuthor: readHubAuthor,
};

/** A read that throws is a failed read like any other: logged, and `undefined`. */
const settle = <T,>(read: string, p: Promise<T>): Promise<T | undefined> => p.catch((err: unknown) => failed(read, err));

/**
 * Every read the menu needs for the signed-in person, in parallel: two waves at most (the team's zone and the roster first, as
 * the week and the average need them; everything else starts at once).
 */
export async function loadSectionMenuExtra(supabase: Client, team: SectionMenuTeam, now = new Date(), deps: SectionMenuDeps = SECTION_MENU_DEPS): Promise<MenuExtra> {
  const zone = deps.zone(supabase, team.teamId).catch(() => 'America/New_York');

  if (team.role === 'coach') {
    type P = { id: string; first_name: string | null; last_name: string | null };
    const rosterRead = Promise.resolve(
      supabase.from('golf_team_members').select('player:golf_players(id, first_name, last_name)').eq('team_id', team.teamId).eq('status', 'active').limit(1000),
    ).then((res) => {
      if (res.error) {
        failed('roster', res.error, 'teams');
        return null;
      }
      return ((res.data ?? []) as Array<{ player: P | null }>).map((m) => m.player).filter((p): p is P => !!p?.id);
    }, (err: unknown) => (failed('roster', err, 'teams'), null));
    const joinsRead = Promise.resolve(
      supabase.from('golf_team_join_requests').select('id', { count: 'exact', head: true }).eq('team_id', team.teamId).eq('status', 'pending'),
    ).then((res) => (res.error ? (failed('joinRequests', res.error, 'teams'), null) : (res.count ?? 0)), (err: unknown) => (failed('joinRequests', err, 'teams'), null));
    const weekRead = settle(
      'week',
      deps.week(supabase, {
        teamId: team.teamId,
        tz: zone,
        now,
        viewer: 'coach',
        names: rosterRead.then((ps) => new Map((ps ?? []).map((p) => [p.id, fullName(p)]))),
        members: rosterRead.then((ps) => (ps ? new Set(ps.map((p) => p.id)) : null)),
      }),
    );
    const averageRead = settle(
      'average',
      Promise.all([rosterRead, zone]).then(async ([ps, tz]) => {
        if (!ps) return undefined;
        if (!ps.length) return { average: null, scores: [] };
        const ids = ps.map((p) => p.id);
        return averageWithFallback((since) => deps.rounds(supabase, ids, { surface: SURFACE, since }), averageSince(now, tz));
      }),
    );
    const [roster, joins, week, scoring, insights, tz] = await Promise.all([rosterRead, joinsRead, weekRead, averageRead, settle('insights', deps.insights(supabase, team.userId)), zone]);
    return {
      ...unreadWhenNull(weekFields(week, tz, now)),
      ...defined('waits', week && !week.week.error ? coachWaitsOf(joins, week.next) : undefined),
      // One player's last round is not the team's: the coach's tiles don't carry it.
      ...(scoring ? { average: scoring.average, ...(scoring.scores ? { scores: scoring.scores } : {}) } : {}),
      ...defined('unreadInsights', insights),
      ...defined('rosterSize', roster ? roster.length : undefined),
      ...(roster ? { rosterFaces: roster.slice(0, 4).map((p) => ({ id: p.id, name: fullName(p) })) } : {}),
    };
  }

  const weekRead = settle('week', deps.week(supabase, { teamId: team.teamId, tz: zone, now, viewer: 'player', playerId: team.playerId, names: new Map() }));
  const asksRead = settle('asks', deps.asks(supabase, { teamId: team.teamId, playerId: team.playerId, now, today: zone.then((tz) => isoDay(now, tz)), tz: zone }));
  const averageRead = settle(
    'average',
    zone.then(async (tz) => {
      return averageWithFallback((since) => deps.rounds(supabase, [team.playerId], { surface: SURFACE, since }), averageSince(now, tz));
    }),
  );
  const [week, asks, average, author, tz] = await Promise.all([weekRead, asksRead, averageRead, settle('hubAuthor', deps.hubAuthor(supabase, team.teamId, team.playerId)), zone]);
  return {
    ...unreadWhenNull(weekFields(week, tz, now)),
    ...defined('waits', playerWaitsOf(asks ?? null)),
    ...(average ?? {}),
    ...defined('hubNewestAuthor', author),
  };
}

/** Up next and the tails from the week; null when the week (its events) did not load, so the caller leaves both unread. */
function weekFields(week: ChHomeWeek | undefined, tz: string, now: Date): Pick<MenuExtra, 'nextEvent' | 'tails' | 'week'> | null {
  if (!week || week.week.error) return null;
  const tails = menuTailsOf(week, now);
  return { nextEvent: week.next ? menuNextEventOf(week.next, tz) : null, week: menuWeekOf(week, now), ...(tails ? { tails } : {}) };
}

/** A failed read (null) leaves its fields absent: absent is MenuExtra's "not read" ("Calendar couldn't load"). */
function unreadWhenNull<T extends Partial<MenuExtra>>(fields: T | null): Partial<MenuExtra> {
  return fields ?? {};
}

/** `{ [key]: value }`, or nothing when the value was not read, so an unread field is absent rather than `undefined` on the wire. */
function defined<K extends keyof MenuExtra>(key: K, value: MenuExtra[K] | undefined): Partial<MenuExtra> {
  return value === undefined ? {} : ({ [key]: value } as Partial<MenuExtra>);
}
