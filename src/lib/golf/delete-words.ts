/**
 * What deleting an account removes, what stays, and how long it takes: one wording for every place that says it (Settings
 * on the desk and the phone, the support page and the privacy policy).
 *
 * True of: the delete route (src/app/api/account/delete/route.ts) with the rules in the migrations
 * 20261223043000_deleted_player_leaves_only_rounds.sql and 20261223041000_account_delete_clears_logs.sql, and the requests
 * to outside companies, due in DELETE_DAYS days. Change those first, then these words.
 */

/** Days until the copies held outside our own database are gone. The same number an emailed request gets. */
export const DELETE_DAYS = 30;

export interface DeleteWords {
  /** Short lines, each a thing that is removed. */
  goes: readonly string[];
  /** Short lines, each a thing that stays. */
  stays: readonly string[];
}

export const DELETE_WORDS: Readonly<Record<'player' | 'coach', DeleteWords>> = {
  player: {
    goes: ['Your profile, photo and sign-in', 'Messages and files you sent', 'Your goals, classes, notes and CoachHelm history'],
    stays: ['Your rounds and results, without your name'],
  },
  coach: {
    goes: ['Your profile, photo and sign-in', 'Messages and files you sent', 'Your CoachHelm chats and settings'],
    stays: ['Your team, its players and their rounds', 'Events, tasks and announcements you added, without your name'],
  },
};

export const DELETE_TIMING = `Your account goes right away. Copies held by the companies that help us run GolfHelm go within ${DELETE_DAYS} days.`;

/** The same facts in one breath, for a page that answers "How do I delete my account?". */
export const DELETE_ANSWER = `It goes right away and can't be undone. In GolfHelm, a player's rounds and results stay without a name, and a coach's team stays with its players.`;
