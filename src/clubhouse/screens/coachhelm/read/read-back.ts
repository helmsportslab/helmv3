import { BRIEF_FROM, COACH_MONDAY_BRIEF_HREF, PLAYER_HELM_HREF, coachBoardFor } from '../../../data/coachhelm-views-shape';

/**
 * The page a read goes back to, one answer for the read and its loading page: the Monday brief when the read was opened from it, else
 * CoachHelm (a coach's opens on this player). The brief is a coach's page, so a player's read (`player` null) never goes back to it.
 */
export function readBack(player: string | null, from: string | null | undefined): { label: string; href: string } {
  if (player && from === BRIEF_FROM) return { label: 'Monday brief', href: COACH_MONDAY_BRIEF_HREF };
  return { label: 'CoachHelm', href: player ? coachBoardFor(player) : PLAYER_HELM_HREF.board };
}
