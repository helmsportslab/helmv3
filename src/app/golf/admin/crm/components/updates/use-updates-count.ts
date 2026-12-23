import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fromUntyped } from '@/lib/supabase/untyped';

/** How many suggestions wait. A number nobody can read is left out: the view itself says what failed. */
export function useUpdatesCount(refreshKey: unknown): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    const open = (columns: string) => fromUntyped(createClient(), 'crm_coach_proposals').select(columns, { count: 'exact', head: true }).eq('status', 'open');
    // One about a coach archived or merged since has nobody left to update.
    const asked = [open('id').is('coach_id', null), open('id, crm_coaches!inner(is_archived)').eq('crm_coaches.is_archived', false)] as unknown as Array<PromiseLike<{ count: number | null }>>;
    Promise.all(asked).then((answers) => { if (live) setCount(answers.reduce((sum, answer) => sum + (answer.count ?? 0), 0)); }, () => undefined);
    return () => { live = false; };
  }, [refreshKey]);
  return count;
}
