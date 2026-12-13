import 'server-only';

import { isBaseballDemoCoachEmail } from '@/lib/demo/baseball-config.server';
import { isDemoCoachEmail } from '@/lib/demo/config.server';
import { isDemoMetadataUser, type ProbedUser } from '@/lib/demo/gate-probe';

/**
 * True when `user` is one of the shared demo accounts every visitor of a public demo gate signs into: the GolfHelm demo
 * coach (`DEMO_COACH_EMAIL`), the BaseballHelm demo coach (`DEMO_BASEBALL_COACH_EMAIL`, or the seed's address), or any
 * account the gates stamped with `user_metadata.is_demo`.
 *
 * The email match is the authority: `user_metadata` is writable by the signed-in user, so a visitor could clear
 * `is_demo` on the shared account but cannot change which address it signs in with. The flag only widens the check
 * (a session stamped by a gate on an account whose address env has since changed).
 *
 * Used to refuse destructive account-level actions, such as deleting the account, that would break the demo for
 * everyone else. Mutations inside the demo are guarded separately (`golf-read-only.ts`, `withBaseballAction`).
 */
export function isSharedDemoAccount(user: ProbedUser): boolean {
  return isDemoCoachEmail(user.email) || isBaseballDemoCoachEmail(user.email) || isDemoMetadataUser(user);
}
