'use server';

import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { readPracticeOnEvents } from '@/lib/golf/practice-event-delete';

/*
 * What a calendar delete would take with it, read before the coach is asked (PRAC-C11). Plans are coach-only, so another team's event
 * reads as nothing on it. The delete checks again itself; this only lets the question name the plan and the scores.
 * Only async functions are exported: anything else exported from a 'use server' file becomes a server action.
 */

export type PracticeOnEventResult = { success: true; plans: number; scores: number } | { success: false; error: string };

const UNREAD = 'Couldn’t check this practice for a plan or scores. Try again.';

async function readPracticeOnEventImpl(eventId: string): Promise<PracticeOnEventResult> {
  const sb = await createClient();
  const { data: auth, error } = await sb.auth.getUser();
  if (error || !auth.user) return { success: false, error: 'Sign in again to delete this event.' };
  const on = await readPracticeOnEvents(sb, [eventId]);
  return on ? { success: true, ...on } : { success: false, error: UNREAD };
}

const observedRead = withAdminObserved('readPracticeOnEvent', { sport: 'golf', feature: 'practice_plans' }, readPracticeOnEventImpl);

export async function readPracticeOnEvent(eventId: string): Promise<PracticeOnEventResult> {
  return observedRead(eventId);
}
