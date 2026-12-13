import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasAiConsent } from './ai-consent';

/**
 * Has the signed-in person allowed CoachHelm to send their data to Anthropic? Asked of the auth server
 * (`auth.getUser()`), not the cookie's copy of the token, so a choice made a moment ago counts. Fails closed: no
 * session, or an auth read that failed, is "no". Never throws, so a caller may start it early and await it later.
 */
export async function readCoachHelmAiConsent(sb: Pick<SupabaseClient, 'auth'>): Promise<boolean> {
  try {
    const { data, error } = await sb.auth.getUser();
    if (error || !data?.user) return false;
    return hasAiConsent(data.user.user_metadata);
  } catch {
    return false;
  }
}
