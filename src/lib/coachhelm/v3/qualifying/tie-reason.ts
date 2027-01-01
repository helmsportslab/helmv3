import type { SelectionCandidate } from './types';

/**
 * Why a level player was given the last place on score (Q-114), or null. The reason stays for as long as the place was a
 * choice: the tie still stands, or it ended only because a player level with them became the coach's pick. A player on
 * score outright has none, whatever was written while they were level.
 */
export function tiePlaceReason(c: SelectionCandidate, candidates: readonly SelectionCandidate[]): string | null {
  if (c.selection?.selection_type !== 'top_score' || !c.selection.coach_reasoning) return null;
  if (c.tied_at_cut) return c.selection.coach_reasoning;
  const place = c.leaderboard_position ?? null;
  const levelPick = place !== null && candidates.some((o) => o.player_id !== c.player_id && o.selection?.selection_type === 'coach_pick' && o.leaderboard_position === place);
  return levelPick ? c.selection.coach_reasoning : null;
}
