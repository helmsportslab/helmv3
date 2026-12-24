import { cache } from 'react';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getUserFromClaimsResilient, getUserResilient, type ClaimsUser } from '@/lib/auth/resilient-get-user';
import type { Database } from '@/lib/types/database';

export type CoachType = Database['public']['Enums']['baseball_coach_type'];
export type PlayerType = Database['public']['Enums']['baseball_player_type'];
export type UserRole = Database['public']['Enums']['user_role'];

export interface CoachProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  coach_type: CoachType;
  organization_id: string | null;
  onboarding_completed: boolean | null;
}

export interface PlayerProfile {
  id: string;
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  player_type: PlayerType;
  onboarding_completed: boolean | null;
  recruiting_activated: boolean | null;
}

export interface SessionProfile {
  userId: string;
  role: UserRole | null;
  coach: CoachProfile | null;
  player: PlayerProfile | null;
}

/**
 * React.cache()-wrapped session profile fetch.
 *
 * Deduplicates auth DB queries across all server components, layouts, and
 * server actions within the same React render tree (single request).
 *
 * Before: middleware + layout + sub-layout + page + action = ~12 DB queries
 * After:  single batch deduped by React.cache() = 4 queries (getUser + 3 selects)
 *
 * Usage (server components / server actions):
 *   import { getSessionProfile } from '@/lib/auth/session';
 *   const session = await getSessionProfile();
 *   if (!session) redirect('/baseball/login');
 */
export const getSessionProfile = cache(async (): Promise<SessionProfile | null> => {
  const supabase = await createClient();

  // Transient-tolerant: a throttled/unreachable auth server must not read as
  // "signed out" and bounce a valid user to login (see resilient-get-user.ts).
  const { user } = await getUserResilient(supabase);
  if (!user) return null;

  // Single-trip: fetch user role + both profiles in parallel
  const [userResult, coachResult, playerResult] = await Promise.all([
    supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('baseball_coaches')
      .select('id, user_id, full_name, coach_type, organization_id, onboarding_completed')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('baseball_players')
      .select('id, user_id, first_name, last_name, player_type, onboarding_completed, recruiting_activated')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  const declaredRole = (userResult.data?.role ?? null) as UserRole | null;
  const coach = coachResult.data as CoachProfile | null;
  const player = playerResult.data as PlayerProfile | null;

  // Profile presence is the source of truth; declared role is tiebreak
  const resolvedRole: UserRole | null =
    coach && player
      ? (declaredRole ?? 'coach')
      : coach
        ? 'coach'
        : player
          ? 'player'
          : declaredRole;

  return {
    userId: user.id,
    role: resolvedRole,
    coach,
    player,
  };
});

// ============================================================================
// GOLF SESSION (React.cache deduplication — same pattern as baseball above)
// ============================================================================

export interface GolfCoachProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  organization_id: string | null;
  avatar_url: string | null;
  onboarding_completed: boolean | null;
}

export interface GolfPlayerProfile {
  id: string;
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  handicap: number | null;
  onboarding_completed: boolean | null;
}

export interface GolfSessionProfile {
  userId: string;
  role: 'coach' | 'player' | null;
  coach: GolfCoachProfile | null;
  player: GolfPlayerProfile | null;
}

/**
 * Whether this request only reads. A server action carries Next's `next-action` header, or posts a form when the page has no script yet;
 * either can change data. When the headers can't be read, it is not known to be a read.
 */
async function isPageRead(): Promise<boolean> {
  try {
    const sent = await headers();
    return !sent.has('next-action') && !/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(sent.get('content-type') ?? '');
  } catch {
    return false;
  }
}

/**
 * The signed-in user (and whether the answer is the degraded, cookie-only one), read once per request. The golf session profile reads it,
 * and a caller that needs the user as well (Clubhouse Stats' shared context for the stats actions) shares this answer.
 *
 * A page read checks the signed pass the browser holds, here, with no call to the auth server (`getUserFromClaimsResilient`, as the
 * middleware does). Anything that can change data asks the auth server, so a session ended elsewhere is refused at once there. The user
 * on a page read is what the pass says: metadata changed since it was issued shows once it is renewed (within the hour).
 */
export const getGolfAuthUser = cache(async (): Promise<{ user: ClaimsUser | null; degraded: boolean }> => {
  const [supabase, reads] = await Promise.all([createClient(), isPageRead()]);
  return reads ? getUserFromClaimsResilient(supabase) : getUserResilient(supabase);
});

/**
 * The account's golf profiles could not be read. Not the same as having none: "none" sends a person to set up an
 * account, so a failed read shows the route's error screen with Try again, at the address they opened.
 */
export class ProfileReadError extends Error {
  constructor(cause: unknown) {
    super('The account’s profile could not be read. Try again.', { cause });
    this.name = 'ProfileReadError';
  }
}

/**
 * React.cache()-wrapped golf session profile fetch.
 *
 * Deduplicates the getUser() + golf_coaches + golf_players queries across all
 * server components, layouts, and server actions in the same React render tree.
 * Without this, each page + action re-runs 4–6 redundant Supabase queries.
 *
 * Usage:
 *   import { getGolfSessionProfile } from '@/lib/auth/session';
 *   const session = await getGolfSessionProfile();
 *   if (!session) redirect('/golf/login');
 *
 * `role: null` means the account has no golf profile. When that can't be told, because a read failed twice, it throws
 * ProfileReadError instead.
 */
export const getGolfSessionProfile = cache(async (): Promise<GolfSessionProfile | null> => {
  const { user } = await getGolfAuthUser();
  if (!user) return null;
  const supabase = await createClient();

  const readCoach = () => supabase
    .from('golf_coaches')
    .select('id, user_id, full_name, organization_id, avatar_url, onboarding_completed')
    .eq('user_id', user.id)
    .maybeSingle();
  const readPlayer = () => supabase
    .from('golf_players')
    .select('id, user_id, first_name, last_name, avatar_url, handicap, onboarding_completed')
    .eq('user_id', user.id)
    .maybeSingle();

  // Single-trip: coach + player in parallel
  let [coachResult, playerResult] = await Promise.all([readCoach(), readPlayer()]);
  if (!coachResult.data && !playerResult.data && (coachResult.error || playerResult.error)) {
    // No profile in hand and a read that failed: ask that one again, once.
    [coachResult, playerResult] = await Promise.all([coachResult.error ? readCoach() : coachResult, playerResult.error ? readPlayer() : playerResult]);
    if (!coachResult.data && !playerResult.data) {
      const error = coachResult.error ?? playerResult.error;
      if (error) throw new ProfileReadError(error);
    }
  }

  const coach = coachResult.data as GolfCoachProfile | null;
  const player = playerResult.data as GolfPlayerProfile | null;
  const role = coach ? 'coach' : player ? 'player' : null;

  return { userId: user.id, role, coach, player };
});

