import { isMigrationMissingCode } from '@/lib/admin/server-codes';
import { CORRECTION_COLUMNS, toRoundCorrection, type CorrectionRow } from '@/lib/golf/round-correction/types';
import { heldTable } from '@/lib/supabase/held-table';
import type { ChTeamRound } from './team-rounds-shape';

/** A change to a posted event round that the coach has not answered yet (RND-C18), as the coach's Rounds page lists it. */
export interface ChWaitingCorrection {
  id: string;
  roundId: string;
  playerId: string;
  player: string;
  /** yyyy-mm-dd: the day the round was played. */
  date: string;
  course: string;
  hole: number;
  scoreBefore: number;
  scoreAfter: number;
}

type Row = Partial<CorrectionRow> & { round_id?: string };

/** The longest-waiting first. A round this page can't show (its player left, or it has no score) is not offered. */
export function toWaitingCorrections(rows: readonly Row[], rounds: readonly ChTeamRound[]): ChWaitingCorrection[] {
  const byId = new Map(rounds.filter((r) => !r.former).map((r) => [r.id, r]));
  return rows.flatMap((row): ChWaitingCorrection[] => {
    const c = toRoundCorrection(row);
    const round = row.round_id ? byId.get(row.round_id) : undefined;
    if (!c || !round) return [];
    return [{ id: c.id, roundId: round.id, playerId: round.playerId, player: round.player, date: round.date, course: round.course, hole: c.holeNumber, scoreBefore: c.scoreBefore, scoreAfter: c.scoreAfter }];
  });
}

/** The corrections waiting on this team's coaches: the row keeps the team that was asked, which a round may not carry. Held table (20261223170000): not there yet reads as none. */
export async function readWaitingCorrections(supabase: object, teamId: string): Promise<{ data: Row[]; error: unknown }> {
  const res = await heldTable(supabase, 'golf_round_corrections')
    .select(`round_id, ${CORRECTION_COLUMNS}`)
    .eq('team_id', teamId)
    .eq('status', 'waiting')
    .order('created_at', { ascending: true })
    .limit(200);
  if (res.error) return { data: [], error: isMigrationMissingCode(res.error.code) ? null : res.error };
  return { data: res.data ?? [], error: null };
}
