import 'server-only';
import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { getValidTimezone } from '@/lib/calendar/timezone';

/**
 * The team's time zone, for every page, action and job. Settings saves it in `golf_team_settings`. `golf_teams` has an older
 * `timezone` column that nothing writes, so it says Eastern for every team; a test keeps it from being read again.
 */
type Supabase = SupabaseClient<Database>;

/** What the settings read answers: the team's stored zone (null when none), and the read's error, as the query reports it. */
export type TeamTimezoneRead = { data: { timezone: string | null } | null; error: { message: string } | null };

/**
 * The reads made so far in this render, by team. React `cache()` hands every caller in one render the same map; outside a render
 * (a server action, a test) each call gets its own, so nothing is shared and every read goes through, as it did before.
 */
const readsOfRequest = cache(() => new Map<string, Promise<TeamTimezoneRead>>());

/**
 * `golf_team_settings.timezone` of a team, read once per request. Home asked for it six times from different loaders (the shell,
 * the clock, the season's start, the themes), each its own query (Sentry N+1 1G6, `GET /golf/dashboard`, `golf_team_settings` x6).
 * A caller reads the answer as it read the query's own: `data.timezone` and `error`, so a failed read still falls back where the
 * caller's own rule says. The first caller's client makes the read; a read that throws is thrown to every caller, each of which
 * already handles it.
 */
export function readTeamTimezone(supabase: Supabase, teamId: string): Promise<TeamTimezoneRead> {
  const reads = readsOfRequest();
  const known = reads.get(teamId);
  if (known) return known;
  const read = Promise.resolve(supabase.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle()).then(
    (r) => ({ data: (r.data as { timezone: string | null } | null) ?? null, error: r.error ?? null }),
  );
  reads.set(teamId, read);
  return read;
}

/** The zone to keep a team's clock in: the stored one, or Eastern when none is stored, it isn't a real zone, or it didn't load (`error`). */
export async function readTeamZone(supabase: Supabase, teamId: string): Promise<{ timeZone: string; error: TeamTimezoneRead['error'] }> {
  const { data, error } = await readTeamTimezone(supabase, teamId);
  return { timeZone: getValidTimezone(data?.timezone), error };
}
