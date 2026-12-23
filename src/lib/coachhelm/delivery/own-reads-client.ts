import 'server-only';

/**
 * Which client reads CoachHelm's reads (`golf_coach_insights`) for the person asking.
 *
 * A player's own sign-in is not meant to read that table: it holds reads that are held back, dismissed or still being
 * checked, and the coach's side of each one. So a player's reads come through the server's client, and only here, after the
 * session has shown that this player is the person signed in. Every caller still filters by that player's id, applies
 * `applyInsightVisibility`, and hands on only what `projectInsightForPlayer` or its own short column list allows. A coach
 * keeps their own session, so the database decides which players they see.
 *
 * There is no "seen" write for a player here or anywhere: what they were shown is recorded by the server in the exposure
 * ledger (`recordInsightExposure`), and what they answer goes to their own feedback rows. A player changes no column of a read.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { createAdminClient } from '@/lib/supabase/admin';
import type { VerifyResult } from '@/lib/auth/verify-player-access';
import { applyInsightVisibility } from '@/lib/coachhelm/v3/insight-visibility';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

type Client = SupabaseClient<Database>;

/** At most this many ids in one URL. */
const ID_CHUNK = 100;

/** The server's client; the caller's own session when it can't be made, which reads no more than that person may. */
function serverClient(session: Client): Client {
  try {
    return createAdminClient();
  } catch (error) {
    void logServerError(
      `CoachHelm reads: the server client could not be made: ${describeError(error)}`,
      { action: 'coachhelm.ownReads', featureArea: 'coachhelm' },
      'error',
    );
    return session;
  }
}

/** For a caller that has already checked access: the server's client only when the answer was "this is their own". */
export function readsClient(session: Client, access: Pick<VerifyResult, 'allowed' | 'reason'>): Client {
  return access.allowed && access.reason === 'self' ? serverClient(session) : session;
}

/** The signed-in person's own player id, read with their own session. `null`: not a player, or not signed in. */
async function ownPlayerId(session: Client, userId: string): Promise<{ id: string | null; error: boolean }> {
  const { data, error } = await session.from('golf_players').select('id').eq('user_id', userId).maybeSingle();
  return { id: data?.id ?? null, error: !!error };
}

/**
 * For a loader that only has a player id: settles from the session whether that player is the person signed in. `null` when
 * that could not be settled: a player's own session answers with no rows, which would read as "nothing to show".
 */
export async function readsClientFor(session: Client, playerId: string): Promise<Client | null> {
  const { data } = await session.auth.getUser();
  if (!data.user) return session;
  const own = await ownPlayerId(session, data.user.id);
  if (own.error) return null;
  return own.id === playerId ? serverClient(session) : session;
}

/** One of the signed-in player's own open reads, and the client their answer to it is saved with. `read` is null when it isn't theirs or isn't open. */
export async function openOwnRead(
  session: Client,
  userId: string,
  readId: string,
): Promise<{ read: { id: string; player_id: string | null; team_id: string | null } | null; client: Client; error: { code?: string } | null }> {
  const own = await ownPlayerId(session, userId);
  if (own.error || !own.id) return { read: null, client: session, error: own.error ? {} : null };
  const client = serverClient(session);
  const { data, error } = await applyInsightVisibility(
    client.from('golf_coach_insights').select('id, player_id, team_id').eq('id', readId).eq('player_id', own.id),
  ).maybeSingle();
  return { read: data ?? null, client, error };
}

/**
 * Which of these reads this person can still open: the ones their own sign-in sees (a coach's), and a player's own visible
 * ones. `null` when a read failed, so a caller never takes a failure for "gone".
 */
export async function visibleReadIds(session: Client, userId: string, ids: readonly string[]): Promise<Set<string> | null> {
  const visible = new Set<string>();
  const collect = async (client: Client, wanted: readonly string[], playerId: string | null): Promise<boolean> => {
    for (let i = 0; i < wanted.length; i += ID_CHUNK) {
      const query = applyInsightVisibility(client.from('golf_coach_insights').select('id').in('id', wanted.slice(i, i + ID_CHUNK)));
      const { data, error } = await (playerId ? query.eq('player_id', playerId) : query);
      if (error) return false;
      for (const row of data ?? []) visible.add(row.id);
    }
    return true;
  };
  if (!(await collect(session, ids, null))) return null;
  const rest = ids.filter((id) => !visible.has(id));
  if (rest.length === 0) return visible;
  const own = await ownPlayerId(session, userId);
  if (own.error) return null;
  if (own.id && !(await collect(serverClient(session), rest, own.id))) return null;
  return visible;
}
