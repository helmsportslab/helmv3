import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isCoachHelmEnabledForCoach } from '@/lib/coachhelm/core/gate';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import type { Database } from '@/lib/types/database';

/**
 * The signed-in coach, for the team they are acting in, when CoachHelm is on for that team; or the answer that refuses them. The same gate
 * a question passes, so a coach whose team has switched CoachHelm off cannot read, rename, restore or delete its chats, or pick up an
 * answer, either. The gate fails closed.
 */
export async function chatCoachOf(supabase: SupabaseClient<Database>): Promise<{ coach_id: string } | NextResponse> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized', kind: 'signed_out' }, { status: 401 });
  const { data: coach } = await supabase.from('golf_coaches').select('id, organization_id').eq('user_id', user.id).maybeSingle();
  if (!coach) return NextResponse.json({ error: 'Not a coach', kind: 'off' }, { status: 403 });
  const teamId = await resolveCoachTeamIdWithCookie(supabase, coach.organization_id, coach.id);
  if (!teamId) return NextResponse.json({ error: 'No active team for this coach', kind: 'gone' }, { status: 404 });
  const gate = await isCoachHelmEnabledForCoach(coach.id, undefined, teamId);
  if (!gate.effectivelyEnabled) return NextResponse.json({ error: 'CoachHelm is off for your team.', kind: 'off' }, { status: 403 });
  return { coach_id: coach.id };
}
