/**
 * RSVP Management Utilities
 *
 * Handles event invitations, RSVP tracking, and notifications
 * for the GolfHelm calendar system
 */

import { repliesCloseAt } from '@/lib/calendar/reply-lock';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GolfCoach, GolfEvent, GolfEventAttendance, GolfPlayer } from '@/lib/types/golf';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireWriteSuccess } from './write-integrity';
import { resolveTeamTimeZone } from './availability';
import { formatNoticeWhen } from './timezone';
import { activeRosterPlayerIds, onRoster } from './active-roster';
import { coachUserIdsOf } from '@/lib/golf/coachless-teams';
import { profilesById, readGolfPlayerProfiles } from '@/lib/golf/player-profiles';

// ============================================================================
// TYPES
// ============================================================================

export type RSVPStatus = 'pending' | 'accepted' | 'declined' | 'tentative';

export interface RSVPSummary {
  total: number;
  accepted: number;
  declined: number;
  tentative: number;
  pending: number;
  attendees: Array<{
    playerId: string;
    playerName: string;
    avatarUrl: string | null;
    status: RSVPStatus;
    respondedAt: string | null;
  }>;
}

export interface EventInvitation {
  eventId: string;
  eventTitle: string;
  eventType: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  location: string | null;
  description: string | null;
  requiresRsvp: boolean;
  rsvpDeadline: string | null;
  createdBy: string | null;
  status: RSVPStatus;
}

type AttendanceWithPlayer = GolfEventAttendance & {
  player: Pick<GolfPlayer, 'id' | 'first_name' | 'last_name' | 'avatar_url'> | null;
};

type AttendanceWithUser = {
  player: Pick<GolfPlayer, 'user_id'> | Array<Pick<GolfPlayer, 'user_id'>> | null;
};

type AttendanceWithEvent = Pick<GolfEventAttendance, 'status' | 'rsvp_at'> & {
  event: GolfEvent | GolfEvent[] | null;
};

type EventWithCreator = GolfEvent & {
  creator: Pick<GolfCoach, 'user_id'> | null;
};

type EventDateInput = Pick<GolfEvent, 'start_time' | 'all_day'>;
type MaybeArray<T> = T | T[] | null | undefined;

function firstOrNull<T>(value: MaybeArray<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

// ============================================================================
// RSVP SUMMARY
// ============================================================================

/**
 * Get RSVP summary for an event
 * Shows attendance status breakdown and attendee list
 */
async function getEventRSVPSummary(
  eventId: string,
  supabase: SupabaseClient
): Promise<RSVPSummary> {
  const { data: attendances, error } = await supabase
    .from('golf_event_attendance')
    .select('*')
    .eq('event_id', eventId);

  // A failed read is not an empty roster: it used to come back as zero invitees, so the event's People section said
  // "No one invited yet" instead of offering a retry.
  if (error) {
    throw new Error(`Could not load the event's attendance: ${error.message}`);
  }

  // Names and avatars through golf_player_profiles: a player may no longer
  // read a teammate's golf_players row (security review S4). A failed read is
  // an error, not a list of "Unknown" attendees: the profile embed used to be
  // part of the checked attendance query above, so it failed the same way.
  const rows = (attendances || []) as GolfEventAttendance[];
  const profiles = await readGolfPlayerProfiles(supabase, { playerIds: rows.map((a) => a.player_id) });
  if (profiles.error) {
    throw new Error(`Could not load the event's attendees: ${profiles.error.message}`);
  }
  const profileById = profilesById(profiles.data ?? []);
  const attendanceRows: AttendanceWithPlayer[] = rows.map((a) => {
    const p = profileById.get(a.player_id);
    return { ...a, player: p ? { id: p.id, first_name: p.first_name, last_name: p.last_name, avatar_url: p.avatar_url } : null } as AttendanceWithPlayer;
  });
  const attendees = attendanceRows.map(attendance => {
    const firstName = attendance.player?.first_name ?? '';
    const lastName = attendance.player?.last_name ?? '';
    const fullName = `${firstName} ${lastName}`.trim();

    return {
      playerId: attendance.player_id,
      playerName: fullName || 'Unknown',
      avatarUrl: attendance.player?.avatar_url || null,
      status: (attendance.status ?? 'pending') as RSVPStatus,
      respondedAt: attendance.rsvp_at,
    };
  });

  return {
    total: attendees.length,
    accepted: attendees.filter(a => a.status === 'accepted').length,
    declined: attendees.filter(a => a.status === 'declined').length,
    tentative: attendees.filter(a => a.status === 'tentative').length,
    pending: attendees.filter(a => a.status === 'pending').length,
    attendees,
  };
}

/**
 * Get RSVP summary with percentage calculations
 * Useful for displaying attendance rates
 */
export async function getEventRSVPStats(
  eventId: string,
  supabase: SupabaseClient
): Promise<{
  summary: RSVPSummary;
  acceptanceRate: number;
  responseRate: number;
}> {
  const summary = await getEventRSVPSummary(eventId, supabase);

  const responseRate = summary.total > 0
    ? ((summary.total - summary.pending) / summary.total) * 100
    : 0;

  const acceptanceRate = summary.total > 0
    ? (summary.accepted / summary.total) * 100
    : 0;

  return {
    summary,
    acceptanceRate: Math.round(acceptanceRate),
    responseRate: Math.round(responseRate),
  };
}

// ============================================================================
// INVITATIONS
// ============================================================================

/**
 * Send invitations to players for an event
 * Creates attendance records and notifications
 */
export async function sendEventInvitations(
  eventId: string,
  playerIds: string[],
  supabase: SupabaseClient,
  /**
   * `deferNotices`: hand the Bell rows to the caller (its `after()`), so a publish answers once attendance is written
   * (F-0029). Attendance stays inline: its failure is what the caller reports as invitations not sent.
   */
  opts: {
    deferNotices?: (task: () => Promise<void>) => void;
    /**
     * The caller writes the invitation's Bell rows itself (createGolfEvent's fan-out, `fanOutEventInvitation`), so this
     * writes attendance only. Two writers raced to the same `event_invitation` key with different copy and links, and
     * whichever landed first stuck (calendar audit F19).
     */
    skipNotices?: boolean;
  } = {},
): Promise<void> {
  if (playerIds.length === 0) return;

  // Get event details
  const { data: event, error: eventError } = await supabase
    .from('golf_events')
    .select('*')
    .eq('id', eventId)
    .single();

  // A failed read is not "no such event". Throwing on both is right — nobody
  // should be invited to an event we could not confirm — but the caller and
  // the log deserve to know which one happened.
  if (eventError && eventError.code !== 'PGRST116') {
    throw new Error(`Could not load the event to send invitations: ${eventError.message}`);
  }
  if (!event) throw new Error('Event not found');

  // ONLY PLAYERS ON THE EVENT'S OWN TEAM MAY BE INVITED.
  //
  // `playerIds` arrived from the caller and was used as-is. Nothing checked it
  // against `event.team_id`, so a program head staffed on both squads — the
  // Shenandoah case exactly — could attach the men's roster to a women's
  // event. RLS does not catch it either: `golf_event_attendance` is gated on
  // the coach's relationship to the EVENT, and that coach really does staff
  // both teams, so the insert is permitted.
  //
  // The result is a men's player holding an RSVP for a women's event, counted
  // in its attendance totals, and notified about a trip they are not on.
  const { data: roster, error: rosterError } = await supabase
    .from('golf_team_members')
    .select('player_id')
    .eq('team_id', event.team_id)
    .eq('status', 'active');

  if (rosterError) {
    // Cannot establish who belongs, so invite nobody. Silently inviting the
    // requested list is how the wrong squad gets attached in the first place.
    throw new Error(`Could not verify the event's roster before inviting: ${rosterError.message}`);
  }

  const onTeam = new Set((roster ?? []).map((row) => row.player_id));
  const eligibleIds = playerIds.filter((id) => onTeam.has(id));
  const rejected = playerIds.filter((id) => !onTeam.has(id));

  if (rejected.length > 0) {
    console.warn(
      `[rsvp] refused to invite ${rejected.length} player(s) who are not active members of event ${eventId}'s team (${event.team_id})`,
    );
  }

  if (eligibleIds.length === 0) return;

  // Get player details (including user_id for notifications)
  const { data: players, error: playersError } = await supabase
    .from('golf_players')
    .select('id, user_id, first_name, last_name')
    .in('id', eligibleIds);

  // A failed read here returned silently, so the coach was told the event was
  // created and nobody was invited to it.
  if (playersError) {
    throw new Error(`Could not load players to invite: ${playersError.message}`);
  }

  if (!players || players.length === 0) return;

  // Create attendance records (pending status)
  const attendanceRecords = players.map(player => ({
    event_id: eventId,
    player_id: player.id,
    status: 'pending' as RSVPStatus,
    notified_at: new Date().toISOString(),
  }));

  // 2026-05-17: closes audit Finding 4 (same fix as updateRSVP).
  const inviteResult = await supabase
    .from('golf_event_attendance')
    .upsert(attendanceRecords, { onConflict: 'event_id,player_id' })
    .select('id');
  requireWriteSuccess(inviteResult, 'sendEventInvitations');

  // Owner, 2026-10-08: RSVPs are off unless the coach turns them on, and players get no notification for an event
  // that doesn't ask for replies. The attendance rows above still record who is on the event.
  if (!event.requires_rsvp || opts.skipNotices) return;

  // The notices say the time in the team's zone (F-0001); the zone read goes with them, after the response when deferred (F-0029).
  const notices = async () => {
    const timeZone = await resolveTeamTimeZone([event.team_id], supabase, 'rsvp.sendEventInvitations');
    await writeEventInvitationNotices({
      eventId,
      userIds: players.map((p) => p.user_id).filter((id): id is string => Boolean(id)),
      title: `You're invited: ${event.title}`,
      message: `${formatEventDate(event, timeZone)} ${event.location ? `at ${event.location}` : ''}`.trim(),
    });
  };
  if (opts.deferNotices) opts.deferNotices(notices);
  else await notices();
}

/**
 * The Bell rows of an invitation (`golf_calendar_notifications`, `event_invitation`), and nothing else: it never
 * touches attendance. It is the one writer of that row (calendar audit F19): sendEventInvitations, the create fan-out
 * (`fanOutEventInvitation`), a series create and a tournament made from the calendar all write through it, and each
 * create path calls it once. Resolves with the write's error message, or null; it never throws. sendEventInvitations writes its rows through it; P-5's tournament made from the calendar calls it
 * on its own, so a converted R1 keeps every player's reply (sendEventInvitations would upsert them back to pending).
 *
 * Without `refresh` an existing row is left as it is (ignoreDuplicates, today's behaviour). With `refresh: true` the
 * row for this event and person is replaced with the new copy and marked unread, so a convert's R1 reads as the
 * tournament.
 */
export async function writeEventInvitationNotices(input: {
  eventId: string;
  userIds: string[];
  title: string;
  message: string;
  refresh?: boolean;
}): Promise<{ error: string | null }> {
  const notifications = input.userIds.map((userId) => ({
    user_id: userId,
    event_id: input.eventId,
    notification_type: 'event_invitation',
    title: input.title,
    message: input.message,
    action_url: `/golf/dashboard/calendar?event=${input.eventId}`,
    ...(input.refresh ? { read_at: null, created_at: new Date().toISOString() } : {}),
  }));
  if (notifications.length === 0) return { error: null };
  // Use admin client to bypass RLS — inserting notifications for other users
  const adminClient = createAdminClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: notifError } = await (adminClient as any)
    .from('golf_calendar_notifications')
    .upsert(notifications, { onConflict: 'event_id,user_id,notification_type', ignoreDuplicates: !input.refresh });

  if (notifError) {
    console.error('[sendEventInvitations] Failed to insert notifications:', notifError.message);
    return { error: notifError.message };
  }
  return { error: null };
}

/**
 * The part of an event a player reads in a notice that its start and end do not already carry: a short hash of the title,
 * place, type and all-day flag. A location-only or title-only edit then gets its own notice instead of being swallowed
 * by the key of an earlier notice at the same time (audit F9).
 */
function visibleFieldsKey(event: { title?: string | null; location?: string | null; event_type?: string | null; all_day?: boolean | null }): string {
  return createHash('sha1')
    .update(JSON.stringify([event.title ?? '', event.location ?? '', event.event_type ?? '', event.all_day === true]))
    .digest('hex')
    .slice(0, 12);
}

/**
 * The key for a change notice (calendar-08). The same change saved twice keeps one key, so a double tap stays one
 * notice. A move back to a time and place the event had before is a new change: when the newest notice says something
 * else, the key counts how often this one was sent, so it is not dropped as a repeat.
 */
async function updateNoticeType(admin: ReturnType<typeof createAdminClient>, eventId: string, content: string): Promise<string> {
  const { data, error } = await admin
    .from('golf_calendar_notifications')
    .select('notification_type, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) {
    console.error('[updateNoticeType] Failed to read earlier notices:', error.message);
    return content;
  }
  const again = `${content}|again:`;
  const says = (type: string) => type === content || type.startsWith(again);
  const sent = (data ?? []).filter((row) => row.notification_type.startsWith('event_updated:'));
  const newest = sent.reduce<(typeof sent)[number] | null>((best, row) => (!best || (row.created_at ?? '') >= (best.created_at ?? '') ? row : best), null);
  if (newest && says(newest.notification_type)) return newest.notification_type;
  const times = new Set(sent.map((row) => row.notification_type).filter(says)).size;
  return times === 0 ? content : `${again}${times}`;
}

/**
 * Update invitations when event details change
 * Notifies attendees of the update
 */
export async function notifyEventUpdate(
  eventId: string,
  supabase: SupabaseClient,
  changes?: string
): Promise<void> {
  // Get event details
  const { data: event } = await supabase
    .from('golf_events')
    .select('*')
    .eq('id', eventId)
    .single();

  if (!event) return;
  // Owner, 2026-10-08: RSVPs are off unless the coach turns them on, and players get no notification for an event
  // that doesn't ask for replies.
  if (!event.requires_rsvp) return;

  // Get all attendees
  const { data: attendances } = await supabase
    .from('golf_event_attendance')
    .select('player_id, player:golf_players(user_id)')
    .eq('event_id', eventId);

  if (!attendances || attendances.length === 0) return;

  // Create update notifications. Only players still on the active roster: an attendance row outlives the player's
  // place on the team (calendar audit F6).
  const roster = await activeRosterPlayerIds(supabase, event.team_id);
  const attendanceRows = onRoster(attendances as unknown as Array<AttendanceWithUser & { player_id?: string | null }>, roster);
  const userIds = attendanceRows
    .map(attendance => firstOrNull(attendance.player)?.user_id)
    .filter((userId): userId is string => Boolean(userId));

  if (userIds.length === 0) return;

  // Idempotency key is CONTENT-BEARING (audit finding #18). The unique index
  // is (event_id, user_id, notification_type); a constant 'event_updated'
  // type with ignoreDuplicates meant the FIRST update notification blocked
  // every later one — a 2nd+ reschedule never notified and the surviving row
  // showed the superseded time. Folding the event's CURRENT timing into the
  // type means each distinct reschedule inserts exactly one fresh row
  // (repeat saves of the same time still dedupe) with no delete-then-reinsert. `updateNoticeType` handles a move back
  // to a time the event had before.
  const timingKey = `${event.start_time ?? 'tbd'}|${event.end_time ?? ''}|${visibleFieldsKey(event)}`;
  const timeZone = changes ? null : await resolveTeamTimeZone([event.team_id], supabase, 'rsvp.notifyEventUpdate');

  // Use admin client to bypass RLS — reading and inserting notifications for other users
  const adminClient = createAdminClient();
  const notificationType = await updateNoticeType(adminClient, eventId, `event_updated:${timingKey}`);
  const createdAt = new Date().toISOString();
  const notifications = userIds.map(userId => ({
    user_id: userId,
    event_id: eventId,
    notification_type: notificationType,
    created_at: createdAt,
    title: `Event updated: ${event.title}`,
    message: changes || `${formatEventDate(event, timeZone)} ${event.location ? `at ${event.location}` : ''}`.trim(),
    action_url: `/golf/dashboard/calendar?event=${eventId}`,
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: notifError } = await (adminClient as any)
    .from('golf_calendar_notifications')
    .upsert(notifications, { onConflict: 'event_id,user_id,notification_type', ignoreDuplicates: true });

  if (notifError) {
    console.error('[notifyEventUpdate] Failed to insert notifications:', notifError.message);
  }
}

/**
 * P-4: one Bell row per player for an edit that touched several occurrences of a series ("this and following"), instead
 * of one per occurrence. Players are everyone invited to any touched occurrence that asks for replies (the same rule as
 * notifyEventUpdate). Keyed on the series and its first touched start, so a repeat of the same move dedupes and a new
 * one inserts fresh. The key stays under 'event_updated:' because golf_calendar_notifications_notification_type_check
 * only admits the listed types, 'rsvp_response:%' and 'event_updated:%'. P-14 owns the wording and the push.
 * Throws when the insert fails, so the caller's allSettled logs it instead of the players silently hearing nothing.
 */
export async function notifyEventSeriesUpdate(rootId: string, eventIds: string[], supabase: SupabaseClient, now: number = Date.now()): Promise<void> {
  if (eventIds.length === 0) return;
  const { data: events, error: eventsError } = await supabase
    .from('golf_events')
    .select('id, team_id, title, start_time, end_time, all_day, location, event_type, requires_rsvp')
    .in('id', eventIds)
    .order('start_time', { ascending: true });
  if (eventsError) {
    console.error('[notifyEventSeriesUpdate] Failed to read events:', eventsError.message);
    return;
  }
  const asking = (events ?? []).filter((e) => e.requires_rsvp);
  // The notice speaks of, and links to, the first touched occurrence that has not happened yet: a series edited from
  // its start usually has a first occurrence weeks in the past, and a link to that opens a practice that is over.
  const futureIndex = asking.findIndex((e) => e.start_time && Date.parse(e.start_time) > now);
  const targetIndex = futureIndex === -1 ? asking.length - 1 : futureIndex;
  const first = asking[targetIndex];
  if (!first) return;

  const { data: attendances, error: attendanceError } = await supabase
    .from('golf_event_attendance')
    .select('player_id, player:golf_players(user_id)')
    .in('event_id', asking.map((e) => e.id));
  if (attendanceError) {
    console.error('[notifyEventSeriesUpdate] Failed to read attendance:', attendanceError.message);
    return;
  }
  // Only players still on the active roster (calendar audit F6).
  const roster = await activeRosterPlayerIds(supabase, first.team_id);
  const userIds = [
    ...new Set(
      onRoster((attendances || []) as unknown as Array<AttendanceWithUser & { player_id?: string | null }>, roster)
        .map((a) => firstOrNull(a.player)?.user_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (userIds.length === 0) return;

  const later = asking.length - 1 - targetIndex;
  const timeZone = await resolveTeamTimeZone(first.team_id ? [first.team_id] : [], supabase, 'rsvp.notifyEventSeriesUpdate');
  const adminClient = createAdminClient();
  const notificationType = await updateNoticeType(
    adminClient,
    first.id,
    `event_updated:series:${rootId}:${first.start_time ?? 'tbd'}|${visibleFieldsKey(first)}`,
  );
  const createdAt = new Date().toISOString();
  const notifications = userIds.map((userId) => ({
    user_id: userId,
    event_id: first.id,
    notification_type: notificationType,
    created_at: createdAt,
    title: `Event updated: ${first.title}`,
    message: `${formatEventDate(first, timeZone)}${later > 0 ? ` and ${later} later` : ''}`,
    action_url: `/golf/dashboard/calendar?event=${first.id}`,
  }));
  const { error } = await adminClient
    .from('golf_calendar_notifications')
    .upsert(notifications, { onConflict: 'event_id,user_id,notification_type', ignoreDuplicates: true });
  if (error) throw new Error(`[notifyEventSeriesUpdate] Failed to insert notifications: ${error.message}`);
}

// ============================================================================
// RSVP RESPONSES
// ============================================================================

/** Why an RSVP write was rejected — renderable by the UI. */
export type RSVPLockCode = 'deadline_passed' | 'event_started' | 'event_cancelled';

/**
 * Thrown when an RSVP change is locked (audit finding #16: there was no lock
 * after event start — a no-show could flip to "accepted" post-hoc).
 */
export class RSVPLockedError extends Error {
  constructor(public code: RSVPLockCode, message: string) {
    super(message);
    this.name = 'RSVPLockedError';
  }
}

export class RSVPDeadlinePassedError extends RSVPLockedError {
  constructor(public deadline: string) {
    super('deadline_passed', 'RSVP deadline has passed');
    this.name = 'RSVPDeadlinePassedError';
  }
}

export interface UpdateRSVPOptions {
  /**
   * Coaches correcting attendance records may bypass the deadline /
   * post-start / cancelled locks. Player self-RSVP paths must never set this;
   * callers are responsible for verifying the caller actually coaches the
   * event's team before passing it.
   */
  coachOverride?: boolean;
}

/**
 * Update a player's RSVP status.
 *
 * Locks (all skipped under options.coachOverride):
 * - RSVPDeadlinePassedError when rsvp_deadline has passed
 * - RSVPLockedError('event_started') once the event has started (all-day
 *   events lock at midnight in the team's zone after their last day)
 * - RSVPLockedError('event_cancelled') for soft-cancelled events
 *
 * Server-side enforcement so a stale client tab can't slip a late RSVP in.
 */
export async function updateRSVP(
  eventId: string,
  playerId: string,
  status: RSVPStatus,
  supabase: SupabaseClient,
  options: UpdateRSVPOptions = {}
): Promise<void> {
  // Fetch event up front: we need it for lock enforcement and creator
  // notification, so paying the round-trip once keeps things cheap.
  const { data: eventData } = await supabase
    .from('golf_events')
    .select(`
      *,
      creator:golf_coaches(user_id)
    `)
    .eq('id', eventId)
    .single();
  const event = eventData as EventWithCreator | null;

  // Previously a missing/RLS-invisible event silently skipped enforcement and
  // upserted anyway. Locks can't be enforced against a row we can't see.
  if (!event) {
    throw new Error('Event not found');
  }

  if (!options.coachOverride) {
    if (event.status === 'cancelled') {
      throw new RSVPLockedError('event_cancelled', 'This event has been cancelled');
    }

    // Lock after the event starts; an all-day one once its last day ends in the
    // team's zone (repliesCloseAt, the rule every screen shows).
    const timeZone = event.all_day ? await resolveTeamTimeZone([event.team_id], supabase, 'rsvp.updateRSVP') : null;
    const lockMs = repliesCloseAt(event, timeZone);
    if (lockMs !== null && lockMs <= Date.now()) {
      throw new RSVPLockedError('event_started', 'This event has already started');
    }

    if (event.rsvp_deadline && new Date(event.rsvp_deadline).getTime() < Date.now()) {
      throw new RSVPDeadlinePassedError(event.rsvp_deadline);
    }
  }

  const { data: before } = await supabase
    .from('golf_event_attendance')
    .select('status')
    .eq('event_id', eventId)
    .eq('player_id', playerId)
    .maybeSingle();
  const previous = (before?.status ?? 'pending') as RSVPStatus;

  // 2026-05-17: closes audit Finding 4. Previously this upsert discarded
  // its `{ data, error }` return — RLS denials and constraint violations
  // returned `success: true` to the user with zero rows persisted. Now we
  // .select('id') so the helper can verify a row actually changed, and
  // throw WriteIntegrityError if not.
  const upsertResult = await supabase
    .from('golf_event_attendance')
    .upsert(
      {
        event_id: eventId,
        player_id: playerId,
        status,
        rsvp_at: new Date().toISOString(),
      },
      { onConflict: 'event_id,player_id' }
    )
    .select('id');
  requireWriteSuccess(upsertResult, 'updateRSVP');

  // The same answer again is not news.
  if (previous === status) return;
  await notifyCoachesOfReply({ event, playerId, status, changed: previous !== 'pending' });
}

/**
 * One Bell line per event for each coach on its team (settings-19, settings-20): the counts, and who is out. The person
 * who made the event may be an assistant, and an imported event has no maker at all, so the line goes to the staff.
 * It turns unread, with a new time, when a player says no or changes an answer. A first yes only moves the counts, so
 * a full roster answering is one line and not twenty.
 */
async function notifyCoachesOfReply(input: {
  event: EventWithCreator;
  playerId: string;
  status: RSVPStatus;
  changed: boolean;
}): Promise<void> {
  const { event, playerId, status, changed } = input;
  // A player can't read the staff list, the other replies or a coach's notices, so these go through the server's client.
  const admin = createAdminClient();
  const [staff, replies, roster] = await Promise.all([
    coachUserIdsOf(admin, event.team_id),
    admin.from('golf_event_attendance').select('player_id, status, player:golf_players(first_name, last_name)').eq('event_id', event.id),
    activeRosterPlayerIds(admin, event.team_id),
  ]);
  if (staff.error) console.error('[notifyCoachesOfReply] Failed to read the staff:', staff.error.message);
  const maker = event.creator?.user_id;
  const coaches = staff.data?.length ? staff.data : maker ? [maker] : [];
  if (coaches.length === 0) return;
  if (replies.error) {
    console.error('[notifyCoachesOfReply] Failed to read the replies:', replies.error.message);
    return;
  }

  const rows = onRoster(replies.data ?? [], roster).map((row) => {
    const player = firstOrNull(row.player);
    return { playerId: row.player_id, status: row.status, name: [player?.first_name, player?.last_name].filter(Boolean).join(' ') || 'A player' };
  });
  const { title, message } = replyNotice(event.title, rows, changed ? { playerId, status } : null);
  const fresh = changed || status === 'declined';
  const { error } = await admin.from('golf_calendar_notifications').upsert(
    coaches.map((userId) => ({
      user_id: userId,
      event_id: event.id,
      notification_type: 'rsvp_response',
      title,
      message,
      action_url: `/golf/dashboard/calendar?event=${event.id}`,
      ...(fresh ? { read_at: null, created_at: new Date().toISOString() } : {}),
    })),
    { onConflict: 'event_id,user_id,notification_type', ignoreDuplicates: false },
  );
  if (error) console.error('[notifyCoachesOfReply] Failed to insert notification:', error.message);
}

const NAMES_SHOWN = 3;

function replyNotice(
  eventTitle: string,
  rows: Array<{ playerId: string; status: string | null; name: string }>,
  change: { playerId: string; status: RSVPStatus } | null,
): { title: string; message: string } {
  const having = (status: RSVPStatus) => rows.filter((row) => (row.status ?? 'pending') === status);
  const [going, out, maybe, waiting] = [having('accepted'), having('declined'), having('tentative'), having('pending')];
  const counts = [`${going.length} going`, out.length ? `${out.length} not going` : null, maybe.length ? `${maybe.length} maybe` : null];

  const sentences: string[] = [];
  const changer = change ? rows.find((row) => row.playerId === change.playerId) : null;
  // Someone who changed to no is already named in the list below.
  if (changer && change && change.status !== 'declined') {
    sentences.push(`${changer.name} changed to ${change.status === 'accepted' ? 'going' : change.status === 'tentative' ? 'maybe' : 'no answer'}.`);
  }
  if (out.length) {
    const more = out.length - NAMES_SHOWN;
    sentences.push(`Not going: ${out.slice(0, NAMES_SHOWN).map((row) => row.name).join(', ')}${more > 0 ? ` and ${more} more` : ''}.`);
  }
  sentences.push(waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'has' : 'have'} not answered.` : 'Everyone has answered.');
  return { title: `${eventTitle}: ${counts.filter(Boolean).join(', ')}`, message: sentences.join(' ') };
}

// ============================================================================
// PLAYER INVITATIONS
// ============================================================================

/**
 * Get all pending invitations for a player
 * Used to display invitation list on player dashboard
 */
export async function getPlayerPendingInvitations(
  playerId: string,
  supabase: SupabaseClient
): Promise<EventInvitation[]> {
  // !inner + status filter: soft-cancelled events keep their RSVP rows
  // (audit finding #19) but must not resurface as actionable invitations.
  const { data: attendances } = await supabase
    .from('golf_event_attendance')
    .select(`
      status,
      rsvp_at,
      event:golf_events!inner(*)
    `)
    .eq('player_id', playerId)
    .eq('status', 'pending')
    .neq('event.status', 'cancelled')
    .order('event(start_time)', { ascending: true });

  if (!attendances) return [];

  const attendanceRows = (attendances || []) as unknown as AttendanceWithEvent[];
  const invitations: EventInvitation[] = [];
  for (const attendance of attendanceRows) {
    const event = firstOrNull(attendance.event);
    if (!event) continue;
    invitations.push({
      eventId: event.id,
      eventTitle: event.title,
      eventType: event.event_type,
      startDate: event.start_time, // Using start_time as date
      startTime: event.start_time,
      endDate: event.end_time,
      endTime: event.end_time,
      location: event.location,
      description: event.description,
      requiresRsvp: event.requires_rsvp ?? false,
      rsvpDeadline: event.rsvp_deadline ?? null,
      createdBy: event.created_by,
      status: (attendance.status ?? 'pending') as RSVPStatus,
    });
  }
  return invitations;
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Format event date for display in notifications, in the team's zone (F-0001: the server runs in UTC, so a zone-less
 * format wrote a 10:00 AM New York start as 2:00 PM).
 */
function formatEventDate(event: EventDateInput, timeZone: string | null): string {
  return formatNoticeWhen(event.start_time, event.all_day, timeZone);
}

