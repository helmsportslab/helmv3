import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import type { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { formatWith, isoDay } from '../lib/dates';

/**
 * RSVP counts for a player's screens, without reading teammates' rows.
 *
 * Migration 20261017102000 narrows golf_event_attendance so a player reads only their own row; the counts a player
 * sees ("5 of 6 going", "6 players", D2-8's "a meeting with no invitees is the coach's own") come from
 * `golf_event_attendance_counts(p_event_ids)` instead, which returns numbers only, for the caller's own teams. The
 * buckets mirror `rsvpOf` (data/calendar.ts): maybe/tentative count in `invited` only.
 *
 * The migration is applied in production (2026-11-15). Should the function go missing (PostgREST PGRST202, Postgres
 * 42883) the result is still `missing` and each caller falls back to the direct read, which since the migration
 * returns a player only their own rows; Sentry pages on that error (no ignore any more). Any other failure is a
 * failed read (`error`).
 */
export interface ChAttendanceCounts {
  invited: number;
  accepted: number;
  declined: number;
  pending: number;
  /** Rows the coach's invitation wrote (`notified_at`): zero means the event is open to the whole team. */
  coachInvited: number;
}

export type ChAttendanceCountsResult =
  | { kind: 'ok'; byEvent: Map<string, ChAttendanceCounts> }
  | { kind: 'missing' }
  | { kind: 'error'; error: unknown };

type Client = Awaited<ReturnType<typeof createClient>>;

const NOT_DEPLOYED = new Set(['PGRST202', '42883']);

/**
 * How many each meeting invites, for D2-8 when a player's own replies didn't load: from the counts function or, until
 * migration 20261017102000 is applied, from the invite rows. Null when neither could be read (`onError` gets the error);
 * the caller then hides the meetings (playerSeesMeeting fails closed).
 */
export async function loadInvitedCounts(supabase: Client, ids: string[], onError: (error: unknown) => void): Promise<Map<string, number> | null> {
  if (!ids.length) return new Map();
  const counts = await loadAttendanceCounts(supabase, ids);
  if (counts.kind === 'ok') return new Map(ids.map((id) => [id, counts.byEvent.get(id)?.invited ?? 0]));
  if (counts.kind === 'error') {
    onError(counts.error);
    return null;
  }
  const byEvent = new Map(ids.map((id) => [id, 0]));
  for (const chunk of chunkIds([...new Set(ids)])) {
    // A chunk of meetings' invitees can pass the row cap, so it is paged.
    const { data, error } = await fetchAllRowsResult((from, to) => supabase.from('golf_event_attendance').select('id, event_id').in('event_id', chunk).order('id', { ascending: true }).range(from, to));
    if (error) {
      onError(error);
      return null;
    }
    for (const row of data ?? []) byEvent.set(row.event_id, (byEvent.get(row.event_id) ?? 0) + 1);
  }
  return byEvent;
}

/**
 * The player's own attendance rows for these events, by event (`player_id` is checked again, so a teammate's row, which
 * RLS returns until migration 20261017102000, never counts as theirs). Null when the read failed (`onError` gets it).
 */
export async function loadOwnRows(supabase: Client, ids: string[], playerId: string, onError: (error: unknown) => void): Promise<Map<string, string | null> | null> {
  const own = new Map<string, string | null>();
  for (const chunk of chunkIds([...new Set(ids)])) {
    const { data, error } = await supabase.from('golf_event_attendance').select('event_id, player_id, status').in('event_id', chunk).eq('player_id', playerId).limit(1000);
    if (error) {
      onError(error);
      return null;
    }
    for (const row of data ?? []) if (row.player_id === playerId) own.set(row.event_id, row.status);
  }
  return own;
}

/** Every requested event the caller may see has a row (all zeros when nobody is invited); an absent id reads as zero. */
export async function loadAttendanceCounts(supabase: Client, eventIds: string[]): Promise<ChAttendanceCountsResult> {
  const ids = [...new Set(eventIds)];
  if (!ids.length) return { kind: 'ok', byEvent: new Map() };
  // One POST body, not a query string, so no .in() URL-length chunking is needed.
  const { data, error } = await supabase.rpc('golf_event_attendance_counts', { p_event_ids: ids });
  if (error) {
    const code = (error as { code?: string }).code;
    return code && NOT_DEPLOYED.has(code) ? { kind: 'missing' } : { kind: 'error', error };
  }
  const byEvent = new Map<string, ChAttendanceCounts>();
  for (const r of data ?? []) {
    byEvent.set(r.event_id, { invited: r.invited ?? 0, accepted: r.accepted ?? 0, declined: r.declined ?? 0, pending: r.pending ?? 0, coachInvited: r.coach_invited ?? 0 });
  }
  return { kind: 'ok', byEvent };
}

/** One player's season at practice: of the practices their attendance was marked at, how many they came to, and the days they missed. */
export interface ChPracticeAttendance {
  /** Practices this player was marked at. One with no mark for them is not counted either way. */
  taken: number;
  /** Present or late. */
  attended: number;
  /** "Sep 4", oldest first, in the team's zone. */
  missed: string[];
}

type MarkRow = { player_id: string; attendance_status: string | null; checked_in: boolean | null; checked_in_at: string | null; event: { start_time: string } | null };

/**
 * practice-49: every player's practice attendance since `seasonFrom` (the team's own 1 August, `seasonStartDate`), for the coach's
 * Roster. Cancelled practices and ones still to come are left out. Null when it didn't load (`onError` gets the error).
 */
export async function loadPracticeAttendance(
  supabase: Client,
  input: { teamId: string; seasonFrom: string; tz: string; now: Date },
  onError: (error: unknown) => void,
): Promise<Map<string, ChPracticeAttendance> | null> {
  // A day early in the read, then by the team's own calendar below: a zone ahead of UTC starts 1 August before UTC does.
  const since = new Date(Date.parse(`${input.seasonFrom}T00:00:00Z`) - 86_400_000).toISOString();
  const { data, error } = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_event_attendance')
      .select('id, player_id, attendance_status, checked_in, checked_in_at, event:golf_events!inner(start_time, event_type, team_id, cancelled_at)')
      .eq('event.team_id', input.teamId)
      .eq('event.event_type', 'practice')
      .is('event.cancelled_at', null)
      .gte('event.start_time', since)
      .lte('event.start_time', input.now.toISOString())
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (error) {
    onError(error);
    return null;
  }
  const out = new Map<string, ChPracticeAttendance>();
  const rows = ((data ?? []) as unknown as MarkRow[]).filter((r) => r.event && isoDay(r.event.start_time, input.tz) >= input.seasonFrom);
  rows.sort((a, b) => a.event!.start_time.localeCompare(b.event!.start_time));
  for (const r of rows) {
    // The mark as attendance.ts records it; rows from before the mark's own column fall back to the check-in ones.
    const came = r.attendance_status === 'present' || r.attendance_status === 'late' || (r.attendance_status === null && r.checked_in === true);
    const missed = r.attendance_status === 'no_show' || (r.attendance_status === null && r.checked_in !== true && r.checked_in_at !== null);
    if (!came && !missed) continue;
    const mine = out.get(r.player_id) ?? { taken: 0, attended: 0, missed: [] };
    mine.taken += 1;
    if (came) mine.attended += 1;
    else mine.missed.push(formatWith(new Date(r.event!.start_time), { month: 'short', day: 'numeric', timeZone: input.tz }));
    out.set(r.player_id, mine);
  }
  return out;
}
