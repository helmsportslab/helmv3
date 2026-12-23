'use server';

import { after } from 'next/server';
import { anyObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { formatSafeErrorResponse } from '@/lib/validation/server-action-validator';
import { logServerError } from '@/lib/server-error-logger';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { todayIsoInZone } from '@/lib/golf/timezone';
import { practiceTeamZone } from '@/lib/golf/practice-publish-core';
import { notifyTrip, tripOwnList, type NoticeTrip } from '@/lib/golf/trip-notice';
import { TRIP_FACT_COLUMNS, tripChangedNotice, tripIsOver, tripPlannedNotice, tripRemovedNotice, type TripFacts, type TripNotice } from '@/lib/golf/trip-notice-words';

// ============================================================================
// VALIDATION SCHEMAS (Zod)
// ============================================================================

const uuidSchema = z.string().uuid();
const transportationTypeSchema = z.enum(['bus', 'van', 'flight', 'carpool']);

// Validates a date string coming from an HTML <input type="date">.
// The native iOS Safari date picker always returns YYYY-MM-DD; this regex
// also accepts the ISO subset used by Postgres. An empty string (returned
// when the iOS picker is dismissed without a selection) is rejected.
const dateStringSchema = z
  .string()
  .min(1, 'Departure date is required')
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format — expected YYYY-MM-DD');

/** A trip can't be home before it leaves. Said the same way when it is planned and when it is changed. */
const RETURN_BEFORE_DEPARTURE = 'The return can’t be before the departure.';
const returnsBeforeItLeaves = (departs: unknown, returns: unknown): boolean =>
  typeof departs === 'string' && typeof returns === 'string' && departs.trim() !== '' && returns.trim() !== '' && returns < departs;

const createTravelItinerarySchema = z.object({
  team_id: z.string().uuid(),
  event_id: z.string().uuid().optional(),
  event_name: z.string().min(1).max(200),
  destination: z.string().min(1).max(200),
  transportation_type: transportationTypeSchema,
  departure_date: dateStringSchema,
  departure_time: z.string().optional(),
  departure_location: z.string().max(500).optional(),
  return_date: z.string().optional(),
  return_time: z.string().optional(),
  flight_info: z.string().max(1000).optional(),
  hotel_name: z.string().max(200).optional(),
  hotel_address: z.string().max(500).optional(),
  hotel_phone: z.string().max(50).optional(),
  hotel_confirmation: z.string().max(100).optional(),
  check_in_date: z.string().optional(),
  check_out_date: z.string().optional(),
  room_assignments: z.string().max(2000).optional(),
  uniform_requirements: z.string().max(1000).optional(),
  gear_list: z.string().max(2000).optional(),
  notes: z.string().max(5000).optional(),
  created_by: z.string().uuid().optional(),
  requestId: z.string().uuid().optional(),
  tell_travelers: z.boolean().optional(),
  traveler_player_ids: z.array(z.string().uuid()).max(200).optional(),
});

const updateTravelItinerarySchema = z.object({
  id: z.string().uuid(),
  event_id: z.string().uuid().nullable().optional(),
  event_name: z.string().min(1).max(200).optional(),
  destination: z.string().min(1).max(200).optional(),
  transportation_type: transportationTypeSchema.optional(),
  departure_date: z.string().optional(),
  departure_time: z.string().optional(),
  departure_location: z.string().max(500).optional(),
  return_date: z.string().optional(),
  return_time: z.string().optional(),
  flight_info: z.string().max(1000).optional(),
  hotel_name: z.string().max(200).optional(),
  hotel_address: z.string().max(500).optional(),
  hotel_phone: z.string().max(50).optional(),
  hotel_confirmation: z.string().max(100).optional(),
  check_in_date: z.string().optional(),
  check_out_date: z.string().optional(),
  room_assignments: z.string().max(2000).optional(),
  uniform_requirements: z.string().max(1000).optional(),
  gear_list: z.string().max(2000).optional(),
  notes: z.string().max(5000).optional(),
  tell_travelers: z.boolean().optional(),
});

// ============================================================================
// INPUT TYPES
// ============================================================================

export interface CreateTravelItineraryInput {
  team_id: string;
  event_id?: string;
  event_name: string;
  destination: string;
  transportation_type: 'bus' | 'van' | 'flight' | 'carpool';
  departure_date: string;
  departure_time?: string;
  departure_location?: string;
  return_date?: string;
  return_time?: string;
  flight_info?: string;
  hotel_name?: string;
  hotel_address?: string;
  hotel_phone?: string;
  hotel_confirmation?: string;
  check_in_date?: string;
  check_out_date?: string;
  room_assignments?: string;
  uniform_requirements?: string;
  gear_list?: string;
  notes?: string;
  created_by?: string;
  /**
   * Optional. A uuid that becomes the itinerary's id, so the same request sent twice (a retry after a lost response)
   * answers with the first trip and never makes a second. Left out, nothing changes.
   */
  requestId?: string;
  /** Sends each traveler a notice (bell and push, never email). Left out, nobody is told: a caller says so on its own screen first. */
  tell_travelers?: boolean;
  /** Who the notice goes to, when the travelers are saved after the trip. Kept to the team's active roster. */
  traveler_player_ids?: string[];
}

export interface UpdateTravelItineraryInput {
  id: string;
  /** Undefined/null clears the calendar link — mirrors CreateTravelItineraryInput's event_id. */
  event_id?: string | null;
  event_name?: string;
  destination?: string;
  transportation_type?: 'bus' | 'van' | 'flight' | 'carpool';
  departure_date?: string;
  departure_time?: string;
  departure_location?: string;
  return_date?: string;
  return_time?: string;
  flight_info?: string;
  hotel_name?: string;
  hotel_address?: string;
  hotel_phone?: string;
  hotel_confirmation?: string;
  check_in_date?: string;
  check_out_date?: string;
  room_assignments?: string;
  uniform_requirements?: string;
  gear_list?: string;
  notes?: string;
  /** Tells the travelers when a day, a time, a place, the ride or the hotel changed. Any other edit tells nobody. */
  tell_travelers?: boolean;
}

// Travel update data is same as UpdateTravelItineraryInput without id

/** The words a trip shows the team, checked like every other text players read. */
const tripWords = (t: CreateTravelItineraryInput | UpdateTravelItineraryInput) => [
  t.event_name, t.destination, t.departure_location, t.flight_info, t.hotel_name, t.room_assignments, t.uniform_requirements, t.gear_list, t.notes,
];

type EventTeamCheck = 'ok' | 'mismatch' | 'unavailable';

const EVENT_TEAM_ERRORS: Record<Exclude<EventTeamCheck, 'ok'>, string> = {
  mismatch: "That event isn't on this team, so it can't be linked to this itinerary.",
  unavailable: "Couldn't check the event you linked just now. Please try again.",
};

/**
 * An itinerary may link only to one of ITS OWN team's calendar events. The
 * event id comes from the client, and the link makes the trip appear on that
 * event for everyone who can read it. A failed read is not "wrong team": it is
 * reported separately so the coach is told to retry, not that the event is
 * someone else's.
 */
async function eventTeamCheck(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  teamId: string,
): Promise<EventTeamCheck> {
  const { data: event, error } = await supabase
    .from('golf_events')
    .select('team_id')
    .eq('id', eventId)
    .maybeSingle();
  if (error) {
    await logServerError(
      `travel event link check failed: ${describeError(error)}`,
      { action: 'travel.eventTeamCheck', featureArea: 'travel' },
      'warning',
    );
    return 'unavailable';
  }
  return event && event.team_id === teamId ? 'ok' : 'mismatch';
}

/** Sends a trip's notice once the answer has gone back to the coach. Nobody is told about a trip that is already over. */
function tellTravelers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  trip: NoticeTrip,
  facts: TripFacts,
  notice: TripNotice | null,
) {
  if (!notice) return;
  after(async () => {
    if (tripIsOver(facts, todayIsoInZone(await practiceTeamZone(supabase, trip.teamId)))) return;
    await notifyTrip(supabase, trip, notice);
  });
}

/**
 * Create a new golf travel itinerary
 */
async function createGolfTravelItineraryImpl(input: CreateTravelItineraryInput) {
  try {
    // Validate input
    const validatedData = createTravelItinerarySchema.parse(input);
    if (anyObjectionableLanguage(tripWords(input))) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };

    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach. The travel table's created_by column references
    // golf_coaches.id, so use the trusted row from auth instead of client input.
    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();

    // Refusing on a failed read is right; calling the person a
    // non-coach is not. `.maybeSingle()` returns null data with a
    // null error when there genuinely is no coach row, so an error
    // here is the read falling over — and "Only coaches can manage
    // travel itineraries" tells a coach they are not one, on the
    // surface they use to book a trip.
    if (coachError) {
      await logServerError(
        `travel coach lookup failed: ${describeError(coachError)}`,
        { action: 'travel.resolveCoach', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't verify your coach access just now. Please try again." };
    }
    if (!coach) {
      return { success: false, error: 'Only coaches can manage travel itineraries' };
    }

    // `team_id` and `event_id` arrive from the browser. Being A coach proved
    // nothing about THIS team: the insert ran for any team uuid and left the
    // gate to RLS, which a program head staffed on both squads satisfies for
    // either. Every sibling action (update, delete, expenses, class conflicts)
    // asks validateCoachTeamAccess; create did not. Staff-strict, before any write.
    if (!(await validateCoachTeamAccess(supabase, coach.id, validatedData.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }
    if (returnsBeforeItLeaves(validatedData.departure_date, validatedData.return_date)) {
      return { success: false, error: RETURN_BEFORE_DEPARTURE };
    }
    if (validatedData.event_id) {
      const eventTeam = await eventTeamCheck(supabase, validatedData.event_id, validatedData.team_id);
      if (eventTeam !== 'ok') return { success: false, error: EVENT_TEAM_ERRORS[eventTeam] };
    }

    // DB column types: flight_info=jsonb, room_assignments=jsonb, gear_list=text[]
    // check_in_date and check_out_date don't exist in the database
    // Convert empty strings to null for time/date columns (Postgres rejects "" for time type)
    const emptyToNull = (val: string | undefined) => (val && val.trim() !== '' ? val : null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('golf_travel_itineraries')
      .insert({
        ...(validatedData.requestId ? { id: validatedData.requestId } : {}),
        team_id: validatedData.team_id,
        event_id: validatedData.event_id || null,
        event_name: validatedData.event_name,
        destination: validatedData.destination,
        transportation_type: validatedData.transportation_type,
        departure_date: validatedData.departure_date,
        departure_time: emptyToNull(validatedData.departure_time),
        departure_location: emptyToNull(validatedData.departure_location),
        return_date: emptyToNull(validatedData.return_date),
        return_time: emptyToNull(validatedData.return_time),
        flight_info: validatedData.flight_info ? { text: validatedData.flight_info } : null,
        hotel_name: emptyToNull(validatedData.hotel_name),
        hotel_address: emptyToNull(validatedData.hotel_address),
        hotel_phone: emptyToNull(validatedData.hotel_phone),
        hotel_confirmation: emptyToNull(validatedData.hotel_confirmation),
        room_assignments: validatedData.room_assignments ? { text: validatedData.room_assignments } : null,
        uniform_requirements: emptyToNull(validatedData.uniform_requirements),
        gear_list: validatedData.gear_list ? validatedData.gear_list.split(',').map((s: string) => s.trim()).filter(Boolean) : null,
        notes: emptyToNull(validatedData.notes),
        created_by: coach.id,
      })
      .select()
      .single();

    // The same request again: the trip it made the first time is the answer (the id is the request's, and it is this team's).
    if (error?.code === '23505' && validatedData.requestId) {
      const { data: first, error: firstError } = await supabase
        .from('golf_travel_itineraries')
        .select('*')
        .eq('id', validatedData.requestId)
        .eq('team_id', validatedData.team_id)
        .maybeSingle();
      // A failed look falls through to the "operation failed" answer below; it is recorded so it is not read as "no first trip".
      if (firstError) {
        await logServerError(
          `travel request lookup failed after a duplicate itinerary: ${describeError(firstError)}`,
          { action: 'travel.createItinerary.requestLookup', featureArea: 'travel' },
          'warning',
        );
      }
      if (first) return { success: true, data: first };
    }

    if (error) {
      return {
        success: false,
        error: 'Operation failed. Please try again.',
      };
    }

    if (validatedData.tell_travelers && data) {
      const saved = data as TripFacts & { id: string };
      tellTravelers(supabase, { id: saved.id, teamId: validatedData.team_id, eventId: validatedData.event_id ?? null, playerIds: validatedData.traveler_player_ids ?? null }, saved, tripPlannedNotice(saved));
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');

    return {
      success: true,
      data,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      // Surface the departure-date message specifically. It's the one field an
      // iOS user can silently get wrong (the native date picker returns "" when
      // dismissed without a selection), and the new toast needs an actionable
      // message — not the generic "check your inputs" — to tell them what's
      // missing. Any OTHER field validation still falls back to the generic copy.
      const dateIssue = error.issues.find((i) => i.path[0] === 'departure_date');
      return {
        success: false,
        error: dateIssue?.message || 'Invalid travel itinerary data. Please check your inputs.',
      };
    }
    await logServerError(
      `Unexpected error in createGolfTravelItinerary: ${describeError(error)}`,
      { action: 'travel.createGolfTravelItinerary', featureArea: 'travel' }
    );
    return formatSafeErrorResponse(error);
  }
}

const observedCreateGolfTravelItinerary = withAdminObserved(
  'createGolfTravelItinerary',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  createGolfTravelItineraryImpl,
);

export async function createGolfTravelItinerary(input: CreateTravelItineraryInput) {
  return observedCreateGolfTravelItinerary(input);
}

/**
 * Update a golf travel itinerary
 */
async function updateGolfTravelItineraryImpl(input: UpdateTravelItineraryInput) {
  try {
    // Validate input
    const validatedData = updateTravelItinerarySchema.parse(input);
    if (anyObjectionableLanguage(tripWords(input))) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };

    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();

    // Refusing on a failed read is right; calling the person a
    // non-coach is not. `.maybeSingle()` returns null data with a
    // null error when there genuinely is no coach row, so an error
    // here is the read falling over — and "Only coaches can manage
    // travel itineraries" tells a coach they are not one, on the
    // surface they use to book a trip.
    if (coachError) {
      await logServerError(
        `travel coach lookup failed: ${describeError(coachError)}`,
        { action: 'travel.resolveCoach', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't verify your coach access just now. Please try again." };
    }
    if (!coach) {
      return { success: false, error: 'Only coaches can manage travel itineraries' };
    }

    // Verify itinerary belongs to coach's team
    const { data: itineraryRecord, error: itineraryRecordError } = await supabase
      .from('golf_travel_itineraries')
      .select(`team_id, event_id, ${TRIP_FACT_COLUMNS}`)
      .eq('id', validatedData.id)
      .maybeSingle();

    // A failed read is not a deleted itinerary. Telling a coach the
    // trip they are editing does not exist is the fastest way to make
    // them rebuild one that already exists.
    if (itineraryRecordError) {
      await logServerError(
        `travel itinerary read failed: ${describeError(itineraryRecordError)}`,
        { action: 'travel.resolveItinerary', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't load that itinerary just now. Please try again." };
    }
    if (!itineraryRecord) return { success: false, error: 'Itinerary not found' };
    // Staff-strict: the coach must be staffed on the itinerary's team (works for
    // a program head on both teams; not tied to the active toggle).
    if (!(await validateCoachTeamAccess(supabase, coach.id, itineraryRecord.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }
    // The days as they will stand: a date this save leaves out keeps the trip's own.
    if (
      ('departure_date' in validatedData || 'return_date' in validatedData) &&
      returnsBeforeItLeaves(validatedData.departure_date ?? itineraryRecord.departure_date, validatedData.return_date ?? itineraryRecord.return_date)
    ) {
      return { success: false, error: RETURN_BEFORE_DEPARTURE };
    }
    // The same link rule as create: only one of this itinerary's own team's events.
    if (typeof validatedData.event_id === 'string' && validatedData.event_id) {
      const eventTeam = await eventTeamCheck(supabase, validatedData.event_id, itineraryRecord.team_id);
      if (eventTeam !== 'ok') return { success: false, error: EVENT_TEAM_ERRORS[eventTeam] };
    }

    // Extract update data (omit id and fields that don't exist in the database)
    const { id, check_in_date: _checkIn, check_out_date: _checkOut, tell_travelers: tell, ...rawUpdateData } = validatedData;

    // Convert types to match DB schema: flight_info=jsonb, room_assignments=jsonb, gear_list=text[]
    // Convert empty strings to null for time/date columns (Postgres rejects "" for time type).
    // Also normalize `undefined` to null: when a field key IS present (guarded by the
    // `field in updateData` checks below) but its value is undefined — e.g. the "Link to
    // event" picker's NO_EVENT sentinel maps event_id to undefined — the bare key would
    // otherwise be dropped by JSON serialization on the way to Postgrest, silently leaving
    // the previous value in place instead of clearing it.
    const emptyToNull = (val: unknown) =>
      val === undefined || (typeof val === 'string' && val.trim() === '') ? null : val;

    const updateData: Record<string, unknown> = { ...rawUpdateData };

    // Sanitize time/date fields that Postgres rejects as empty strings
    const timeAndDateFields = ['departure_time', 'return_time', 'departure_date', 'return_date'];
    for (const field of timeAndDateFields) {
      if (field in updateData) {
        updateData[field] = emptyToNull(updateData[field]);
      }
    }

    // Sanitize other optional string fields
    const optionalStringFields = ['departure_location', 'hotel_name', 'hotel_address', 'hotel_phone', 'hotel_confirmation', 'uniform_requirements', 'notes', 'event_id'];
    for (const field of optionalStringFields) {
      if (field in updateData) {
        updateData[field] = emptyToNull(updateData[field]);
      }
    }

    if ('flight_info' in updateData && typeof updateData.flight_info === 'string') {
      updateData.flight_info = updateData.flight_info ? { text: updateData.flight_info } : null;
    }
    if ('room_assignments' in updateData && typeof updateData.room_assignments === 'string') {
      updateData.room_assignments = updateData.room_assignments ? { text: updateData.room_assignments } : null;
    }
    if ('gear_list' in updateData && typeof updateData.gear_list === 'string') {
      updateData.gear_list = updateData.gear_list ? (updateData.gear_list as string).split(',').map((s: string) => s.trim()).filter(Boolean) : null;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('golf_travel_itineraries')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: 'Operation failed. Please try again.',
      };
    }

    // Told from the trip as it was and as it is now, so only a real change to what players act on sends anything.
    if (tell && data) {
      const now = data as TripFacts & { event_id: string | null };
      tellTravelers(supabase, { id, teamId: itineraryRecord.team_id, eventId: now.event_id }, now, tripChangedNotice(itineraryRecord, now));
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');

    return {
      success: true,
      data,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: 'Invalid travel itinerary data. Please check your inputs.',
      };
    }
    await logServerError(
      `Unexpected error in updateGolfTravelItinerary: ${describeError(error)}`,
      { action: 'travel.updateGolfTravelItinerary', featureArea: 'travel' }
    );
    return formatSafeErrorResponse(error);
  }
}

const observedUpdateGolfTravelItinerary = withAdminObserved(
  'updateGolfTravelItinerary',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  updateGolfTravelItineraryImpl,
);

export async function updateGolfTravelItinerary(input: UpdateTravelItineraryInput) {
  return observedUpdateGolfTravelItinerary(input);
}

/**
 * Delete a golf travel itinerary
 */
async function deleteGolfTravelItineraryImpl(itineraryId: string, tell = false) {
  const parsed = uuidSchema.safeParse(itineraryId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid itinerary ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  // Refusing on a failed read is right; calling the person a
  // non-coach is not. `.maybeSingle()` returns null data with a
  // null error when there genuinely is no coach row, so an error
  // here is the read falling over — and "Only coaches can manage
  // travel itineraries" tells a coach they are not one, on the
  // surface they use to book a trip.
  if (coachError) {
    await logServerError(
      `travel coach lookup failed: ${describeError(coachError)}`,
      { action: 'travel.resolveCoach', featureArea: 'travel' },
      'warning',
    );
    return { success: false, error: "Couldn't verify your coach access just now. Please try again." };
  }
  if (!coach) {
    return { success: false, error: 'Only coaches can manage travel itineraries' };
  }

  // Verify itinerary belongs to coach's team
  const { data: itineraryRecord, error: itineraryRecordError } = await supabase
    .from('golf_travel_itineraries')
    .select(`team_id, event_id, ${TRIP_FACT_COLUMNS}`)
    .eq('id', parsed.data)
    .maybeSingle();

  // A failed read is not a deleted itinerary. Telling a coach the
  // trip they are editing does not exist is the fastest way to make
  // them rebuild one that already exists.
  if (itineraryRecordError) {
    await logServerError(
      `travel itinerary read failed: ${describeError(itineraryRecordError)}`,
      { action: 'travel.resolveItinerary', featureArea: 'travel' },
      'warning',
    );
    return { success: false, error: "Couldn't load that itinerary just now. Please try again." };
  }
  if (!itineraryRecord) return { success: false, error: 'Itinerary not found' };
  // Staff-strict: the coach must be staffed on the itinerary's team.
  if (!(await validateCoachTeamAccess(supabase, coach.id, itineraryRecord.team_id, coach.organization_id))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // The trip's own list goes with it, so who to tell is read first.
  const list = tell ? await tripOwnList(supabase, parsed.data) : null;

  const { error } = await supabase
    .from('golf_travel_itineraries')
    .delete()
    .eq('id', parsed.data);

  if (error) {
    return {
      success: false,
      error: 'Failed to delete travel itinerary. Please try again.',
    };
  }

  if (tell && list !== 'failed') tellTravelers(supabase, { id: parsed.data, teamId: itineraryRecord.team_id, eventId: itineraryRecord.event_id, list }, itineraryRecord, tripRemovedNotice(itineraryRecord));

  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/team-hub');

  return {
    success: true,
  };
}

const observedDeleteGolfTravelItinerary = withAdminObserved(
  'deleteGolfTravelItinerary',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  deleteGolfTravelItineraryImpl,
);

/** `tellTravelers`: sends each traveler a notice that the trip was removed. */
export async function deleteGolfTravelItinerary(itineraryId: string, tellTravelers = false) {
  return observedDeleteGolfTravelItinerary(itineraryId, tellTravelers);
}

// ============================================================================
// EXPENSE TRACKING
// ============================================================================

export type ExpenseCategory = 'lodging' | 'transportation' | 'meals' | 'entry_fees' | 'equipment' | 'other';
export type ExpensePaidBy = 'team' | 'player' | 'pending_reimbursement' | 'split';

const expenseCategorySchema = z.enum(['lodging', 'transportation', 'meals', 'entry_fees', 'equipment', 'other']);
const expensePaidBySchema = z.enum(['team', 'player', 'pending_reimbursement', 'split']);

const createExpenseSchema = z.object({
  itinerary_id: z.string().uuid().optional().nullable(),
  team_id: z.string().uuid(),
  category: expenseCategorySchema,
  description: z.string().min(1).max(500),
  amount: z.number().positive().max(1_000_000),
  receipt_url: z.string().url().max(1000).optional().nullable(),
  paid_by: expensePaidBySchema,
  vendor_name: z.string().max(200).optional().nullable(),
  expense_date: z.string().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

const updateExpenseSchema = z.object({
  id: z.string().uuid(),
  category: expenseCategorySchema.optional(),
  description: z.string().min(1).max(500).optional(),
  amount: z.number().positive().max(1_000_000).optional(),
  receipt_url: z.string().url().max(1000).optional().nullable(),
  paid_by: expensePaidBySchema.optional(),
  vendor_name: z.string().max(200).optional().nullable(),
  expense_date: z.string().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export interface CreateExpenseInput {
  itinerary_id?: string | null;
  team_id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  receipt_url?: string | null;
  paid_by: ExpensePaidBy;
  vendor_name?: string | null;
  expense_date?: string | null;
  notes?: string | null;
}

export interface UpdateExpenseInput {
  id: string;
  category?: ExpenseCategory;
  description?: string;
  amount?: number;
  receipt_url?: string | null;
  paid_by?: ExpensePaidBy;
  vendor_name?: string | null;
  expense_date?: string | null;
  notes?: string | null;
}

export interface TravelExpense {
  id: string;
  itinerary_id: string | null;
  team_id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  receipt_url: string | null;
  paid_by: ExpensePaidBy;
  vendor_name: string | null;
  expense_date: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseSummary {
  total: number;
  byCategory: Record<ExpenseCategory, number>;
  byPaidBy: Record<ExpensePaidBy, number>;
  count: number;
}

/**
 * DS-42: golf_travel_expenses_coach_all (the RLS policy backing every read/
 * write below) is scoped to the caller's ORGANIZATION, not the team they are
 * staffed on — unlike the itinerary table's staff-strict policy. Reads in
 * this file used to rely on RLS alone, which let a coach staffed only on the
 * men's team see the women's team's expenses within the same org.
 *
 * This helper closes that gap for coach callers while leaving player callers
 * untouched: golf_travel_expenses_player_select is already correctly scoped
 * to the player's own team, so a non-coach caller is allowed through here and
 * RLS does the real filtering.
 */
async function callerMayAccessTravelTeam(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  teamId: string | null,
): Promise<boolean> {
  if (!teamId) return false;

  const { data: coachRowsRaw } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', userId);
  const coachRows = Array.isArray(coachRowsRaw) ? coachRowsRaw : coachRowsRaw ? [coachRowsRaw] : [];

  if (coachRows.length === 0) {
    // Not a coach — defer to golf_travel_expenses_player_select RLS.
    return true;
  }

  for (const c of coachRows) {
    if (await validateCoachTeamAccess(supabase, c.id, teamId, c.organization_id)) {
      return true;
    }
  }
  return false;
}

/**
 * Create a new travel expense
 */
async function createTravelExpenseImpl(input: CreateExpenseInput) {
  try {
    const validatedData = createExpenseSchema.parse(input);
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!coach) {
      return { success: false, error: 'Only coaches can manage expenses' };
    }

    // DS-42: the team_id below is caller-supplied, and
    // golf_travel_expenses_coach_all is ORG-scoped RLS rather than staff-scoped,
    // so "is a coach at all" let a coach staffed only on the men's team INSERT
    // expenses onto the women's team. Same staff-strict wall as
    // updateTravelExpense / deleteTravelExpense, applied to the requested team.
    if (!(await validateCoachTeamAccess(supabase, coach.id, validatedData.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // The itinerary link is caller-supplied too, and nothing in the schema ties
    // it to team_id — a coach could file an expense under their own team while
    // attaching it to a sibling team's itinerary, where it would surface in that
    // team's expense list, summary and CSV export. Require the two to agree.
    if (validatedData.itinerary_id) {
      const { data: itineraryRow } = await supabase
        .from('golf_travel_itineraries')
        .select('team_id')
        .eq('id', validatedData.itinerary_id)
        .maybeSingle();
      if (!itineraryRow) {
        return { success: false, error: 'Itinerary not found' };
      }
      if (itineraryRow.team_id !== validatedData.team_id) {
        return { success: false, error: 'Not authorized for this team' };
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('golf_travel_expenses')
      .insert({
        itinerary_id: validatedData.itinerary_id || null,
        team_id: validatedData.team_id,
        category: validatedData.category,
        description: validatedData.description,
        amount: validatedData.amount,
        receipt_url: validatedData.receipt_url || null,
        paid_by: validatedData.paid_by,
        vendor_name: validatedData.vendor_name || null,
        expense_date: validatedData.expense_date || null,
        notes: validatedData.notes || null,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: 'Failed to create expense. Please try again.' };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, data };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: 'Invalid expense data. Please check your inputs.' };
    }
    await logServerError(
      `Unexpected error in createTravelExpense: ${describeError(error)}`,
      { action: 'travel.createTravelExpense', featureArea: 'travel' }
    );
    return formatSafeErrorResponse(error);
  }
}

const observedCreateTravelExpense = withAdminObserved(
  'createTravelExpense',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  createTravelExpenseImpl,
);

export async function createTravelExpense(input: CreateExpenseInput) {
  return observedCreateTravelExpense(input);
}

/**
 * Update an existing travel expense
 */
async function updateTravelExpenseImpl(input: UpdateExpenseInput) {
  try {
    const validatedData = updateExpenseSchema.parse(input);
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!coach) {
      return { success: false, error: 'Only coaches can manage expenses' };
    }

    // DS-42: golf_travel_expenses_coach_all is ORG-scoped RLS, not staff-scoped,
    // so a coach staffed only on the men's team could edit the women's team's
    // expenses. Resolve the expense's own team first and apply the same
    // staff-strict wall travel.ts already uses for itineraries.
    const { data: expenseRecord, error: expenseReadError } = await supabase
      .from('golf_travel_expenses')
      .select('team_id')
      .eq('id', validatedData.id)
      .maybeSingle();
    if (expenseReadError) {
      await logServerError(
        `travel expense team read failed before update: ${describeError(expenseReadError)}`,
        { action: 'travel.updateExpense.resolveTeam', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't load that expense just now. Please try again." };
    }
    if (!expenseRecord) return { success: false, error: 'Expense not found' };
    if (!(await validateCoachTeamAccess(supabase, coach.id, expenseRecord.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    const { id, ...updateData } = validatedData;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('golf_travel_expenses')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return { success: false, error: 'Failed to update expense. Please try again.' };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, data };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: 'Invalid expense data. Please check your inputs.' };
    }
    await logServerError(
      `Unexpected error in updateTravelExpense: ${describeError(error)}`,
      { action: 'travel.updateTravelExpense', featureArea: 'travel' }
    );
    return formatSafeErrorResponse(error);
  }
}

const observedUpdateTravelExpense = withAdminObserved(
  'updateTravelExpense',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  updateTravelExpenseImpl,
);

export async function updateTravelExpense(input: UpdateExpenseInput) {
  return observedUpdateTravelExpense(input);
}

/**
 * Delete a travel expense
 */
async function deleteTravelExpenseImpl(expenseId: string) {
  const parsed = uuidSchema.safeParse(expenseId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid expense ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach
  const { data: coach } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!coach) {
    return { success: false, error: 'Only coaches can manage expenses' };
  }

  // DS-42: same staff-strict wall as updateTravelExpense — the coach-side RLS
  // policy on golf_travel_expenses is org-scoped, so an app-layer check is the
  // only thing keeping a coach from deleting a sibling team's expenses.
  const { data: expenseRecord, error: expenseReadError } = await supabase
    .from('golf_travel_expenses')
    .select('team_id')
    .eq('id', parsed.data)
    .maybeSingle();
  if (expenseReadError) {
    await logServerError(
      `travel expense team read failed before delete: ${describeError(expenseReadError)}`,
      { action: 'travel.deleteExpense.resolveTeam', featureArea: 'travel' },
      'warning',
    );
    return { success: false, error: "Couldn't load that expense just now. Please try again." };
  }
  if (!expenseRecord) return { success: false, error: 'Expense not found' };
  if (!(await validateCoachTeamAccess(supabase, coach.id, expenseRecord.team_id, coach.organization_id))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from('golf_travel_expenses')
    .delete()
    .eq('id', parsed.data);

  if (error) {
    return { success: false, error: 'Failed to delete expense. Please try again.' };
  }

  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/team-hub');
  return { success: true };
}

const observedDeleteTravelExpense = withAdminObserved(
  'deleteTravelExpense',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  deleteTravelExpenseImpl,
);

export async function deleteTravelExpense(expenseId: string) {
  return observedDeleteTravelExpense(expenseId);
}

/**
 * Get expenses for an itinerary
 */
async function getExpensesForItineraryImpl(itineraryId: string): Promise<{ success: boolean; data?: TravelExpense[]; error?: string }> {
  const parsed = uuidSchema.safeParse(itineraryId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid itinerary ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // DS-42: golf_travel_expenses_coach_all is ORG-scoped RLS (not staff-scoped),
  // so a coach staffed only on the men's team could read the women's team's
  // expenses via the itinerary. Resolve the itinerary's team and, for callers
  // who are coaches, require staffing on it. Player callers are left to the
  // existing golf_travel_expenses_player_select RLS policy, which is already
  // correctly team-scoped.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: itineraryRow, error: itineraryError } = await (supabase as any)
    .from('golf_travel_itineraries')
    .select('team_id')
    .eq('id', parsed.data)
    .maybeSingle();

  // Gating on a read whose error was discarded meant a FAILED read resolved
  // the team to null, the gate denied, and the caller was told "Not authorized
  // for this team" — about their own team. Denying is right (a check that
  // could not run must never grant access) but calling it an authorization
  // problem is not: it sends a coach to chase permissions during an outage.
  if (itineraryError) {
    await logServerError(
      `[travel] itinerary team read failed — denying access, but this is an outage and not a permissions problem: ${describeError(itineraryError)}`,
      { action: 'travel.itineraryTeamLookup', featureArea: 'travel' },
    );
    return { success: false, error: "Couldn't verify this trip's team. Please try again." };
  }

  if (!(await callerMayAccessTravelTeam(supabase, user.id, itineraryRow?.team_id ?? null))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('golf_travel_expenses')
    .select('*')
    .eq('itinerary_id', parsed.data)
    .order('expense_date', { ascending: false, nullsFirst: false });

  if (error) {
    return { success: false, error: 'Failed to fetch expenses.' };
  }

  return { success: true, data: data || [] };
}

const observedGetExpensesForItinerary = withAdminObserved(
  'getExpensesForItinerary',
  { sport: 'golf', feature: 'travel' },
  getExpensesForItineraryImpl,
);

export async function getExpensesForItinerary(itineraryId: string): Promise<{ success: boolean; data?: TravelExpense[]; error?: string }> {
  return observedGetExpensesForItinerary(itineraryId);
}

/**
 * Get all expenses for a team
 */
async function getExpensesForTeamImpl(teamId: string): Promise<{ success: boolean; data?: TravelExpense[]; error?: string }> {
  const parsed = uuidSchema.safeParse(teamId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid team ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // DS-42: see callerMayAccessTravelTeam — closes the org-scoped coach RLS gap
  // without narrowing player reads, which are already team-scoped by RLS.
  if (!(await callerMayAccessTravelTeam(supabase, user.id, parsed.data))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('golf_travel_expenses')
    .select('*')
    .eq('team_id', parsed.data)
    .order('created_at', { ascending: false });

  if (error) {
    return { success: false, error: 'Failed to fetch expenses.' };
  }

  return { success: true, data: data || [] };
}

const observedGetExpensesForTeam = withAdminObserved(
  'getExpensesForTeam',
  { sport: 'golf', feature: 'travel' },
  getExpensesForTeamImpl,
);

export async function getExpensesForTeam(teamId: string): Promise<{ success: boolean; data?: TravelExpense[]; error?: string }> {
  return observedGetExpensesForTeam(teamId);
}

/**
 * Get expense summary for an itinerary
 */
async function getExpenseSummaryImpl(itineraryId: string): Promise<{ success: boolean; data?: ExpenseSummary; error?: string }> {
  const parsed = uuidSchema.safeParse(itineraryId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid itinerary ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // DS-42: see callerMayAccessTravelTeam — closes the org-scoped coach RLS gap
  // without narrowing player reads, which are already team-scoped by RLS.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: itineraryRow, error: itineraryError } = await (supabase as any)
    .from('golf_travel_itineraries')
    .select('team_id')
    .eq('id', parsed.data)
    .maybeSingle();

  // Gating on a read whose error was discarded meant a FAILED read resolved
  // the team to null, the gate denied, and the caller was told "Not authorized
  // for this team" — about their own team. Denying is right (a check that
  // could not run must never grant access) but calling it an authorization
  // problem is not: it sends a coach to chase permissions during an outage.
  if (itineraryError) {
    await logServerError(
      `[travel] itinerary team read failed — denying access, but this is an outage and not a permissions problem: ${describeError(itineraryError)}`,
      { action: 'travel.itineraryTeamLookup', featureArea: 'travel' },
    );
    return { success: false, error: "Couldn't verify this trip's team. Please try again." };
  }

  if (!(await callerMayAccessTravelTeam(supabase, user.id, itineraryRow?.team_id ?? null))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('golf_travel_expenses')
    .select('category, amount, paid_by')
    .eq('itinerary_id', parsed.data);

  if (error) {
    return { success: false, error: 'Failed to fetch expense summary.' };
  }

  const expenses = data || [];
  const summary: ExpenseSummary = {
    total: 0,
    byCategory: {
      lodging: 0,
      transportation: 0,
      meals: 0,
      entry_fees: 0,
      equipment: 0,
      other: 0,
    },
    byPaidBy: {
      team: 0,
      player: 0,
      pending_reimbursement: 0,
      split: 0,
    },
    count: expenses.length,
  };

  for (const expense of expenses) {
    const amount = parseFloat(expense.amount) || 0;
    summary.total += amount;
    if (expense.category in summary.byCategory) {
      summary.byCategory[expense.category as ExpenseCategory] += amount;
    }
    if (expense.paid_by in summary.byPaidBy) {
      summary.byPaidBy[expense.paid_by as ExpensePaidBy] += amount;
    }
  }

  return { success: true, data: summary };
}

const observedGetExpenseSummary = withAdminObserved(
  'getExpenseSummary',
  { sport: 'golf', feature: 'travel' },
  getExpenseSummaryImpl,
);

export async function getExpenseSummary(itineraryId: string): Promise<{ success: boolean; data?: ExpenseSummary; error?: string }> {
  return observedGetExpenseSummary(itineraryId);
}

/**
 * Upload receipt to Supabase Storage
 */
const ALLOWED_RECEIPT_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'pdf', 'heic']);
const MAX_RECEIPT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

async function uploadExpenseReceiptImpl(
  file: File,
  teamId: string,
  expenseId?: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  const parsedTeamId = uuidSchema.safeParse(teamId);
  if (!parsedTeamId.success) {
    return { success: false, error: 'Invalid team ID.' };
  }
  if (expenseId !== undefined) {
    const parsedExpenseId = uuidSchema.safeParse(expenseId);
    if (!parsedExpenseId.success) {
      return { success: false, error: 'Invalid expense ID.' };
    }
  }

  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    return { success: false, error: 'File too large. Maximum size is 10MB.' };
  }

  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileExt = sanitizedName.split('.').pop()?.toLowerCase();
  if (!fileExt || !ALLOWED_RECEIPT_EXTENSIONS.has(fileExt)) {
    return { success: false, error: 'Invalid file type. Allowed: jpg, jpeg, png, pdf, heic.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Unauthorized' };
  }

  // DS-42: teamId arrived from the client with no ownership check and was used
  // verbatim as the storage prefix. App-layer gate only — the `expense-receipts`
  // bucket does not exist yet (see storage-buckets-tracked.test.ts), so this is
  // hardening a latent path; making the bucket private + signed-URL reads is a
  // separate follow-up (issue #1179), not in scope here.
  const { data: coach } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!coach) {
    return { success: false, error: 'Only coaches can upload receipts' };
  }
  if (!(await validateCoachTeamAccess(supabase, coach.id, parsedTeamId.data, coach.organization_id))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  const fileName = `${parsedTeamId.data}/${expenseId || 'new'}_${Date.now()}.${fileExt}`;

  const { data, error } = await supabase.storage
    .from('expense-receipts')
    .upload(fileName, file, {
      cacheControl: '3600',
      upsert: false,
    });

  if (error) {
    return { success: false, error: 'Failed to upload receipt.' };
  }

  const { data: urlData } = supabase.storage
    .from('expense-receipts')
    .getPublicUrl(data.path);

  return { success: true, url: urlData.publicUrl };
}

const observedUploadExpenseReceipt = withAdminObserved(
  'uploadExpenseReceipt',
  { sport: 'golf', feature: 'travel' },
  uploadExpenseReceiptImpl,
);

export async function uploadExpenseReceipt(
  file: File,
  teamId: string,
  expenseId?: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  return observedUploadExpenseReceipt(file, teamId, expenseId);
}

/**
 * Escape a single CSV cell to RFC-4180 and defuse spreadsheet formula
 * injection. Prefixes a leading apostrophe to any value starting with a
 * formula trigger (= + - @, or a leading tab / carriage return) so Excel/
 * Sheets treat it as text instead of evaluating it. Mirrors
 * src/components/golf/roster/RosterToolbar.tsx:114-120.
 */
function csvCell(value: string): string {
  const cell = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${cell.replace(/"/g, '""')}"`;
}

/**
 * Export expenses to CSV format
 */
async function exportExpensesToCSVImpl(itineraryId: string): Promise<{ success: boolean; csv?: string; error?: string }> {
  const parsed = uuidSchema.safeParse(itineraryId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid itinerary ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach
  const { data: coach } = await supabase
    .from('golf_coaches')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!coach) {
    return { success: false, error: 'Only coaches can manage expenses' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: itinerary, error: itineraryError } = await (supabase as any)
    .from('golf_travel_itineraries')
    .select('team_id, event_name, destination, departure_date')
    .eq('id', parsed.data)
    .single();

  // Same gate, same reasoning as above. PGRST116 here means the itinerary is
  // genuinely gone, which the authorization check below already handles by
  // denying; anything else is a failed read and should say so.
  if (itineraryError && (itineraryError as { code?: string }).code !== 'PGRST116') {
    await logServerError(
      `[travel] itinerary read failed on export — denying access, but this is an outage and not a permissions problem: ${describeError(itineraryError)}`,
      { action: 'travel.exportItineraryLookup', featureArea: 'travel' },
    );
    return { success: false, error: "Couldn't verify this trip's team. Please try again." };
  }

  // DS-42: the coach check above is org-wide (golf_travel_expenses_coach_all
  // joins on organization_id), so without this the export leaks a sibling
  // team's full expense ledger. Same wall as getExpenseSummary above.
  if (!(await callerMayAccessTravelTeam(supabase, user.id, itinerary?.team_id ?? null))) {
    return { success: false, error: 'Not authorized for this team' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: expenses, error } = await (supabase as any)
    .from('golf_travel_expenses')
    .select('*')
    .eq('itinerary_id', parsed.data)
    .order('expense_date', { ascending: true });

  if (error) {
    return { success: false, error: 'Failed to export expenses.' };
  }

  if (!expenses || expenses.length === 0) {
    return { success: false, error: 'No expenses to export.' };
  }

  // Build CSV
  // DS-42: description/vendor_name/notes are coach-entered free text; quoting
  // alone does not stop a spreadsheet from evaluating a leading formula
  // trigger when a colleague opens the export — route every free-text field
  // through csvCell.
  const headers = ['Date', 'Category', 'Description', 'Vendor', 'Amount', 'Paid By', 'Notes'];
  const rows = expenses.map((exp: TravelExpense) => [
    exp.expense_date || '',
    exp.category,
    csvCell(exp.description || ''),
    csvCell(exp.vendor_name || ''),
    exp.amount.toFixed(2),
    exp.paid_by,
    csvCell(exp.notes || ''),
  ]);

  const tripInfo = itinerary
    ? `${csvCell(`# ${itinerary.event_name} - ${itinerary.destination} (${itinerary.departure_date})`)}\n`
    : '';
  const csv = tripInfo + headers.join(',') + '\n' + rows.map((r: string[]) => r.join(',')).join('\n');

  return { success: true, csv };
}

const observedExportExpensesToCSV = withAdminObserved(
  'exportExpensesToCSV',
  { sport: 'golf', feature: 'travel' },
  exportExpensesToCSVImpl,
);

export async function exportExpensesToCSV(itineraryId: string): Promise<{ success: boolean; csv?: string; error?: string }> {
  return observedExportExpensesToCSV(itineraryId);
}

// ============================================================================
// BUDGET TRACKING
// ============================================================================

const budgetSchema = z.object({
  itinerary_id: z.string().uuid(),
  category: expenseCategorySchema,
  budgeted_amount: z.number().nonnegative().max(10_000_000),
});

export interface TravelBudget {
  id: string;
  itinerary_id: string;
  category: ExpenseCategory;
  budgeted_amount: number;
}

/**
 * Set or update budget for a category
 */
async function setBudgetImpl(input: { itinerary_id: string; category: ExpenseCategory; budgeted_amount: number }) {
  try {
    const validatedData = budgetSchema.parse(input);
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!coach) {
      return { success: false, error: 'Only coaches can manage expenses' };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('golf_travel_budgets')
      .upsert({
        itinerary_id: validatedData.itinerary_id,
        category: validatedData.category,
        budgeted_amount: validatedData.budgeted_amount,
      }, {
        onConflict: 'itinerary_id,category',
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: 'Failed to set budget. Please try again.' };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, data };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: 'Invalid budget data.' };
    }
    await logServerError(
      `Unexpected error in setBudget: ${describeError(error)}`,
      { action: 'travel.setBudget', featureArea: 'travel' }
    );
    return formatSafeErrorResponse(error);
  }
}

const observedSetBudget = withAdminObserved(
  'setBudget',
  { sport: 'golf', feature: 'travel' },
  setBudgetImpl,
);

export async function setBudget(input: { itinerary_id: string; category: ExpenseCategory; budgeted_amount: number }) {
  return observedSetBudget(input);
}

/**
 * Get budgets for an itinerary
 */
async function getBudgetsForItineraryImpl(itineraryId: string): Promise<{ success: boolean; data?: TravelBudget[]; error?: string }> {
  const parsed = uuidSchema.safeParse(itineraryId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid itinerary ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('golf_travel_budgets')
    .select('*')
    .eq('itinerary_id', parsed.data);

  if (error) {
    return { success: false, error: 'Failed to fetch budgets.' };
  }

  return { success: true, data: data || [] };
}

const observedGetBudgetsForItinerary = withAdminObserved(
  'getBudgetsForItinerary',
  { sport: 'golf', feature: 'travel' },
  getBudgetsForItineraryImpl,
);

export async function getBudgetsForItinerary(itineraryId: string): Promise<{ success: boolean; data?: TravelBudget[]; error?: string }> {
  return observedGetBudgetsForItinerary(itineraryId);
}

/**
 * The travel itinerary linked to a calendar event (calendar→travel cross-link).
 * The join already exists on the itinerary side (`event_id`); this is the reverse
 * lookup so the event-detail drawer can offer a "View itinerary" affordance.
 * Returns what the event shows of it, or `null` when the event has no linked trip
 * (honest: the caller hides the link entirely). RLS on golf_travel_itineraries
 * already scopes the read to the team; `details` (when it leaves, when it is back,
 * the hotel) is for a coach and the players on the event's list only, as Team Hub's
 * Travel gives them (CAL-C14). A check that fails gives no details.
 */
export type EventItinerary = {
  id: string;
  event_name: string;
  destination: string;
  details: { leaves: { date: string; time: string | null } | null; returns: { date: string; time: string | null } | null; hotel: string | null } | null;
};

async function getItineraryForEventImpl(
  eventId: string,
): Promise<{ success: boolean; data?: EventItinerary | null; error?: string }> {
  const parsed = uuidSchema.safeParse(eventId);
  if (!parsed.success) {
    return { success: false, error: 'Invalid event ID.' };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('golf_travel_itineraries')
    .select('id, event_name, destination, departure_date, departure_time, return_date, return_time, hotel_name')
    .eq('event_id', parsed.data)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    return { success: false, error: 'Failed to look up linked itinerary.' };
  }
  if (!data) return { success: true, data: null };

  const day = (date: string | null, time: string | null) => (date ? { date, time: time ? time.slice(0, 5) : null } : null);
  const { id, event_name, destination } = data;
  const details = (await isOnEventTrip(supabase, user.id, parsed.data))
    ? { leaves: day(data.departure_date, data.departure_time), returns: day(data.return_date, data.return_time), hotel: data.hotel_name?.trim() || null }
    : null;
  return { success: true, data: { id, event_name, destination, details } };
}

/**
 * A coach, or a player on the event's list (an attendance row is what lists them, as in Calendar and Team Hub).
 * A check that doesn't read is reported and answers no: the trip then shows its name and place only.
 */
async function isOnEventTrip(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, eventId: string): Promise<boolean> {
  const [coach, player] = await Promise.all([
    supabase.from('golf_coaches').select('id').eq('user_id', userId).maybeSingle(),
    supabase.from('golf_players').select('id').eq('user_id', userId).maybeSingle(),
  ]);
  if (coach.data) return true;
  const failed = async (error: unknown) => {
    await logServerError(`event trip check didn't read: ${describeError(error)}`, { action: 'getItineraryForEvent', featureArea: 'travel' }, 'warning');
    return false;
  };
  if (player.error) return failed(player.error);
  if (!player.data) return coach.error ? failed(coach.error) : false;
  const { data: listed, error } = await supabase.from('golf_event_attendance').select('id').eq('event_id', eventId).eq('player_id', player.data.id).limit(1).maybeSingle();
  if (error) return failed(error);
  return !!listed;
}

const observedGetItineraryForEvent = withAdminObserved(
  'getItineraryForEvent',
  { sport: 'golf', feature: 'travel' },
  getItineraryForEventImpl,
);

export async function getItineraryForEvent(
  eventId: string,
): Promise<{ success: boolean; data?: EventItinerary | null; error?: string }> {
  return observedGetItineraryForEvent(eventId);
}

// ============================================================================
// TRAVELERS' CLASSES DURING A TRIP (Team Hub's Plan a trip, Travelers step)
// ============================================================================

/** One class a traveler would miss: a class's meetings inside the trip, grouped as the board words them. */
export interface TravelerClass {
  playerId: string;
  /** As the player named it: "CHEM 102 lab". */
  title: string;
  /** The weekdays it meets inside the trip, in the order they come: ["Mon", "Wed"]. */
  days: string[];
  /** In the team's zone: "3:00–4:15 PM", or "11:30 AM–12:45 PM" across noon. */
  time: string;
}

export interface TravelerClassConflicts {
  classes: TravelerClass[];
  /**
   * A read behind this answer failed, so a class may be missing: "no classes" is not a finding. The UI says the check
   * could not run rather than showing an all-clear.
   */
  partial: boolean;
}

const travelerClassesSchema = z.object({
  teamId: z.string().uuid(),
  playerIds: z.array(z.string().uuid()).max(80),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fromTime: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
  toTime: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
});

/** A trip longer than this is not checked: the answer would be a wall of meetings, and nobody travels for six weeks. */
const MAX_TRIP_DAYS = 45;
const MAX_CLASSES_PER_TRAVELER = 8;
const PARALLEL_TRAVELERS = 5;

/**
 * Which of the chosen travelers have a class meeting during the trip. A COACH's read, scoped three ways: the coach must be
 * staffed on the team, every traveler must be on that team's active roster, and only the class itself leaves the server
 * (the player's id, the class's name, its weekdays and its hours): no name, no avatar, no instructor, room or other busy
 * time. It asks the availability layer the Calendar's conflict check asks ("when is this player in class?"), so a class's
 * term, its synced meetings, academic breaks and the team's zone are decided in one place.
 */
async function getTravelerClassConflictsImpl(
  input: z.input<typeof travelerClassesSchema>,
): Promise<{ success: boolean; data?: TravelerClassConflicts; error?: string }> {
  try {
    const v = travelerClassesSchema.parse(input);
    if (v.toDate < v.fromDate) return { success: false, error: 'The return can’t be before the departure.' };
    const utcMs = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
    if ((utcMs(v.toDate) - utcMs(v.fromDate)) / 86_400_000 >= MAX_TRIP_DAYS) {
      return { success: false, error: `That trip runs longer than ${MAX_TRIP_DAYS} days, so its classes aren’t checked.` };
    }
    const travelerIds = [...new Set(v.playerIds)];
    if (travelerIds.length === 0) return { success: true, data: { classes: [], partial: false } };

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (coachError) {
      await logServerError(
        `travel coach lookup failed: ${describeError(coachError)}`,
        { action: 'travel.getTravelerClassConflicts', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't verify your coach access just now. Please try again." };
    }
    if (!coach) return { success: false, error: 'Only coaches can check a trip’s classes.' };
    if (!(await validateCoachTeamAccess(supabase, coach.id, v.teamId, coach.organization_id))) {
      return { success: false, error: 'You don’t have access to this team.' };
    }

    // Every traveler must be on this team's active roster: an id list is never trusted on its own.
    const { data: members, error: membersError } = await supabase
      .from('golf_team_members')
      .select('player_id')
      .eq('team_id', v.teamId)
      .eq('status', 'active')
      .in('player_id', travelerIds);
    if (membersError) {
      await logServerError(
        `travelers' roster read failed: ${describeError(membersError)}`,
        { action: 'travel.getTravelerClassConflicts', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't read the roster just now. Please try again." };
    }
    const onTeam = new Set((members ?? []).map((m) => m.player_id));
    if (travelerIds.some((id) => !onTeam.has(id))) {
      return { success: false, error: 'Some of those players aren’t on this team.' };
    }
    const { data: accounts, error: accountsError } = await supabase.from('golf_players').select('id, user_id').in('id', travelerIds);
    if (accountsError) {
      await logServerError(
        `travelers' account read failed: ${describeError(accountsError)}`,
        { action: 'travel.getTravelerClassConflicts', featureArea: 'travel' },
        'warning',
      );
      return { success: false, error: "Couldn't read the travelers just now. Please try again." };
    }

    const { getUserBusyPeriodsWithStatus, periodsOverlap, resolveTeamTimeZone } = await import('@/lib/calendar/availability');
    const { wallClockInZone } = await import('@/lib/golf/timezone');
    const tz = await resolveTeamTimeZone([v.teamId], supabase, 'travel.getTravelerClassConflicts');

    // The trip in the team's wall clock: its first day from the departure time (or midnight) to its last day's return time
    // (or the end of that day). A class that ended before the bus left, or starts after the team is back, is not missed.
    const dayOf = (d: string) => {
      const [y, m, dd] = d.split('-').map(Number);
      return new Date(y!, m! - 1, dd!);
    };
    const nextMidnight = (d: string) => {
      const day = dayOf(d);
      day.setDate(day.getDate() + 1);
      return wallClockInZone(day, '00:00', tz);
    };
    const start = wallClockInZone(dayOf(v.fromDate), v.fromTime ?? '00:00', tz);
    let end = v.toTime ? wallClockInZone(dayOf(v.toDate), v.toTime, tz) : nextMidnight(v.toDate);
    if (!(end > start)) end = nextMidnight(v.toDate);

    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' });
    const clock = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
    const parts = (d: Date) => {
      const p = clock.formatToParts(d);
      const at = (t: string) => p.find((x) => x.type === t)?.value ?? '';
      return { hm: `${at('hour')}:${at('minute')}`, period: at('dayPeriod').toUpperCase() };
    };
    const hours = (a: Date, b: Date) => {
      const s = parts(a);
      const e = parts(b);
      return s.period === e.period ? `${s.hm}–${e.hm} ${e.period}` : `${s.hm} ${s.period}–${e.hm} ${e.period}`;
    };

    // A traveler the read did not return could not be asked about, which is not the same as having no class.
    let partial = (accounts ?? []).length < travelerIds.length;
    const classes: TravelerClass[] = [];
    // A player with no account has no classes: the classes are written by the player's own session.
    const people = (accounts ?? []).filter((a): a is { id: string; user_id: string } => Boolean(a.user_id));
    for (let i = 0; i < people.length; i += PARALLEL_TRAVELERS) {
      const batch = await Promise.all(
        people.slice(i, i + PARALLEL_TRAVELERS).map(async (a) => {
          const res = await getUserBusyPeriodsWithStatus(a.user_id, start, end, supabase);
          return { playerId: a.id, res };
        }),
      );
      for (const { playerId, res } of batch) {
        if (res.partial) partial = true;
        const groups = new Map<string, TravelerClass>();
        for (const period of res.periods) {
          if (period.type !== 'class' || !periodsOverlap({ start, end }, period)) continue;
          const time = hours(period.start, period.end);
          const key = `${period.title ?? ''}|${time}`;
          const day = weekday.format(period.start);
          const group = groups.get(key);
          if (!group) groups.set(key, { playerId, title: period.title?.trim() || 'a class', days: [day], time });
          else if (!group.days.includes(day)) group.days.push(day);
        }
        classes.push(...[...groups.values()].slice(0, MAX_CLASSES_PER_TRAVELER));
      }
    }
    return { success: true, data: { classes, partial } };
  } catch (error) {
    if (error instanceof z.ZodError) return { success: false, error: 'Those trip dates or travelers couldn’t be read.' };
    await logServerError(
      `Unexpected error in getTravelerClassConflicts: ${describeError(error)}`,
      { action: 'travel.getTravelerClassConflicts', featureArea: 'travel' },
    );
    return { success: false, error: 'Failed to check the travelers’ classes.' };
  }
}

const observedGetTravelerClassConflicts = withAdminObserved(
  'getTravelerClassConflicts',
  { sport: 'golf', feature: 'travel' },
  getTravelerClassConflictsImpl,
);

export async function getTravelerClassConflicts(
  input: z.input<typeof travelerClassesSchema>,
): Promise<{ success: boolean; data?: TravelerClassConflicts; error?: string }> {
  return observedGetTravelerClassConflicts(input);
}

// ============================================================================
// WHO IS ON A TRIP (Team Hub's Plan a trip and Edit travelers)
// ============================================================================

const tripTravelersSchema = z.object({
  tripId: z.string().uuid(),
  wholeTeam: z.boolean(),
  playerIds: z.array(z.string().uuid()).max(80),
});

type SetTripTravelersRpc = (
  fn: 'set_golf_trip_travelers',
  args: { p_trip_id: string; p_whole_team: boolean; p_player_ids: string[] },
) => PromiseLike<{ error: { code?: string; message?: string } | null }>;

/**
 * Saves a trip's own travelers: the whole team, or a list of players. A coach staffed on the trip's team may, and every
 * player must be on that team's active roster. The calendar event's invitees are left as they are.
 *
 * `kept: false` means the list has nowhere to go yet (20261223080100 isn't applied here): the trip goes on as it was, and
 * the caller says so where that isn't what the coach asked for.
 */
async function setGolfTripTravelersImpl(
  input: z.input<typeof tripTravelersSchema>,
): Promise<{ success: boolean; data?: { kept: boolean }; error?: string }> {
  const ctx = { action: 'travel.setGolfTripTravelers', featureArea: 'travel' } as const;
  try {
    const v = tripTravelersSchema.parse(input);
    const playerIds = v.wholeTeam ? [] : [...new Set(v.playerIds)];
    if (!v.wholeTeam && playerIds.length === 0) return { success: false, error: 'Choose at least one player, or pick Whole team.' };

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (coachError) {
      await logServerError(`travel coach lookup failed: ${describeError(coachError)}`, ctx, 'warning');
      return { success: false, error: "Couldn't verify your coach access just now. Please try again." };
    }
    if (!coach) return { success: false, error: 'Only coaches can choose who travels.' };

    const { data: trip, error: tripError } = await supabase.from('golf_travel_itineraries').select('team_id').eq('id', v.tripId).maybeSingle();
    if (tripError) {
      await logServerError(`travel itinerary read failed: ${describeError(tripError)}`, ctx, 'warning');
      return { success: false, error: "Couldn't load that trip just now. Please try again." };
    }
    if (!trip) return { success: false, error: 'That trip is no longer there.' };
    if (!(await validateCoachTeamAccess(supabase, coach.id, trip.team_id, coach.organization_id))) {
      return { success: false, error: 'You don’t have access to this team.' };
    }

    if (playerIds.length > 0) {
      const { data: members, error: membersError } = await supabase
        .from('golf_team_members')
        .select('player_id')
        .eq('team_id', trip.team_id)
        .eq('status', 'active')
        .in('player_id', playerIds);
      if (membersError) {
        await logServerError(`travelers' roster read failed: ${describeError(membersError)}`, ctx, 'warning');
        return { success: false, error: "Couldn't read the roster just now. Please try again." };
      }
      const onTeam = new Set((members ?? []).map((m) => m.player_id));
      if (playerIds.some((id) => !onTeam.has(id))) return { success: false, error: 'Some of those players aren’t on this team.' };
    }

    const { error } = await (supabase as unknown as { rpc: SetTripTravelersRpc }).rpc('set_golf_trip_travelers', {
      p_trip_id: v.tripId,
      p_whole_team: v.wholeTeam,
      p_player_ids: playerIds,
    });
    if (error?.code === 'PGRST202') return { success: true, data: { kept: false } };
    if (error) {
      await logServerError(`trip travelers save failed: ${describeError(error)}`, ctx);
      return { success: false, error: 'Couldn’t save who’s traveling. Please try again.' };
    }

    revalidatePath('/golf/dashboard/team-hub');
    return { success: true, data: { kept: true } };
  } catch (error) {
    if (error instanceof z.ZodError) return { success: false, error: 'Those travelers couldn’t be read.' };
    await logServerError(`Unexpected error in setGolfTripTravelers: ${describeError(error)}`, ctx);
    return { success: false, error: 'Couldn’t save who’s traveling. Please try again.' };
  }
}

const observedSetGolfTripTravelers = withAdminObserved(
  'setGolfTripTravelers',
  { demoSafe: true, sport: 'golf', feature: 'travel' },
  setGolfTripTravelersImpl,
);

export async function setGolfTripTravelers(
  input: z.input<typeof tripTravelersSchema>,
): Promise<{ success: boolean; data?: { kept: boolean }; error?: string }> {
  return observedSetGolfTripTravelers(input);
}
