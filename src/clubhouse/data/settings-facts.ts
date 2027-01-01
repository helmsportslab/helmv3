import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { resolveEngineOwner } from '@/lib/coachhelm/engine-owner';
import { getPlayerSignalSettings } from '@/lib/golf/player-signal-settings';
import { createAdminClient } from '@/lib/supabase/admin';
import { ABSOLUTE_MIN_ROUNDS } from '@/lib/coachhelm/core/mining/pattern-miner';
import { isCountableRound } from '@/lib/golf/round-countable';
import { SIGNAL_CONTROL_RANGES } from '@/lib/coachhelm/constants';
import { chLogServer } from '../lib/track-server';
import { readTeamTerms } from './class-day-read';
import { INBOX_WEEKS, inboxFrom, type ChEventFact, type ChFact, type ChInboxFact, type ChPhoneFact, type ChReminderEventFact, type ChRosterFact, type ChRoundsFact, type ChRunsOn, type ChSettingsFacts, type ChSetUpFact } from '../screens/settings/facts';

/**
 * The facts under Settings' lead cards (screens/settings/facts.ts). Read with the signed-in session, so row level security
 * decides what each person may count. Every read answers on its own: one that fails or throws is logged, and its card says so.
 */
type Supabase = Awaited<ReturnType<typeof createClient>>;

const DAY = 86_400_000;
/** The furthest back Pattern lookback goes, so moving the slider never needs another read. */
const LONGEST_LOOKBACK = SIGNAL_CONTROL_RANGES.patternLookbackDays.max;

async function fact<T>(name: string, area: string, read: () => Promise<T>): Promise<ChFact<T>> {
  try {
    return { value: await read(), error: false };
  } catch (err) {
    chLogServer('settings', `facts.${name}`, err, area);
    return { value: null, error: true };
  }
}

/** A list read's rows, or its error thrown for `fact` to catch. */
function rows<T>(res: { data: T[] | null; error: unknown }): T[] {
  if (res.error) throw res.error;
  return res.data ?? [];
}

type Member = { player_id: string; joined_at: string | null; player: { first_name: string | null; last_name: string | null; is_test?: boolean | null } | null };
const nameOf = (p: Member['player']) => [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim() || 'A player';

async function readMembers(supabase: Supabase, teamId: string): Promise<Member[]> {
  const members = rows(
    await fetchAllRowsResult<Member>(
      (from, to) =>
        supabase
          .from('golf_team_members')
          .select('player_id, joined_at, player:golf_players(first_name, last_name, is_test)')
          .eq('team_id', teamId)
          .eq('status', 'active')
          .order('id', { ascending: true })
          .range(from, to) as never,
      undefined,
      { table: 'golf_team_members', action: 'clubhouse.settings', feature: 'team_info', sport: 'golf' },
    ),
  );
  // A test account is on no count, as on Roster and Calendar.
  return members.filter((m) => m.player?.is_test !== true);
}

function rosterFrom(members: readonly Member[]): ChRosterFact {
  const dated = members.filter((m): m is Member & { joined_at: string } => !!m.joined_at).sort((a, b) => b.joined_at.localeCompare(a.joined_at));
  return { players: members.length, latest: dated[0] ? { name: nameOf(dated[0].player), at: dated[0].joined_at } : null };
}

/**
 * Whose numbers CoachHelm uses for this team, when they aren't this coach's own. Asked the engine's own way (`resolveEngineOwner`,
 * `getPlayerSignalSettings`): it reads one coach's row for the whole team, which row level security keeps from the others, so
 * only the round minimum and the lookback come back, never the row.
 */
async function readRunsOn(supabase: Supabase, members: readonly Member[], coachId: string | null): Promise<ChRunsOn | null> {
  const first = members[0]?.player_id;
  if (!first || !coachId) return null;
  const owner = await resolveEngineOwner(createAdminClient(), first);
  if (!('coachId' in owner) || owner.coachId === coachId) return null;
  const [settings, coach] = await Promise.all([getPlayerSignalSettings(first), supabase.from('golf_coaches').select('full_name').eq('id', owner.coachId).maybeSingle()]);
  // Without the name the line still says whose kind of numbers run: another coach's.
  if (coach.error) chLogServer('settings', 'runsOn', coach.error);
  return { name: coach.data?.full_name?.trim() || null, minRounds: settings.minRoundsForSignal, lookbackDays: settings.patternLookbackDays };
}

async function readRounds(supabase: Supabase, members: readonly Member[], now: number, coachId: string | null): Promise<ChRoundsFact> {
  const today = Date.parse(new Date(now).toISOString().slice(0, 10));
  const since = new Date(today - LONGEST_LOOKBACK * DAY).toISOString().slice(0, 10);
  type Row = Parameters<typeof isCountableRound>[0] & { player_id: string; round_date: string };
  const [runsOn, pages] = await Promise.all([
    readRunsOn(supabase, members, coachId),
    Promise.all(
    chunkIds(members.map((m) => m.player_id)).map((ids) =>
      fetchAllRowsResult<Row>(
        (from, to) =>
          // The engine's own columns and filters (`roundsProgress`), for the whole roster in one read.
          supabase
            .from('golf_rounds')
            .select('id, player_id, round_date, total_score, front_nine, back_nine, holes_played, total_putts')
            .in('player_id', ids)
            .eq('is_test', false)
            .eq('status', 'completed')
            .gte('round_date', since)
            .order('id', { ascending: true })
            .range(from, to) as never,
        undefined,
        { table: 'golf_rounds', action: 'clubhouse.settings', feature: 'coachhelm_ai_engine', sport: 'golf' },
      ),
    ),
    ),
  ]);
  const days = new Map<string, number[]>(members.map((m) => [m.player_id, []]));
  for (const r of pages.flatMap((p) => rows(p))) {
    if (isCountableRound(r)) days.get(r.player_id)?.push(Math.max(0, Math.round((today - Date.parse(r.round_date.slice(0, 10))) / DAY)));
  }
  return { engineMin: ABSOLUTE_MIN_ROUNDS, runsOn, players: members.map((m) => ({ id: m.player_id, name: nameOf(m.player), days: days.get(m.player_id)!.sort((a, b) => a - b) })) };
}

type EventRow = { id: string; title: string; start_time: string; all_day: boolean | null };

/** The team's next event; `asks` keeps only the ones the reminder job acts on (api/cron/event-reminders `loadWindow`). */
async function readNextEvent(supabase: Supabase, teamId: string, now: number, asks: boolean): Promise<ChEventFact | null> {
  let q = supabase
    .from('golf_events')
    .select('id, title, start_time, all_day')
    .eq('team_id', teamId)
    .gt('start_time', new Date(now).toISOString())
    .is('cancelled_at', null)
    .neq('status', 'cancelled')
    // A class is one player's own, never a team event.
    .neq('event_type', CLASS_EVENT_TYPE);
  if (asks) q = q.eq('requires_rsvp', true);
  const row = (rows(await q.order('start_time', { ascending: true }).limit(1)) as EventRow[])[0];
  return row ? { id: row.id, title: row.title, start: row.start_time, allDay: !!row.all_day } : null;
}

async function readReminderEvent(supabase: Supabase, teamId: string, now: number, members: Promise<Member[]>): Promise<ChReminderEventFact | null> {
  const event = await readNextEvent(supabase, teamId, now, true);
  if (!event) return null;
  const [invited, active] = await Promise.all([
    fetchAllRowsResult<{ player_id: string; status: string | null }>(
      (from, to) => supabase.from('golf_event_attendance').select('player_id, status').eq('event_id', event.id).order('id', { ascending: true }).range(from, to),
      undefined,
      { table: 'golf_event_attendance', action: 'clubhouse.settings', feature: 'calendar_events', sport: 'golf' },
    ),
    members,
  ]);
  const on = new Set(active.map((m) => m.player_id));
  const reach = rows(invited).filter((a) => a.status !== 'declined' && on.has(a.player_id));
  return { ...event, reminded: reach.length, waiting: reach.filter((a) => !a.status || a.status === 'pending').length };
}

async function readInbox(supabase: Supabase, userId: string, now: number): Promise<ChInboxFact> {
  const since = new Date(now - INBOX_WEEKS * 7 * DAY).toISOString();
  const ctx = { action: 'clubhouse.settings', feature: 'notifications', sport: 'golf' } as const;
  const [a, b] = await Promise.all([
    fetchAllRowsResult(
      (from, to) => supabase.from('notifications').select('type, data, created_at').eq('user_id', userId).gte('created_at', since).order('id', { ascending: true }).range(from, to),
      undefined,
      { table: 'notifications', ...ctx },
    ),
    fetchAllRowsResult(
      (from, to) => supabase.from('golf_calendar_notifications').select('notification_type, created_at').eq('user_id', userId).gte('created_at', since).order('id', { ascending: true }).range(from, to),
      undefined,
      { table: 'golf_calendar_notifications', ...ctx },
    ),
  ]);
  return inboxFrom([...rows(a), ...rows(b)], now);
}

const PLATFORM: Record<string, string> = { ios: 'iPhone', android: 'Android phone' };

async function readPhones(supabase: Supabase, userId: string): Promise<ChPhoneFact[]> {
  const found = rows(await supabase.from('device_tokens').select('id, device_name, platform, last_push_at').eq('user_id', userId).eq('active', true).order('last_push_at', { ascending: false, nullsFirst: false }).limit(50));
  return found.map((d) => ({ id: d.id, name: d.device_name?.trim() || PLATFORM[d.platform] || 'Phone', lastPushAt: d.last_push_at }));
}

async function readSetUp(supabase: Supabase, teamId: string, now: number): Promise<ChSetUpFact> {
  const today = new Date(now).toISOString().slice(0, 10);
  const [terms, course] = await Promise.all([readTeamTerms(supabase, teamId), fromUntyped(supabase, 'golf_team_settings').select('course_latitude').eq('team_id', teamId).maybeSingle()]);
  if (terms.kind === 'error') throw terms.error;
  if (course.error) throw course.error;
  return { term: terms.kind === 'ok' && terms.value.some((t) => t.examsEnd >= today), course: (course.data as { course_latitude: number | null } | null)?.course_latitude != null };
}

/** `user`: the sign-in record the page already reads, awaited here rather than asked for twice. */
export async function loadSettingsFacts(
  supabase: Supabase,
  who: { role: 'coach' | 'player'; userId: string; coachId: string | null; teamId: string | null },
  user: Promise<{ data: { user: { created_at?: string; email_confirmed_at?: string | null; last_sign_in_at?: string | null } | null } }>,
): Promise<ChSettingsFacts> {
  const now = Date.now();
  const { teamId, userId } = who;
  const coachTeam = who.role === 'coach' ? teamId : null;
  const members = coachTeam ? readMembers(supabase, coachTeam) : null;
  // Heard now, and again in each fact that waits on it.
  members?.catch(() => {});
  const [u, phones, inbox, next, roster, reminder, rounds, setUp] = await Promise.all([
    user.catch(() => null),
    fact('phones', 'notifications', () => readPhones(supabase, userId)),
    fact('inbox', 'notifications', () => readInbox(supabase, userId, now)),
    teamId ? fact('nextEvent', 'calendar_events', () => readNextEvent(supabase, teamId, now, false)) : null,
    members ? fact('roster', 'teams', async () => rosterFrom(await members)) : undefined,
    members ? fact('reminder', 'calendar_events', () => readReminderEvent(supabase, coachTeam!, now, members)) : undefined,
    members ? fact('rounds', 'coachhelm_ai', async () => readRounds(supabase, await members, now, who.coachId)) : undefined,
    coachTeam ? fact('setUp', 'teams', () => readSetUp(supabase, coachTeam, now)) : undefined,
  ]);
  const signedIn = u?.data.user ?? null;
  return {
    at: now,
    account: signedIn ? { since: signedIn.created_at ?? null, confirmed: !!signedIn.email_confirmed_at, lastSignIn: signedIn.last_sign_in_at ?? null } : null,
    phones,
    inbox,
    next,
    ...(roster && { roster }),
    ...(reminder && { reminder }),
    ...(rounds && { rounds }),
    ...(setUp && { setUp }),
  };
}
