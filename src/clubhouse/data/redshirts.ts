import 'server-only';

import { fromUntyped } from '@/lib/supabase/untyped';
import type { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { COLUMN_MISSING_CODES } from './availability';

/**
 * The team's redshirt players (roster-20). A read of its own, so a page still loads its roster before the held migration
 * adds golf_team_members.redshirt: until then, or when the read fails, nobody is a redshirt and `ready` is false, and the
 * coach is not offered the choice.
 */
export async function loadRedshirts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  teamId: string,
  surface: string,
): Promise<{ ids: ReadonlySet<string>; ready: boolean }> {
  const { data, error } = await fromUntyped(supabase, 'golf_team_members').select('player_id').eq('team_id', teamId).eq('redshirt', true);
  if (error) {
    if (!COLUMN_MISSING_CODES.has(String(error.code))) chLogServer(surface, 'redshirts', error, 'teams');
    return { ids: new Set(), ready: false };
  }
  return { ids: new Set(((data ?? []) as Array<{ player_id: string }>).map((r) => r.player_id)), ready: true };
}
