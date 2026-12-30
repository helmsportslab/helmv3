import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { AI_CONSENT_METADATA_KEY, aiConsentOf, hasAiConsent } from './ai-consent';

/**
 * Reads of SOMEONE ELSE's CoachHelm AI consent, for the model calls that run on a person's data without that person
 * pressing anything: a round's recap and review paragraph (`compose()`), generated when anyone with access opens the
 * round. The signed-in person's own choice is `readCoachHelmAiConsent` (ai-consent-server.ts); this one needs the
 * service role, because a person's `user_metadata` is only readable by them or by the server.
 *
 * Every read fails closed: no linked account, a failed lookup or an auth error is "no", so the caller uses its template
 * and nothing about that person is sent. Never throws.
 */

type Admin = ReturnType<typeof createAdminClient>;

/** Parallel auth lookups at a time. A batch is a handful of people (one round's player, a roster's players). */
const CONCURRENCY = 8;
/** Ids per `.in()` read: well under PostgREST's URL length and row caps. */
const IN_CHUNK = 100;

/**
 * Say once that consent could not be read, so a silent "no" for everyone (no service role, an auth outage) shows up in
 * the error log instead of only as missing AI recaps. Counts only: never an id or an address. Never throws.
 */
async function reportUnreadable(what: string, failed: number, asked: number): Promise<void> {
  try {
    await logServerError(
      `CoachHelm AI consent: ${what} (${failed} of ${asked}); treated as no consent`,
      { action: 'coachhelm.aiConsent.read', featureArea: 'coachhelm_ai', handled: true },
      'warning',
    );
  } catch {
    // Logging is best-effort; the answer is already "no".
  }
}

async function adminOrNull(asked: number, admin?: Admin): Promise<Admin | null> {
  if (admin) return admin;
  try {
    return createAdminClient();
  } catch {
    await reportUnreadable('the service-role client could not be created', asked, asked);
    return null;
  }
}

/**
 * Auth user id → that account's metadata, as far as the choice goes. An id that is not in the map could not be read.
 *
 * `golf_ai_consent_of` reads the one stored key in the database. The auth admin API loads the whole account row and
 * fails on a row it cannot parse, which left players out of Ask who had not said no; it is only the fallback now.
 */
async function readConsentMetadata(userIds: readonly string[], sb: Admin): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const rest: string[] = [];
  for (let i = 0; i < userIds.length; i += IN_CHUNK) {
    const chunk = userIds.slice(i, i + IN_CHUNK);
    try {
      const { data, error } = (await sb.rpc('golf_ai_consent_of' as never, { p_user_ids: chunk } as never)) as {
        data: Array<{ user_id: string; consent: unknown }> | null;
        error: unknown;
      };
      if (error || !data) throw error;
      for (const row of data) out.set(row.user_id, { [AI_CONSENT_METADATA_KEY]: row.consent });
    } catch {
      rest.push(...chunk);
    }
  }
  let next = 0;
  const worker = async () => {
    while (next < rest.length) {
      const id = rest[next++]!;
      try {
        const { data, error } = await sb.auth.admin.getUserById(id);
        if (!error && data?.user) out.set(id, data.user.user_metadata ?? {});
      } catch {
        // Not in the map: unread.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rest.length) }, worker));
  return out;
}

/** Auth user id → has a current grant. Every id asked for is in the map; a failed read is `false`. */
export async function readAiConsentForUsers(userIds: readonly string[], admin?: Admin): Promise<Map<string, boolean>> {
  const ids = [...new Set(userIds.filter((id) => typeof id === 'string' && id.length > 0))];
  const out = new Map<string, boolean>(ids.map((id) => [id, false]));
  const sb = ids.length ? await adminOrNull(ids.length, admin) : null;
  if (!sb) return out;
  const metadata = await readConsentMetadata(ids, sb);
  for (const [id, meta] of metadata) out.set(id, hasAiConsent(meta));
  const failed = ids.filter((id) => !metadata.has(id)).length;
  if (failed > 0) await reportUnreadable('auth lookups failed', failed, ids.length);
  return out;
}

/** Profile id (`golf_players.id` / `golf_coaches.id`) → has a current grant, through the profile's linked account. */
async function readProfileConsent(
  table: 'golf_players' | 'golf_coaches',
  profileIds: readonly string[],
  admin?: Admin,
): Promise<Map<string, boolean>> {
  const ids = [...new Set(profileIds.filter((id) => typeof id === 'string' && id.length > 0))];
  const out = new Map<string, boolean>(ids.map((id) => [id, false]));
  const sb = ids.length ? await adminOrNull(ids.length, admin) : null;
  if (!sb) return out;
  const userOf = new Map<string, string>();
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    try {
      const { data, error } = await sb.from(table).select('id, user_id').in('id', ids.slice(i, i + IN_CHUNK));
      if (error) continue;
      for (const row of (data ?? []) as Array<{ id: string; user_id: string | null }>) {
        if (row.user_id) userOf.set(row.id, row.user_id);
      }
    } catch {
      // This chunk stays "no".
    }
  }
  const byUser = await readAiConsentForUsers([...userOf.values()], sb);
  for (const [profileId, userId] of userOf) out.set(profileId, byUser.get(userId) === true);
  return out;
}

/** `golf_players.id` → has a current grant. A player with no account of their own (a coach-made profile) is "no". */
export function readPlayersAiConsent(playerIds: readonly string[], admin?: Admin): Promise<Map<string, boolean>> {
  return readProfileConsent('golf_players', playerIds, admin);
}

/** `golf_coaches.id` → has a current grant. */
export function readCoachesAiConsent(coachIds: readonly string[], admin?: Admin): Promise<Map<string, boolean>> {
  return readProfileConsent('golf_coaches', coachIds, admin);
}

/** Whose rounds a coach's Ask leaves out: those who said no, and those whose choice could not be read. */
export interface DeclinedAi {
  declined: Set<string>;
  unread: Set<string>;
}

/**
 * `golf_players.id` of everyone who has said no to CoachHelm's AI, at any version of the wording. Someone who was never
 * asked, or has no account of their own, has not said no. A choice that can't be read is `unread`, for the caller to
 * leave out too, never quietly counted as a yes. Never throws.
 */
export async function readPlayersWhoDeclinedAi(playerIds: readonly string[], admin?: Admin): Promise<DeclinedAi> {
  const ids = [...new Set(playerIds.filter((id) => typeof id === 'string' && id.length > 0))];
  const out: DeclinedAi = { declined: new Set(), unread: new Set() };
  if (!ids.length) return out;
  const sb = await adminOrNull(ids.length, admin);
  if (!sb) return { ...out, unread: new Set(ids) };
  const linked: Array<{ id: string; userId: string }> = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    try {
      const { data, error } = await sb.from('golf_players').select('id, user_id').in('id', chunk);
      if (error) throw error;
      const rows = new Map(((data ?? []) as Array<{ id: string; user_id: string | null }>).map((r) => [r.id, r.user_id]));
      for (const id of chunk) {
        const userId = rows.get(id);
        if (userId) linked.push({ id, userId });
        else if (!rows.has(id)) out.unread.add(id);
      }
    } catch {
      for (const id of chunk) out.unread.add(id);
    }
  }
  const metadata = await readConsentMetadata([...new Set(linked.map((p) => p.userId))], sb);
  for (const { id, userId } of linked) {
    if (!metadata.has(userId)) out.unread.add(id);
    else if (aiConsentOf(metadata.get(userId))?.status === 'declined') out.declined.add(id);
  }
  if (out.unread.size > 0) await reportUnreadable('players’ choices could not be read', out.unread.size, ids.length);
  return out;
}

/** One player's grant (a round's recap or review paragraph). */
export async function playerHasAiConsent(playerId: string, admin?: Admin): Promise<boolean> {
  return (await readPlayersAiConsent([playerId], admin)).get(playerId) === true;
}

/**
 * May `compose()` send this request to the model? The person it is about decides: the player when it names one, and
 * otherwise (a team-level request with no player) the coach it is billed to. A request about nobody is refused, since
 * no one has said yes to it.
 */
export async function composeSubjectConsented(req: { player_id: string | null; coach_id: string | null }, admin?: Admin): Promise<boolean> {
  if (req.player_id) return playerHasAiConsent(req.player_id, admin);
  if (req.coach_id) return (await readCoachesAiConsent([req.coach_id], admin)).get(req.coach_id) === true;
  return false;
}
