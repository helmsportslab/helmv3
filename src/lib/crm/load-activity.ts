import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import type { Json } from '@/lib/types';
import {
  findWaiting, type BookingRow, type CoachRef, type LogRow, type ReplyRow, type RequestRow, type VisitRow, type WaitingItem,
} from './activity-model';

/**
 * Reads what `activity-model.ts` works on. The callers check that the person is
 * an admin, or are a cron job: `golf_demo_sessions` denies every signed-in user.
 */
type Admin = ReturnType<typeof createAdminClient>;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row, or an error: a list with a source missing would look complete. */
export async function loadAll<T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const { data, error } = await fetchAllRowsResult<T>(page);
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data ?? [];
}

function textAt(json: Json | null, key: string): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const value = json[key];
  return typeof value === 'string' ? value : null;
}

/** Everything a person sent us or did, plus the coaches to match it against. Automated visits are left out. */
export async function loadInbound(admin: Admin) {
  const [requests, replies, visits, coaches, closings, bookings] = await Promise.all([
    loadAll<RequestRow>('demo requests', (from, to) =>
      admin
        .from('demo_requests')
        .select('id, email, name, organization, phone, message, status, created_at, crm_coach_id')
        .order('id', { ascending: true })
        .range(from, to) as Page<RequestRow>),
    loadAll<Omit<ReplyRow, 'handled_at'> & { raw_payload: Json | null }>('replies', (from, to) =>
      admin
        .from('crm_replies')
        .select('id, coach_id, from_address, subject, body_text, received_at, message_id, raw_payload')
        .order('id', { ascending: true })
        .range(from, to)),
    loadAll<Omit<VisitRow, 'handled_at'> & { metadata: Json | null }>('demo visits', (from, to) =>
      admin
        .from('golf_demo_sessions')
        .select('id, email, name, school, entered_at, crm_coach_id, metadata')
        .or('traffic_quality.is.null,traffic_quality.neq.automated')
        .order('id', { ascending: true })
        .range(from, to)),
    loadAll<Omit<CoachRef, 'is_archived' | 'closed_at'> & { is_archived: boolean | null; archived_at: string | null }>('coaches', (from, to) =>
      admin
        .from('crm_coaches')
        .select('id, name, email, status, is_archived, archived_at')
        .order('id', { ascending: true })
        .range(from, to)),
    loadAll<{ id: string; coach_id: string; changed_at: string }>('won and lost dates', (from, to) =>
      admin
        .from('crm_stage_transitions')
        .select('id, coach_id, changed_at')
        .in('to_status', ['won', 'lost'])
        .order('changed_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)),
    loadAll<BookingRow>('meetings', (from, to) =>
      fromUntyped(admin, 'crm_events')
        .select('id, coach_id, booked_at, created_at')
        .not('coach_id', 'is', null)
        .in('event_type', ['demo', 'meeting'])
        .neq('status', 'cancelled')
        .order('id', { ascending: true })
        .range(from, to) as Page<BookingRow>),
  ]);
  // Oldest first, so the last one to land in the map is the newest.
  const closedAt = new Map(closings.map((c) => [c.coach_id, c.changed_at] as const));
  return {
    requests,
    bookings,
    replies: replies.map(({ raw_payload, ...r }): ReplyRow => ({ ...r, handled_at: textAt(raw_payload, 'handled_at') })),
    visits: visits.map(({ metadata, ...v }): VisitRow => ({ ...v, handled_at: textAt(metadata, 'handled_at') })),
    coaches: coaches.map(({ archived_at, is_archived, ...c }): CoachRef => ({
      ...c,
      is_archived: is_archived === true,
      closed_at: is_archived ? archived_at : c.status === 'won' || c.status === 'lost' ? closedAt.get(c.id) ?? null : null,
    })),
  };
}

export function loadContactLog(admin: Admin): Promise<LogRow[]> {
  return loadAll<LogRow>('sent email', (from, to) =>
    admin
      .from('crm_contact_log')
      .select('id, coach_id, contact_type, contact_date, subject, notes')
      .order('id', { ascending: true })
      .range(from, to));
}

/** The people the Inbox lists under "Needs you". The morning email uses it too, so the two agree. */
export async function loadWaiting(admin: Admin): Promise<WaitingItem[]> {
  const [inbound, logs] = await Promise.all([loadInbound(admin), loadContactLog(admin)]);
  const waiting = findWaiting({ ...inbound, logs });
  const asked = waiting.filter((w) => w.stop).map((w) => w.email.trim().toLowerCase());
  if (asked.length === 0) return waiting;
  const listed = new Set<string>();
  for (const batch of chunkIds(asked)) {
    const { data, error } = await admin.from('crm_email_suppressions').select('email').in('email', batch);
    if (error) throw new Error(`Could not read the do-not-email list: ${error.message}`);
    for (const row of data) listed.add(row.email.trim().toLowerCase());
  }
  return waiting.map((w) => (w.stop && !listed.has(w.email.trim().toLowerCase()) ? { ...w, unlisted: true } : w));
}
