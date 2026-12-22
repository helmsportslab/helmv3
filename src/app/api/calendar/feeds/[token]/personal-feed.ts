import type { createAdminClient } from '@/lib/supabase/admin';
import { expandBusyDates } from '@/clubhouse/screens/calendar/model';
import { CLASS_EVENT_TYPE, classTag, stripClassTag } from '@/lib/calendar/class-events';
import { isMeetingEvent } from '@/lib/calendar/meeting-visibility';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { zonedWallTimeToInstant } from '@/lib/golf/message-polls';
import { parseRecurrenceRule } from '@/lib/golf/recurrence';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';

/**
 * What a "My schedule" link holds (CAL-C01). The link is saved with no team, so it is read from its owner's own place on
 * a team today, the way the calendar page reads it:
 *  - a player: the team's events, less any whose invite list leaves them out and any meeting they are not in, plus their
 *    own classes. Never a teammate's class.
 *  - a coach: the events they run and their own blocked time.
 * Someone on no team gets no events. The admin client bypasses RLS, so every read here is scoped by the owner's own id or
 * team, and a failed read throws: a calendar app that was sent a shorter calendar would delete the missing events.
 */

type Admin = ReturnType<typeof createAdminClient>;

export interface PersonalFeedEvent {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  event_type: string | null;
  start_time: string;
  end_time: string | null;
  all_day: boolean | null;
  status: string | null;
  created_at?: string | null;
  change?: unknown;
}

export interface PersonalFeedWindow {
  /** ISO instants: the first and last event start the feed carries. */
  start: string;
  end: string;
}

const EVENT_COLUMNS = 'id, title, description, location, event_type, start_time, end_time, all_day, status, created_at, change:metadata->change';

type Answer<T> = { data: T; error: { message: string } | null };

function must<T>(what: string, { data, error }: Answer<T>): NonNullable<T> | null {
  if (error) throw new Error(`Personal calendar feed: ${what} read failed: ${error.message}`);
  return data ?? null;
}

export async function loadPersonalFeed(supabase: Admin, userId: string, window: PersonalFeedWindow): Promise<{ events: PersonalFeedEvent[]; timezone: string }> {
  const [coachRes, playerRes] = await Promise.all([
    supabase.from('golf_coaches').select('id').eq('user_id', userId).maybeSingle(),
    supabase.from('golf_players').select('id').eq('user_id', userId).maybeSingle(),
  ]);
  const coachId = must('coach', coachRes)?.id ?? null;
  const playerId = must('player', playerRes)?.id ?? null;

  const [coachTeams, playerTeams] = await Promise.all([
    coachId ? supabase.from('golf_team_coach_staff').select('team_id').eq('coach_id', coachId).order('team_id') : null,
    playerId ? supabase.from('golf_team_members').select('team_id, joined_at').eq('player_id', playerId).eq('status', 'active').order('team_id') : null,
  ]);
  const ids = (rows: { team_id: string | null }[] | null) => [...new Set((rows ?? []).flatMap((r) => (r.team_id ? [r.team_id] : [])))];
  const coached = coachTeams ? ids(must('coaching staff', coachTeams)) : [];
  const memberships = playerTeams ? (must('team member', playerTeams) ?? []) : [];
  const playsOn = ids(memberships);
  const joinedAt = new Map(memberships.map((m) => [m.team_id, m.joined_at]));
  const firstTeam = coached[0] ?? playsOn[0];
  if (!firstTeam) return { events: [], timezone: getValidTimezone(null) };

  const settings = must('team settings', await supabase.from('golf_team_settings').select('timezone').eq('team_id', firstTeam).maybeSingle());
  const timezone = getValidTimezone(settings?.timezone);

  const parts = await Promise.all([
    coachId && coached.length ? eventsRunBy(supabase, coachId, coached, window) : [],
    coachId && coached.length ? busyTimeOf(supabase, coachId, window, timezone) : [],
    playerId && playsOn.length ? eventsForPlayer(supabase, playerId, joinedAt, window) : [],
    playerId && playsOn.length ? classesOf(supabase, playerId, playsOn, window) : [],
  ]);
  const events = [...new Map(parts.flat().map((e) => [e.id, e])).values()];
  return { events, timezone };
}

async function eventsRunBy(supabase: Admin, coachId: string, teamIds: string[], window: PersonalFeedWindow): Promise<PersonalFeedEvent[]> {
  const res = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_events')
      .select(EVENT_COLUMNS)
      .in('team_id', teamIds)
      .eq('created_by', coachId)
      .neq('event_type', CLASS_EVENT_TYPE)
      .gte('start_time', window.start)
      .lte('start_time', window.end)
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return must('events', res) ?? [];
}

async function eventsForPlayer(supabase: Admin, playerId: string, joinedAt: Map<string, string | null>, window: PersonalFeedWindow): Promise<PersonalFeedEvent[]> {
  const res = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_events')
      .select(`${EVENT_COLUMNS}, team_id`)
      .in('team_id', [...joinedAt.keys()])
      .neq('event_type', CLASS_EVENT_TYPE)
      .gte('start_time', window.start)
      .lte('start_time', window.end)
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  const events = must('events', res) ?? [];

  // Who the coach invited (`notified_at`), and which rows are this player's own.
  const hasList = new Set<string>();
  const mine = new Set<string>();
  for (const chunk of chunkIds(events.map((e) => e.id))) {
    const rows = await fetchAllRowsResult((from, to) =>
      supabase.from('golf_event_attendance').select('id, event_id, player_id, notified_at').in('event_id', chunk).order('id', { ascending: true }).range(from, to),
    );
    for (const a of must('invite', rows) ?? []) {
      if (a.notified_at) hasList.add(a.event_id);
      if (a.player_id === playerId) mine.add(a.event_id);
    }
  }
  // Inviting everyone writes a list too, so someone who joined after the event was made isn't on it and still goes. Only a
  // player who was already on the team was left off (the calendar page's `notInvited`).
  const leftOff = (e: { id: string; team_id: string | null; created_at: string | null }) => {
    const joined = e.team_id ? joinedAt.get(e.team_id) : null;
    return hasList.has(e.id) && !!joined && !!e.created_at && Date.parse(joined) <= Date.parse(e.created_at);
  };
  return events.filter((e) => mine.has(e.id) || (!isMeetingEvent(e) && !leftOff(e)));
}

async function classesOf(supabase: Admin, playerId: string, teamIds: string[], window: PersonalFeedWindow): Promise<PersonalFeedEvent[]> {
  const classes = must('classes', await supabase.from('golf_player_classes').select('id').eq('player_id', playerId)) ?? [];
  const perClass = await Promise.all(
    classes.map(async ({ id }) => {
      const res = await fetchAllRowsResult((from, to) =>
        supabase
          .from('golf_events')
          .select(EVENT_COLUMNS)
          .in('team_id', teamIds)
          .eq('event_type', CLASS_EVENT_TYPE)
          .like('description', `%${classTag(id)}%`)
          .gte('start_time', window.start)
          .lte('start_time', window.end)
          .order('start_time', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
      return (must('class meetings', res) ?? []).map((e) => ({ ...e, description: stripClassTag(e.description) }));
    }),
  );
  return perClass.flat();
}

async function busyTimeOf(supabase: Admin, coachId: string, window: PersonalFeedWindow, timezone: string): Promise<PersonalFeedEvent[]> {
  const res = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_coach_blocked_time')
      .select('id, title, reason, description, start_date, end_date, start_time, end_time, all_day, recurrence_rule')
      .eq('coach_id', coachId)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const [from, to] = [window.start.slice(0, 10), window.end.slice(0, 10)];
  return (must('blocked time', res) ?? []).flatMap((b) => {
    const rule = readRule(b.recurrence_rule);
    return expandBusyDates(b, rule, from, to).map((date) => {
      const start = b.all_day || !b.start_time ? null : zonedWallTimeToInstant(date, b.start_time.slice(0, 5), timezone);
      const end = b.all_day || !b.end_time ? null : zonedWallTimeToInstant(date, b.end_time.slice(0, 5), timezone);
      // No usable times reads as the whole day, as the calendar page draws it.
      const timed = start && end && end.at > start.at;
      return {
        id: `busy-${b.id}-${date}`,
        title: b.title?.trim() || b.reason?.trim() || 'Busy',
        description: b.description,
        location: null,
        event_type: null,
        start_time: timed ? start.at : `${date}T00:00:00Z`,
        end_time: timed ? end.at : null,
        all_day: !timed,
        status: 'confirmed',
      };
    });
  });
}

/** A stored rule the parser can't read: the block is sent on its own dates only. */
function readRule(rule: string | null): ReturnType<typeof parseRecurrenceRule> {
  try {
    return parseRecurrenceRule(rule);
  } catch {
    return null;
  }
}
