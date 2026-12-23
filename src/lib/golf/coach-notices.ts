import type { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { coachUserIdsOf } from '@/lib/golf/coachless-teams';

/** Settings, open at the team's coaching staff. */
export const STAFF_SETTINGS_HREF = '/golf/dashboard/settings#set-staff';

/**
 * One line in the bell of each of a team's other coaches when its staff changes. Access to a team's players and rounds
 * changed hands with nothing said to the people already there. The change itself has happened by the time this runs, so a
 * notice that can't be written is logged and never undoes it.
 */
export async function tellOtherCoaches(
  admin: ReturnType<typeof createAdminClient>,
  args: { team: { id: string; name: string }; except: ReadonlyArray<string>; title: string; body: string; action: string },
): Promise<void> {
  const where = { action: args.action, featureArea: 'teams' };
  try {
    const coaches = await coachUserIdsOf(admin, args.team.id);
    if (coaches.error) {
      await logServerError(`coach lookup failed after a staff change; the other coaches were not told: ${describeError(coaches.error)}`, where, 'warning');
      return;
    }
    const others = coaches.data.filter((userId) => !args.except.includes(userId));
    if (others.length === 0) return;
    // Service role: a coach can't address a row to another coach (notifications_insert_own).
    const { error } = await fromUntyped(admin, 'notifications').insert(
      others.map((userId) => ({
        user_id: userId,
        type: 'team_join' as const,
        title: args.title,
        body: args.body,
        action_url: STAFF_SETTINGS_HREF,
        data: { team_id: args.team.id, team_name: args.team.name, staff: true },
        read: false,
      })),
    );
    if (error) await logServerError(`staff notice insert failed: ${describeError(error)}`, where, 'warning');
  } catch (err) {
    await logServerError(`staff notice failed: ${describeError(err)}`, where, 'warning');
  }
}
