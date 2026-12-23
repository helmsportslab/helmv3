/** What a player reads when an unfinished round keeps them on the team. The database's own refusal is written for a coach. */
export const FINISH_ROUND_FIRST = 'You have a round in progress. Finish or discard it, then leave.';

/** The database's refusal to take a player off a team while they have a saved round (`prevent_team_member_active_round_stranding`). */
export function isSavedRoundRefusal(error: { code?: string; message?: string }): boolean {
  return error.code === '55000' || /has a saved (in-progress )?round/i.test(error.message ?? '');
}

/**
 * What leaving a team keeps and costs, for the question on the desk and on the phone. The way back is said both ways,
 * because a request with the team code waits for a coach and an invite link does not.
 */
export function leaveTeamWords(rounds: number | null | undefined): string {
  const kept = rounds == null || rounds === 0 ? 'your rounds' : rounds === 1 ? 'your 1 round' : `your ${rounds.toLocaleString('en-US')} rounds`;
  return `You keep ${kept} and your stats. You lose the team chat, calendar and practice plans right away. To come back, open your coach’s invite link, or send the team code and wait for your coach to approve you.`;
}
