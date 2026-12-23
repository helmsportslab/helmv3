import 'server-only';

import { PRIVACY_POLICY, TERMS } from '@/lib/legal/versions';
import { createAdminClient } from '@/lib/supabase/admin';
import { heldTable } from '@/lib/supabase/held-table';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/**
 * Answers that are not a failure to report: the table isn't there yet (20261224000000 is held), or the sign-up service
 * answered with a made-up account because the email already has one, so there is nobody to save it for.
 */
const NOT_NEWS = new Set(['42P01', 'PGRST205', '23503']);

/**
 * Save which terms and privacy policy a new account agreed to. Create account says "By creating an account you agree to"
 * both, so call it only for that screen. Server only, because the account may not be signed in yet, and nobody can write
 * their own. It never blocks the sign-up, whose account already exists by now.
 */
export async function saveTermsAgreement(userId: string, action: string): Promise<void> {
  let failure: unknown;
  try {
    const { error } = await heldTable(createAdminClient(), 'golf_terms_agreements').insert({
      user_id: userId,
      terms_version: TERMS.version,
      privacy_version: PRIVACY_POLICY.version,
    });
    if (!error || NOT_NEWS.has(error.code ?? '')) return;
    failure = error;
  } catch (thrown) {
    failure = thrown;
  }
  await logServerError(`[Sign-up] could not save the terms a new account agreed to: ${describeError(failure)}`, { action }, 'warning');
}
