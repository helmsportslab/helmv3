import type { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { sendEmailNotification } from './email';
import { sendPushNotification } from './push';

/**
 * The answer to a join request, sent to the phone and the inbox beside its line in the bell: someone waiting to be let in
 * isn't looking at the app. One push and one email, each through the shared sender, so their switches and quiet mode
 * hold. Never throws: the approval has already happened.
 */
export async function sendTeamApproval(
  admin: ReturnType<typeof createAdminClient>,
  args: { userId: string; teamName: string; as: 'player' | 'coach'; action: string },
): Promise<void> {
  const where = { action: args.action, featureArea: 'teams' };
  try {
    const data = { teamName: args.teamName, as: args.as };
    const { data: account, error } = await admin.from('users').select('email').eq('id', args.userId).maybeSingle();
    if (error) await logServerError(`the approval email had no address to go to: ${describeError(error)}`, where, 'warning');
    const [, email] = await Promise.all([
      sendPushNotification('team_join_approved', args.userId, data),
      account?.email ? sendEmailNotification('team_join_approved', args.userId, account.email, data) : null,
    ]);
    // The push sender and the outbound email switch write down their own; a failed email says nothing by itself.
    if (email && !email.success && email.error !== 'customer_email_disabled') await logServerError(`the approval email was not sent: ${email.error ?? 'no reason given'}`, where, 'warning');
  } catch (err) {
    await logServerError(`the approval push and email failed: ${describeError(err)}`, where, 'warning');
  }
}
