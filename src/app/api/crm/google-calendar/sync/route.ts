import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { calendarOf, getValidAccessToken } from '@/lib/crm/google-calendar-token';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

interface GoogleCalendarEvent {
  id?: string;
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime: string; timeZone?: string } | { date: string };
  end: { dateTime: string; timeZone?: string } | { date: string };
  conferenceData?: {
    entryPoints?: Array<{ uri: string; entryPointType: string }>;
  };
}

const RECONNECT = 'Google Calendar stopped accepting this connection. Reconnect it in Settings.';

/**
 * POST /api/crm/google-calendar/sync
 * Sync a single event to Google Calendar
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const userId = await crmAdminId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { eventId, action } = await request.json();

    if (!eventId) {
      return NextResponse.json({ error: 'Event ID required' }, { status: 400 });
    }

    // Get event details
    const { data: event, error: eventError } = await supabase
      .from('crm_events')
      .select(`
        *,
        coach:crm_coaches(name, school, email)
      `)
      .eq('id', eventId)
      .single();

    if (eventError || !event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    // Never on Google: nothing to remove. (This used to fall through and
    // CREATE the event it was asked to delete.)
    if (action === 'delete' && !event.google_event_id) {
      return NextResponse.json({ success: true, action: 'deleted' });
    }
    // Editing a cancelled event must not put it back on the calendar.
    if (action !== 'delete' && event.status === 'cancelled') {
      return NextResponse.json({ success: true, action: 'skipped' });
    }

    const access = await getValidAccessToken(supabase, userId);
    if (access.state === 'not_connected') {
      return NextResponse.json({ error: 'Google Calendar not connected' }, { status: 409 });
    }
    if (access.state === 'unavailable') {
      return NextResponse.json({ error: RECONNECT }, { status: 502 });
    }
    const accessToken = access.token;

    // Another admin's calendar answers 404 to this token, which would read as
    // "already gone" and leave their copy behind.
    if (event.google_event_id && event.google_calendar_id && event.google_calendar_id !== calendarOf(userId)) {
      return NextResponse.json({ error: 'This event is on another admin’s Google calendar' }, { status: 403 });
    }

    // A coach booked it on Google, so the event is theirs too: Google tells them what changes. Ours have no guests.
    const booked = (event as { source?: string }).source === 'google';

    // Handle delete action
    const remove = (googleId: string) =>
      fetch(`${GOOGLE_CALENDAR_API}/calendars/primary/events/${googleId}${booked ? '?sendUpdates=all' : ''}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    if (action === 'delete' && event.google_event_id) {
      const deleteResponse = await remove(event.google_event_id);

      // 404/410: already gone from Google, which is what was asked for.
      if (deleteResponse.ok || deleteResponse.status === 404 || deleteResponse.status === 410) {
        await supabase
          .from('crm_events')
          .update({
            google_event_id: null,
            google_sync_status: 'pending',
            google_last_synced_at: null,
          })
          .eq('id', eventId);

        return NextResponse.json({ success: true, action: 'deleted' });
      }

      await logServerError(`Google Calendar delete failed: ${await deleteResponse.text()}`, { action: 'google_calendar_sync.POST' });
      return NextResponse.json({ error: 'Failed to delete from Google Calendar' }, { status: 502 });
    }

    // PATCH and not PUT: that would replace the event, and drop the guests somebody added on Google.
    const body = JSON.stringify(toGoogleEvent(event));
    const send = (method: 'POST' | 'PATCH', path = '') =>
      fetch(`${GOOGLE_CALENDAR_API}/calendars/primary/events${path}`, {
        method,
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body,
      });

    let googleEventId: string | null = event.google_event_id;
    let response = !googleEventId ? await send('POST') : booked ? await moveBooking(event, googleEventId, accessToken) : await send('PATCH', `/${googleEventId}`);
    // Deleted by hand on Google: put it back rather than fail every later edit. A booking is the coach's to make again.
    if (googleEventId && !booked && (response.status === 404 || response.status === 410)) {
      googleEventId = null;
      response = await send('POST');
    }
    const outcome = googleEventId ? 'updated' : 'created';
    if (response.ok && !googleEventId) {
      googleEventId = ((await response.json()) as { id: string }).id;
    }

    if (!response.ok) {
      const error = await response.text();
      await logServerError(`Google Calendar API error: ${error}`, { action: 'google_calendar_sync.POST' });

      // Update sync status to error
      await supabase
        .from('crm_events')
        .update({
          google_sync_status: 'error',
        })
        .eq('id', eventId);

      return NextResponse.json({ error: 'Failed to sync with Google Calendar' }, { status: 500 });
    }

    // Update our event with Google Calendar ID
    const { data: saved, error: saveError } = await supabase
      .from('crm_events')
      .update({
        google_event_id: googleEventId,
        google_calendar_id: calendarOf(userId),
        google_sync_status: 'synced',
        google_last_synced_at: new Date().toISOString(),
      })
      .eq('id', eventId)
      .neq('status', 'cancelled')
      .select('id');
    if (saveError || (outcome === 'created' && saved.length === 0)) {
      // The event was deleted or cancelled while Google was creating it, or its
      // id could not be kept. Nothing would ever remove it, so remove it now.
      if (outcome === 'created') await remove(googleEventId!);
      if (saveError) {
        await logServerError(`Could not save the Google event id: ${saveError.message}`, { action: 'google_calendar_sync.POST' });
        return NextResponse.json({ error: 'Failed to sync with Google Calendar' }, { status: 502 });
      }
      return NextResponse.json({ success: true, action: 'deleted' });
    }

    return NextResponse.json({
      success: true,
      googleEventId,
      action: outcome,
    });

  } catch (error) {
    await logServerError(`Sync error: ${describeError(error)}`, { action: 'route.POST' });
    return NextResponse.json(
      { error: 'Failed to sync event' },
      { status: 500 }
    );
  }
}

/** The signed-in CRM admin, or null. The CRM's calendar is not for coaches. */
async function crmAdminId(): Promise<string | null> {
  try {
    return (await requireAdmin()).userId;
  } catch {
    return null;
  }
}

type CrmEventRow = Database['public']['Tables']['crm_events']['Row'];

/**
 * Moves a meeting a coach booked. Only the time and the place go to Google, and only when they changed, because Google
 * emails the coach about it. The title and our notes stay here: the coach would read them.
 */
async function moveBooking(event: CrmEventRow, googleId: string, token: string): Promise<Response> {
  const url = `${GOOGLE_CALENDAR_API}/calendars/primary/events/${googleId}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const current = await fetch(url, { method: 'GET', headers });
  if (!current.ok) return current;
  const now = (await current.json()) as { start?: { dateTime?: string }; end?: { dateTime?: string }; location?: string };
  const same = (a: string | undefined, b: string) => !!a && Date.parse(a) === Date.parse(b);
  const change = {
    // An all-day event has no time to move here.
    ...(!event.all_day && !(same(now.start?.dateTime, event.start_time) && same(now.end?.dateTime, event.end_time)) ? { start: { dateTime: event.start_time }, end: { dateTime: event.end_time } } : {}),
    ...((now.location ?? '') !== (event.location ?? '') ? { location: event.location ?? '' } : {}),
  };
  if (Object.keys(change).length === 0) return new Response(null, { status: 204 });
  return fetch(`${url}?sendUpdates=all`, { method: 'PATCH', headers, body: JSON.stringify(change) });
}

function toGoogleEvent(
  event: CrmEventRow & { coach: { name: string; school: string; email: string | null } | null },
): GoogleCalendarEvent {
  const description = buildEventDescription(event);
  return {
    summary: event.title,
    description: event.meeting_url ? `${description}\n\nMeeting Link: ${event.meeting_url}` : description,
    location: event.location ?? '',
    start: event.all_day ? { date: event.start_time.split('T')[0]! } : { dateTime: event.start_time },
    end: event.all_day ? { date: event.end_time.split('T')[0]! } : { dateTime: event.end_time },
  };
}

/**
 * Build event description with coach info
 */
function buildEventDescription(event: Record<string, unknown>): string {
  const parts: string[] = [];

  if (event.description) {
    parts.push(event.description as string);
  }

  const coach = event.coach as Record<string, string> | null;
  if (coach) {
    parts.push('');
    parts.push('--- Coach Info ---');
    parts.push(`School: ${coach.school}`);
    parts.push(`Coach: ${coach.name}`);
    if (coach.email) {
      parts.push(`Email: ${coach.email}`);
    }
  }

  parts.push('');
  parts.push('Created via GolfHelm CRM');

  return parts.join('\n');
}

/**
 * GET /api/crm/google-calendar/sync
 * Sync all pending events to Google Calendar
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const userId = await crmAdminId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const access = await getValidAccessToken(supabase, userId);
    if (access.state === 'not_connected') {
      return NextResponse.json({ error: 'Google Calendar not connected' }, { status: 409 });
    }
    if (access.state === 'unavailable') {
      return NextResponse.json({ error: RECONNECT }, { status: 502 });
    }
    const accessToken = access.token;

    // Get events that need syncing
    const { data: events, error } = await supabase
      .from('crm_events')
      .select(`
        *,
        coach:crm_coaches(name, school, email)
      `)
      // Upcoming events that are not on Google yet, whatever stopped them.
      .is('google_event_id', null)
      .neq('status', 'cancelled')
      .gte('end_time', new Date().toISOString())
      .order('start_time', { ascending: true })
      .limit(50);

    if (error) {
      await logServerError(`CRM Google Calendar batch sync events fetch failed: ${error.message}`, {
        action: 'googleCalendarSyncApi.get.eventsFetch',
        route: '/api/crm/google-calendar/sync',
        url: request.url,
        source: 'route_handler',
        sport: 'golf',
        featureArea: 'crm_google_calendar_sync',
        userId,
        statusCode: 500,
      }, 'error');
      return NextResponse.json({ error: 'Failed to fetch events' }, { status: 500 });
    }

    const results = {
      synced: 0,
      failed: 0,
      errors: [] as string[],
    };

    for (const event of events || []) {
      try {
        const response = await fetch(
          `${GOOGLE_CALENDAR_API}/calendars/primary/events`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(toGoogleEvent(event)),
          }
        );

        if (response.ok) {
          const created = (await response.json()) as { id: string };
          const { data: saved, error: saveError } = await supabase
            .from('crm_events')
            .update({
              google_event_id: created.id,
              google_calendar_id: calendarOf(userId),
              google_sync_status: 'synced',
              google_last_synced_at: new Date().toISOString(),
            })
            .eq('id', event.id)
            .neq('status', 'cancelled')
            .select('id');
          if (saveError || saved.length === 0) {
            // Same rule as POST: an event the CRM has no id for would be created
            // again by the next run, and nothing would ever remove this one.
            const undo = await fetch(`${GOOGLE_CALENDAR_API}/calendars/primary/events/${created.id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!undo.ok) {
              await logServerError(`Google Calendar kept an event the CRM could not record (${undo.status})`, {
                action: 'google_calendar_sync.GET', metadata: { eventId: event.id, googleEventId: created.id },
              });
            }
          }
          if (saveError) {
            results.failed++;
            results.errors.push(`Event ${event.id}: ${saveError.message}`);
          } else if (saved.length > 0) {
            results.synced++;
          }
        } else {
          results.failed++;
          results.errors.push(`Event ${event.id}: ${response.statusText}`);
        }
      } catch (e) {
        results.failed++;
        results.errors.push(`Event ${event.id}: ${(e as Error).message}`);
      }
    }

    if (results.failed > 0) {
      // Roll-up, not one log per event — the loop above can touch up to 50
      // events per run and per-event logging would flood error_logs/Sentry.
      await logServerError(`CRM Google Calendar batch sync: ${results.failed} of ${events?.length ?? 0} events failed`, {
        action: 'googleCalendarSyncApi.get.batchSync',
        route: '/api/crm/google-calendar/sync',
        url: request.url,
        source: 'route_handler',
        sport: 'golf',
        featureArea: 'crm_google_calendar_sync',
        userId,
        metadata: {
          failedCount: results.failed,
          syncedCount: results.synced,
          firstError: results.errors[0] ?? null,
        },
      }, 'warning');
    }

    // Update last sync timestamp
    await supabase
      .from('crm_google_calendar_tokens')
      .update({ last_sync_at: new Date().toISOString() })
      .eq('user_id', userId);

    return NextResponse.json(results);

  } catch (error) {
    await logServerError(`Batch sync error: ${describeError(error)}`, { action: 'route.GET' });
    return NextResponse.json(
      { error: 'Failed to sync events' },
      { status: 500 }
    );
  }
}
