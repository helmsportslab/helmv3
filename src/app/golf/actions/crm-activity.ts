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
import { logServerException } from '@/lib/server-error-logger';
import { stopEmailing } from '@/lib/crm/do-not-email';
import { LEAD_EMAIL } from '@/lib/crm/lead-email';
import { loadAll, loadContactLog, loadInbound, loadWaiting } from '@/lib/crm/load-activity';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { addressOf, classifyUnmatched } from '@/lib/crm/unmatched-mail';
import {
  buildActivity,
  openFromSamePerson,
  type ActivityRow,
  type WaitingItem,
  type WaitingKind,
} from '@/lib/crm/activity-model';
import type { Json } from '@/lib/types';

type Admin = ReturnType<typeof createAdminClient>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(error: unknown, action: string): never {
  void logServerException(error, {
    action: `crm_activity.${action}`,
    source: 'server_action',
    sport: 'golf',
    featureArea: 'crm',
  });
  throw error instanceof Error ? error : new Error('The CRM activity request failed');
}

export async function getWaiting(): Promise<WaitingItem[]> {
  await requireAdmin();
  try {
    return await loadWaiting(createAdminClient());
  } catch (error) {
    fail(error, 'getWaiting');
  }
}

export async function getActivity(): Promise<ActivityRow[]> {
  await requireAdmin();
  try {
    const admin = createAdminClient();
    const [inbound, logs, mail] = await Promise.all([
      loadInbound(admin),
      loadContactLog(admin),
      loadAll<{ id: string; from_address: string; subject: string | null; received_at: string }>('other mail', (from, to) =>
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

const KINDS: readonly WaitingKind[] = ['request', 'reply', 'visit'];
const OUTCOMES: readonly string[] = ['answered', 'not_a_lead'];

/**
 * Takes someone off the waiting list without logging a contact, because none
 * happened in the CRM: they were answered elsewhere, or they are not a lead.
 */
export async function markHandled(kind: WaitingKind, id: string, outcome: 'answered' | 'not_a_lead'): Promise<void> {
  const { userId } = await requireAdmin();
  try {
    if (!UUID.test(id) || !KINDS.includes(kind) || !OUTCOMES.includes(outcome)) throw new Error('Invalid entry');
    const admin = createAdminClient();
    const open = openFromSamePerson(await loadInbound(admin), kind, id);
    if (!open) throw new Error('That entry is no longer there');
    const now = new Date().toISOString();
    const stamp = { handled_at: now, handled_as: outcome };

    for (const requestId of open.requests) {
      const { error } = await admin
        .from('demo_requests')
        .update(outcome === 'answered' ? { status: 'contacted', contacted_at: now, contacted_by: userId } : { status: 'declined' })
        .eq('id', requestId);
      if (error) throw new Error(`Could not update the request: ${error.message}`);
    }
    for (const replyId of open.replies) {
      const { data, error } = await admin.from('crm_replies').select('raw_payload').eq('id', replyId).single();
      if (error) throw new Error(`Could not find the reply: ${error.message}`);
      const { error: saveError } = await admin
        .from('crm_replies')
        .update({ is_read: true, raw_payload: { ...asObject(data.raw_payload), ...stamp } })
        .eq('id', replyId);
      if (saveError) throw new Error(`Could not update the reply: ${saveError.message}`);
    }
    for (const visitId of open.visits) {
      const { data, error } = await admin.from('golf_demo_sessions').select('metadata').eq('id', visitId).single();
      if (error) throw new Error(`Could not find the visit: ${error.message}`);
      const { error: saveError } = await admin
        .from('golf_demo_sessions')
        .update({ metadata: { ...asObject(data.metadata), ...stamp } })
        .eq('id', visitId);
      if (saveError) throw new Error(`Could not update the visit: ${saveError.message}`);
    }
  } catch (error) {
    fail(error, 'markHandled');
  }
}

/** Puts whoever wrote a reply on the do-not-email list, along with the coach it is filed under. */
export async function stopEmailingSender(replyId: string): Promise<void> {
  await requireAdmin();
  try {
    if (!UUID.test(replyId)) throw new Error('Invalid entry');
    const admin = createAdminClient();
    const { data, error } = await admin.from('crm_replies').select('from_address, coach_id, crm_coaches(email)').eq('id', replyId).single();
    if (error) throw new Error(`Could not find the reply: ${error.message}`);
    // They can write from another address than the one we have.
    const addresses = new Set([data.from_address, data.crm_coaches?.email].flatMap((a) => (a ? [a.trim().toLowerCase()] : [])));
    for (const email of addresses) {
      if ((await stopEmailing(admin, { email, coachId: data.coach_id, via: 'reply' })) === 'failed') throw new Error('That couldn’t be saved. Try again.');
    }
  } catch (error) {
    fail(error, 'stopEmailingSender');
  }
}

/** Puts an archived coach who got in touch again back in the CRM's lists. */
export async function restoreCoach(coachId: string): Promise<void> {
  await requireAdmin();
  try {
    if (!UUID.test(coachId)) throw new Error('Invalid coach');
    const { error } = await createAdminClient()
      .from('crm_coaches')
      .update({ is_archived: false, archived_at: null, archived_by: null })
      .eq('id', coachId);
    if (error) throw new Error(`Could not bring the coach back: ${error.message}`);
  } catch (error) {
    fail(error, 'restoreCoach');
  }
}

function asObject(json: Json | null): Record<string, Json | undefined> {
  return json && typeof json === 'object' && !Array.isArray(json) ? json : {};
}

/** Adds someone who asked for or toured the demo as a new lead. Returns the coach. */
export async function addLeadToCrm(kind: 'request' | 'visit', id: string): Promise<string> {
  await requireAdmin();
  try {
    if (!UUID.test(id) || !KINDS.includes(kind)) throw new Error('Invalid entry');
    const admin = createAdminClient();
    const lead = kind === 'request' ? await requestLead(admin, id) : await visitLead(admin, id);
    const email = lead.email.trim().toLowerCase();
    if (!LEAD_EMAIL.test(email)) throw new Error('That is not a usable email address');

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
