/** What a player reads when an unfinished round keeps them on the team. The database's own refusal is written for a coach. */
export const FINISH_ROUND_FIRST = 'You have a round in progress. Finish or discard it, then leave.';

/** The database's refusal to take a player off a team while they have a saved round (`prevent_team_member_active_round_stranding`). */
export function isSavedRoundRefusal(error: { code?: string; message?: string }): boolean {
  return error.code === '55000' || /has a saved (in-progress )?round/i.test(error.message ?? '');
}
