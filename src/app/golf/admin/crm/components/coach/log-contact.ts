import { createClient } from '@/lib/supabase/client';
import { createCoachNote } from '@/app/golf/actions/crm-foundations';
import type { Coach } from '../../crm-config';

export const CONTACT_KINDS = [
  { id: 'email', label: 'Email' },
  { id: 'call', label: 'Call' },
  { id: 'demo', label: 'Demo' },
  { id: 'meeting', label: 'Meeting' },
  { id: 'note', label: 'Note' },
] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number]['id'];

export interface ContactDraft {
  kind: ContactKind;
  text: string;
  nextStep: string;
  /** yyyy-mm-dd, as a date field gives it. */
  followUp: string;
  pinned: boolean;
}

export const newDraft = (kind: ContactKind): ContactDraft => ({ kind, text: '', nextStep: '', followUp: '', pinned: false });

/** 9 in the morning there and then. A bare date would be midnight UTC, which is the evening before in the US. */
export const morningOf = (day: string) => new Date(`${day}T09:00`).toISOString();

/** What else changes on the coach. A note is not contact, so it moves neither the last-contacted date nor the stage. */
export function changesFrom(coach: Pick<Coach, 'status'>, draft: ContactDraft, now = new Date()): Partial<Coach> {
  const contact = draft.kind !== 'note';
  return {
    ...(contact ? { last_contacted_at: now.toISOString() } : {}),
    ...(contact && coach.status === 'new_lead' ? { status: 'contacted' as const } : {}),
    ...(draft.followUp ? { next_follow_up_at: morningOf(draft.followUp) } : {}),
  };
}

export async function logContact(coach: Pick<Coach, 'id' | 'status'>, draft: ContactDraft): Promise<Partial<Coach>> {
  const text = draft.text.trim();
  if (draft.kind === 'note') {
    await createCoachNote({ coach_id: coach.id, body: text, kind: 'note', is_pinned: draft.pinned });
  } else {
    const { error } = await createClient().from('crm_contact_log').insert({
      coach_id: coach.id,
      contact_type: draft.kind,
      notes: text || null,
      next_action: draft.nextStep.trim() || null,
      next_action_date: draft.followUp ? morningOf(draft.followUp) : null,
    });
    if (error) throw error;
  }
  return changesFrom(coach, draft);
}
