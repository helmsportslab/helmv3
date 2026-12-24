import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { sendOpsAlert } from '@/lib/admin/digest/transport';
import { REPORTS_TABLE, loose } from '@/lib/golf/user-blocks';

/** What was reported, as the alert's subject and first line say it. */
const WORDS = {
  message: { subject: 'Message reported', line: 'A message', action: 'golf.reportGolfMessage.alert', area: 'messaging' },
  answer: { subject: 'CoachHelm answer reported', line: 'A CoachHelm answer', action: 'coachhelm.ask.report.alert', area: 'coachhelm' },
} as const;

/**
 * Tells ops that a report came in: the report number, the reason and the team, nothing a person or CoachHelm wrote (the
 * security review's rule for ops mail, 2026-11-11). What was reported is read in /admin/reports. Never throws: run it
 * after the answer has gone back.
 */
export async function alertOpsOfReport({ reportId, reason, what }: { reportId: string; reason: string; what: keyof typeof WORDS }): Promise<void> {
  const words = WORDS[what];
  const context = { action: words.action, featureArea: words.area };
  try {
    const { data, error: teamError } = await loose(createAdminClient()).from(REPORTS_TABLE).select('team_id, golf_teams(name)').eq('id', reportId).maybeSingle();
    // The team name only decorates the alert: a failed read still sends it, as "a team".
    if (teamError) await logServerError(`[${words.action}] team read failed: ${describeError(teamError)}`, context);
    const team = (data as { golf_teams?: { name?: string | null } | null } | null)?.golf_teams?.name ?? 'a team';
    const vercelEnv = process.env.VERCEL_ENV ?? null;
    const prefix = vercelEnv === 'production' ? '' : `[${vercelEnv ?? process.env.NODE_ENV ?? 'development'}] `;
    const sent = await sendOpsAlert({
      subject: `${prefix}${words.subject} (${reason}) · ${team}`,
      text: [
        `${words.line} in ${team} was reported for ${reason}.`,
        `Report ${reportId}.`,
        '',
        'Review it within 24 hours (the terms promise it): https://helmsportslabs.com/admin/reports',
      ].join('\n'),
    });
    if (!sent.sent && !sent.skipped) await logServerError(`[${words.action}] refused`, context);
  } catch (err) {
    await logServerError(`[${words.action}] threw: ${describeError(err)}`, context);
  }
}
