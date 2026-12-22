import { createClient } from '@/lib/supabase/client';
import { morningIn } from '../today/today-plan';
import type { CRMEvent } from './calendar-items';

/** They didn't come. The meeting stays on record, and finding another time is the coach's next step, tomorrow. */
export async function saveNoShow(event: Pick<CRMEvent, 'id' | 'coach_id'>): Promise<{ next: string | null }> {
  const db = createClient();
  const { error } = await db.from('crm_events').update({ status: 'no_show' }).eq('id', event.id);
  if (error) throw error;
  if (!event.coach_id) return { next: null };
  const next = morningIn(1);
  const step = await db.from('crm_coaches').update({ next_follow_up_at: next }).eq('id', event.coach_id);
  if (step.error) throw step.error;
  return { next };
}
