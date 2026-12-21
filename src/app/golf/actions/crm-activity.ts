'use server';

/**
 * The CRM's Activity screen: who is waiting for an answer, and everything sent
 * and received in one list. The rules live in `lib/crm/activity-model.ts`.
 *
 * `golf_demo_sessions` and `crm_unmatched_inbound` deny every signed-in user,
 * so these actions check the admin role and then read with the service role.
 * Visits marked `automated` (mail filters opening our links) are left out.
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerException } from '@/lib/server-error-logger';
import { requireCrmAdmin } from '@/lib/crm/require-crm-admin';
import { addressOf, classifyUnmatched } from '@/lib/crm/unmatched-mail';
import {
  buildActivity,
  coachLookup,
  findWaiting,
  type ActivityRow,
  type CoachRef,
  type LogRow,
  type ReplyRow,
  type RequestRow,
  type VisitRow,
  type WaitingItem,
  type WaitingKind,
} from '@/lib/crm/activity-model';
import type { Json } from '@/lib/types';

type Admin = ReturnType<typeof createAdminClient>;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOG_COLUMNS = 'id, coach_id, contact_type, contact_date, subject, notes';

function fail(error: unknown, action: string): never {
  void logServerException(error, {
    action: `crm_activity.${action}`,
    source: 'server_action',
    sport: 'golf',
    featureArea: 'crm',
  });
  throw error instanceof Error ? error : new Error('The CRM activity request failed');
}

async function all<T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const { data, error } = await fetchAllRowsResult<T>(page);
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data ?? [];
}

function textAt(json: Json | null, key: string): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const value = json[key];
  return typeof value === 'string' ? value : null;
}

/** Everything a person sent us or did, plus the coaches to match it against. */
async function loadInbound(admin: Admin) {
  const [requests, replies, visits, coaches] = await Promise.all([
    all<RequestRow>('demo requests', (from, to) =>
      admin
        .from('demo_requests')
        .select('id, email, name, organization, phone, message, status, created_at, crm_coach_id')
        .order('id', { ascending: true })
        .range(from, to) as Page<RequestRow>),
    all<Omit<ReplyRow, 'handled_at'> & { raw_payload: Json | null }>('replies', (from, to) =>
      admin
        .from('crm_replies')
        .select('id, coach_id, from_address, subject, body_text, received_at, message_id, raw_payload')
        .order('id', { ascending: true })
        .range(from, to)),
    all<Omit<VisitRow, 'handled_at'> & { metadata: Json | null }>('demo visits', (from, to) =>
      admin
        .from('golf_demo_sessions')
        .select('id, email, name, school, entered_at, crm_coach_id, metadata')
        .or('traffic_quality.is.null,traffic_quality.neq.automated')
        .order('id', { ascending: true })
        .range(from, to)),
    all<CoachRef>('coaches', (from, to) =>
      admin.from('crm_coaches').select('id, name, email, status').order('id', { ascending: true }).range(from, to)),
  ]);
  return {
    requests,
    replies: replies.map(({ raw_payload, ...r }): ReplyRow => ({
      ...r, handled_at: textAt(raw_payload, 'handled_at'),
    })),
    visits: visits.map(({ metadata, ...v }): VisitRow => ({ ...v, handled_at: textAt(metadata, 'handled_at') })),
    coaches,
  };
}

export async function getWaiting(): Promise<WaitingItem[]> {
  await requireCrmAdmin();
  try {
    const admin = createAdminClient();
    const inbound = await loadInbound(admin);
    const find = coachLookup(inbound.coaches);
    const involved = new Set(
      [
        ...inbound.requests.map((r) => find(r.crm_coach_id, r.email)),
        ...inbound.replies.map((r) => find(r.coach_id, r.from_address)),
        ...inbound.visits.map((v) => find(v.crm_coach_id, v.email)),
      ].flatMap((c) => (c ? [c.id] : [])),
    );
    const logs = await Promise.all(
      chunkIds([...involved]).map((ids) =>
        all<LogRow>('contact history', (from, to) =>
          admin.from('crm_contact_log').select(LOG_COLUMNS).in('coach_id', ids).order('id', { ascending: true }).range(from, to))),
    );
    return findWaiting({ ...inbound, logs: logs.flat() });
  } catch (error) {
    fail(error, 'getWaiting');
  }
}

export async function getActivity(): Promise<ActivityRow[]> {
  await requireCrmAdmin();
  try {
    const admin = createAdminClient();
    const [inbound, logs, mail] = await Promise.all([
      loadInbound(admin),
      all<LogRow>('sent email', (from, to) =>
        admin.from('crm_contact_log').select(LOG_COLUMNS).order('id', { ascending: true }).range(from, to)),
      all<{ id: string; from_address: string; subject: string | null; received_at: string }>('other mail', (from, to) =>
        admin
          .from('crm_unmatched_inbound')
          .select('id, from_address, subject, received_at')
          // Mail filed under a coach is already here as that coach's reply.
          .is('promoted_coach_id', null)
          .order('id', { ascending: true })
          .range(from, to)),
    ]);
    return buildActivity({
      ...inbound,
      logs,
      mail: mail
        .filter((m) => classifyUnmatched(m) !== 'bulk')
        .map((m) => ({ id: m.id, from: addressOf(m.from_address), subject: m.subject, received_at: m.received_at })),
    });
  } catch (error) {
    fail(error, 'getActivity');
  }
}

/**
 * Takes someone off the waiting list without logging a contact, because none
 * happened in the CRM: they were answered elsewhere, or they are not a lead.
 */
export async function markHandled(kind: WaitingKind, id: string, outcome: 'answered' | 'not_a_lead'): Promise<void> {
  const { userId } = await requireCrmAdmin();
  try {
    if (!UUID.test(id)) throw new Error('Invalid entry');
    const admin = createAdminClient();
    const now = new Date().toISOString();
    if (kind === 'request') {
      const { error } = await admin
        .from('demo_requests')
        .update(outcome === 'answered'
          ? { status: 'contacted', contacted_at: now, contacted_by: userId }
          : { status: 'declined', notes: 'Not a lead' })
        .eq('id', id);
      if (error) throw new Error(`Could not update the request: ${error.message}`);
      return;
    }

    const stamp = { handled_at: now, handled_as: outcome };
    if (kind === 'reply') {
      const { data, error } = await admin.from('crm_replies').select('raw_payload').eq('id', id).single();
      if (error) throw new Error(`Could not find the reply: ${error.message}`);
      const { error: saveError } = await admin
        .from('crm_replies')
        .update({ is_read: true, raw_payload: { ...asObject(data.raw_payload), ...stamp } })
        .eq('id', id);
      if (saveError) throw new Error(`Could not update the reply: ${saveError.message}`);
      return;
    }

    // Every visit by that person, or the one before it would take its place.
    const { data: visit, error } = await admin.from('golf_demo_sessions').select('email').eq('id', id).single();
    if (error) throw new Error(`Could not find the visit: ${error.message}`);
    const { data: visits, error: listError } = await admin
      .from('golf_demo_sessions')
      .select('id, metadata')
      .eq('email', visit.email)
      .order('entered_at', { ascending: false })
      .range(0, 199);
    if (listError) throw new Error(`Could not load the visits: ${listError.message}`);
    for (const v of visits) {
      const { error: saveError } = await admin
        .from('golf_demo_sessions')
        .update({ metadata: { ...asObject(v.metadata), ...stamp } })
        .eq('id', v.id);
      if (saveError) throw new Error(`Could not update the visit: ${saveError.message}`);
    }
  } catch (error) {
    fail(error, 'markHandled');
  }
}

function asObject(json: Json | null): Record<string, Json | undefined> {
  return json && typeof json === 'object' && !Array.isArray(json) ? json : {};
}

/** Adds someone who asked for or toured the demo as a new lead. Returns the coach. */
export async function addLeadToCrm(kind: 'request' | 'visit', id: string): Promise<string> {
  await requireCrmAdmin();
  try {
    if (!UUID.test(id)) throw new Error('Invalid entry');
    const admin = createAdminClient();
    const lead = kind === 'request' ? await requestLead(admin, id) : await visitLead(admin, id);
    const email = lead.email.trim().toLowerCase();

    const { data: known, error: lookupError } = await admin
      .from('crm_coaches')
      .select('id')
      .ilike('email', email.replace(/[\\%_]/g, (c) => `\\${c}`))
      .limit(1);
    if (lookupError) throw new Error(`Could not check the CRM: ${lookupError.message}`);
    let coachId = known[0]?.id;
    if (!coachId) {
      const { data: created, error } = await admin
        .from('crm_coaches')
        .insert({
          name: lead.name ?? email.split('@')[0] ?? 'Unknown',
          email,
          phone: lead.phone,
          school: lead.school ?? email.split('@')[1]?.split('.')[0] ?? 'Unknown',
          conference: 'Unknown',
          division: 'D3',
          program: 'both',
          status: 'new_lead',
          source: 'website',
          notes: lead.note,
        })
        .select('id')
        .single();
      if (error) throw new Error(`Could not add the coach: ${error.message}`);
      coachId = created.id;
    }
    // Still waiting for an answer, so only the link changes, not the status.
    const { error: linkError } = kind === 'request'
      ? await admin.from('demo_requests').update({ crm_coach_id: coachId }).eq('id', id)
      : await admin.from('golf_demo_sessions').update({ crm_coach_id: coachId }).eq('id', id);
    if (linkError) throw new Error(`Added the coach, but could not link them: ${linkError.message}`);
    return coachId;
  } catch (error) {
    fail(error, 'addLeadToCrm');
  }
}

interface Lead { email: string; name: string | null; school: string | null; phone: string | null; note: string }

async function requestLead(admin: Admin, id: string): Promise<Lead> {
  const { data, error } = await admin.from('demo_requests').select('email, name, organization, phone, message').eq('id', id).single();
  if (error) throw new Error(`Could not find the request: ${error.message}`);
  return {
    email: data.email, name: data.name, school: data.organization, phone: data.phone,
    note: data.message ? `Asked for a demo: ${data.message}` : 'Asked for a demo on the website',
  };
}

async function visitLead(admin: Admin, id: string): Promise<Lead> {
  const { data, error } = await admin.from('golf_demo_sessions').select('email, name, school').eq('id', id).single();
  if (error) throw new Error(`Could not find the visit: ${error.message}`);
  return { ...data, phone: null, note: 'Toured the self-serve demo' };
}
