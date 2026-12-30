/**
 * "Weekly team email" (Settings › Notifications), read one way everywhere: on only when the coach turned it on.
 *
 * Settings used to read "never chosen" as on, the Monday brief as off and the weekly recap as on, so the switch said On
 * and no email came (SET-C10). No row, a null and a false are all off. Only that switch turns it on: the code that
 * creates a coach's row for any other setting writes `WEEKLY_TEAM_EMAIL_OFF`, because the column itself starts as true.
 */
export function wantsWeeklyTeamEmail(philosophy: { email_digest_enabled?: boolean | null } | null | undefined): boolean {
  return philosophy?.email_digest_enabled === true;
}

/** The column's value for a row made by anything but the switch. */
export const WEEKLY_TEAM_EMAIL_OFF = { email_digest_enabled: false } as const;
