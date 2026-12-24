'use server';

import { requireAdmin } from '@/lib/crm/require-crm-admin';
import type { CoachSigns, SignsByCoach } from '@/lib/crm/coach-signs';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerException } from '@/lib/server-error-logger';

type Row = CoachSigns & { coach_id: string };
type Page = PromiseLike<{ data: Row[] | null; error: { message: string } | null }>;

/** What each coach last did: asked for a demo, wrote back, toured it or opened an email. It throws, so nobody reads a failed load as "nobody did". */
export async function getCoachSigns(): Promise<SignsByCoach> {
  await requireAdmin();
  try {
    // Service role: it reads demo visits, which signed-in users can't.
    const admin = createAdminClient();
    const { data, error } = await fetchAllRowsResult<Row>((from, to) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the function isn't in the generated types yet
      (admin as any).rpc('get_crm_coach_signs').order('coach_id', { ascending: true }).range(from, to) as Page);
    if (error) throw new Error(`What the coaches did couldn’t be read: ${error.message}`);
    return Object.fromEntries((data ?? []).map(({ coach_id, ...signs }) => [coach_id, signs]));
  } catch (err) {
    await logServerException(err, { action: 'crm_coach_signs.get', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw err;
  }
}
