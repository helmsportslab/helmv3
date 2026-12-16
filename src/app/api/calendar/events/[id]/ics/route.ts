import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { generateSingleEventCalendar } from '@/lib/calendar/ical';
import { calendarDraftFor } from '@/lib/calendar/event-draft';
import { isClassEvent } from '@/lib/calendar/class-events';
import { filterMeetingsForPlayer } from '@/lib/calendar/meeting-invites';
import { logServerError, logServerException } from '@/lib/server-error-logger';

/**
 * GET /api/calendar/events/<id>/ics: one team event as a calendar file, for Clubhouse's "Add to Calendar" (NA-6, owner
 * pick 2026-12-03). Safari on iPhone opens the `text/calendar` answer as iOS's own event preview, with Add.
 *
 * ACCESS: the same as reading the event on the calendar page, and never wider.
 * - The session's own client (cookies), never the admin client, so `golf_events`' RLS decides first: another team's
 *   event is simply not found.
 * - Then the viewer's role on the event's team: a coach (`is_team_coach`, the function the coach policies use), or a
 *   player on the team's active roster. Anyone else gets 404, even if a policy let the row through.
 * - A synced class meeting is personal data on a team row (see /api/calendar/events): never exported, for anyone.
 * - A player gets a meeting only when invited to it (meeting-invites.ts, fail closed), as on the calendar page.
 * Every refusal is the same 404, so the answer never says whether an id exists on another team.
 *
 * WHAT IS IN THE FILE: title, start and end, all-day, location. Nothing else (no description, no invitees, no change
 * note): no more than the event's own row in the calendar shows. `private, no-store`: never cached by a proxy.
 *
 * `?format=json`: the same event, the same fields and the same access, as the iPhone app's Add to Calendar reads it
 * (event-draft.ts; WKWebView has no calendar-file preview, so the app fills in iOS's New Event sheet instead).
 */

const ROUTE = '/api/calendar/events/[id]/ics';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notFound = () => new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });

interface EventRow {
  id: string;
  team_id: string;
  title: string;
  start_time: string;
  end_time: string | null;
  all_day: boolean | null;
  location: string | null;
  event_type: string | null;
  description: string | null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let userId: string | null = null;
  const ctx = (action: string, extra: Record<string, unknown> = {}) => ({
    action: `calendarEventIcs.get.${action}`,
    source: 'route_handler' as const,
    featureArea: 'calendar',
    route: ROUTE,
    url: request.url,
    userId,
    extra: { eventId: id, ...extra },
  });

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new NextResponse('Unauthorized', { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
    userId = user.id;
    if (!id || !UUID.test(id)) return notFound();

    // RLS-scoped read: another team's event is not found here.
    const { data: row, error } = await supabase
      .from('golf_events')
      .select('id, team_id, title, start_time, end_time, all_day, location, event_type, description')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      await logServerError(`Calendar event ics read failed: ${error.message}`, { ...ctx('read'), errorCode: error.code }, 'warning');
      return new NextResponse('Could not read the event', { status: 500, headers: { 'Cache-Control': 'private, no-store' } });
    }
    const event = row as EventRow | null;
    if (!event?.team_id) return notFound();
    if (isClassEvent(event)) return notFound();

    // The viewer's role on this event's team. A failed check reads as "not a coach" (fail closed).
    const { data: coaches, error: coachError } = await supabase.rpc('is_team_coach', { team_uuid: event.team_id });
    if (coachError) await logServerError(`Calendar event ics coach check failed: ${coachError.message}`, ctx('coachCheck'), 'warning');
    const isCoach = !coachError && coaches === true;

    if (!isCoach) {
      const { data: player, error: playerError } = await supabase.from('golf_players').select('id').eq('user_id', user.id).maybeSingle();
      if (playerError) await logServerError(`Calendar event ics player lookup failed: ${playerError.message}`, ctx('playerLookup'), 'warning');
      if (!player?.id) return notFound();
      const { data: membership, error: membershipError } = await supabase
        .from('golf_team_members')
        .select('team_id')
        .eq('player_id', player.id)
        .eq('team_id', event.team_id)
        .eq('status', 'active')
        .maybeSingle();
      if (membershipError) await logServerError(`Calendar event ics membership lookup failed: ${membershipError.message}`, ctx('membershipLookup'), 'warning');
      if (!membership) return notFound();
      // A meeting only when invited (no meeting survives a failed invite read).
      const visible = await filterMeetingsForPlayer(supabase, [event], player.id, { action: 'calendarEventIcs.get.meetingInvites' });
      if (visible.length === 0) return notFound();
    }

    if (new URL(request.url).searchParams.get('format') === 'json') {
      const draft = calendarDraftFor({
        id: event.id,
        title: event.title,
        location: event.location,
        start: new Date(event.start_time),
        end: event.end_time ? new Date(event.end_time) : null,
        allDay: !!event.all_day,
      });
      return NextResponse.json(draft, { status: 200, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
    }

    const body = generateSingleEventCalendar({
      id: event.id,
      title: event.title,
      location: event.location ?? undefined,
      startDate: new Date(event.start_time),
      endDate: event.end_time ? new Date(event.end_time) : undefined,
      allDay: !!event.all_day,
    });
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        // A fixed name: the title stays out of the header (a title can carry anything a coach typed).
        'Content-Disposition': 'inline; filename="event.ics"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    await logServerException(err, ctx('unexpected'));
    return new NextResponse('Could not make the calendar file', { status: 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
