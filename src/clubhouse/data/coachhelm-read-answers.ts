import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { readCorrections } from './coachhelm-corrections';
import type { ChDeepInsight } from './coachhelm-dive-shape';
import { correctionsOf } from './coachhelm-engine-shape';

/**
 * "Is this read right?" for a coach on one player's reads (S-READ.sure.corrections, 06-SCREEN-SPECS section 7): the coach's own last
 * answer, and the answers they may give. The coach's shared read of a player (`coachDiveCore`) never asked for them, so the read page
 * and the file's read pop-up had the control and nothing to draw it with. A read that fails, or a table that is not there, leaves the
 * list as it was: the answers are left out, never guessed.
 */
export async function withCoachAnswers(supabase: Awaited<ReturnType<typeof createClient>>, list: ChDeepInsight[], playerId: string): Promise<ChDeepInsight[]> {
  const answers = await readCorrections(supabase, { role: 'coach', reads: list.map((d) => ({ id: d.base.id, playerId })) });
  if (!answers) return list;
  return list.map((d) => {
    const own = answers.get(d.base.id);
    return own ? { ...d, base: { ...d.base, engine: { ...d.base.engine, corrections: correctionsOf(d.base.id, own) } } } : d;
  });
}
