import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/**
 * Make a new account a coach.
 *
 * Server only, and only after the caller has checked what lets this person coach (an access code, a staff invite, or an
 * open coach sign-up). The role a browser sends with a sign-up is a wish; this is the grant.
 *
 * It changes a player to a coach and nothing else, so an admin stays an admin and an account with no `users` row is
 * left alone. A failure never blocks the sign-up, whose account already exists by now: it is logged, and coach setup
 * then tells the person.
 */
export async function grantCoachRole(userId: string, action: string): Promise<boolean> {
  let failure: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await createAdminClient()
        .from('users')
        .update({ role: 'coach' })
        .eq('id', userId)
        .eq('role', 'player');
      if (!error) return true;
      failure = error;
    } catch (thrown) {
      failure = thrown;
    }
  }
  await logServerError(`[Sign-up] could not make a new account a coach: ${describeError(failure)}`, { action });
  return false;
}
