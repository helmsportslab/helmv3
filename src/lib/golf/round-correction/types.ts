/**
 * RND-C18: a hole of a posted round the player asked to change (`golf_round_corrections`, migration 20261223170000).
 *
 * A practice round changes at once (`applied`); a qualifier or tournament round waits for the coach (`waiting`) and its score
 * does not move until the yes. The row keeps both sides, so the round can say what it was.
 */
import type { ShotRecord } from '@/lib/types/golf';

export type RoundCorrectionStatus = 'applied' | 'waiting' | 'declined' | 'withdrawn';

/** What the review shows of one correction. */
export type RoundCorrection = {
  id: string;
  holeNumber: number;
  status: RoundCorrectionStatus;
  scoreBefore: number;
  scoreAfter: number;
  /** ISO timestamps: when it was asked, and when it was answered or applied. */
  askedAt: string;
  decidedAt: string | null;
};

/**
 * What the hole was when the sheet opened: its shot rows and how many corrections it had. A correction gives every shot a new row
 * and adds one to the count, so a save from a sheet opened before another correction is refused instead of undoing it.
 */
export type SeenHole = { shotIds: string[]; corrections: number };

/** A posted hole as the correction sheet opens on it. */
export type CorrectableHole = {
  number: number;
  par: number;
  yardage: number | null;
  /** The posted score. It can be higher than the saved shots add up to: some old rounds are missing a shot. */
  score: number;
  shots: ShotRecord[];
  seen: SeenHole;
};

export type LoadHoleResult = { success: true; hole: CorrectableHole } | { success: false; error: string };

export type CorrectHoleInput = { roundId: string; holeNumber: number; shots: ShotRecord[]; seen: SeenHole };

export type CorrectHoleResult =
  | { success: true; status: 'applied' | 'waiting'; scoreBefore: number; scoreAfter: number }
  /** `changed`: the hole is no longer the one the sheet opened on, so saving again can't work until it is opened again. */
  | { success: false; error: string; changed?: true };

export type DecideCorrectionResult =
  | { success: true; status: 'applied' | 'declined' | 'withdrawn' }
  | { success: false; error: string };

/** The columns the review reads, and the row they come back as. */
export const CORRECTION_COLUMNS = 'id, hole_number, status, score_before, score_after, created_at, decided_at';

export type CorrectionRow = {
  id: string;
  hole_number: number;
  status: string;
  score_before: number;
  score_after: number;
  created_at: string;
  decided_at: string | null;
};

const STATUSES: readonly string[] = ['applied', 'waiting', 'declined', 'withdrawn'];

export function toRoundCorrection(row: Partial<CorrectionRow>): RoundCorrection | null {
  if (!row.id || row.hole_number == null || row.score_before == null || row.score_after == null || !row.created_at) return null;
  if (!STATUSES.includes(row.status ?? '')) return null;
  return {
    id: row.id,
    holeNumber: row.hole_number,
    status: row.status as RoundCorrectionStatus,
    scoreBefore: row.score_before,
    scoreAfter: row.score_after,
    askedAt: row.created_at,
    decidedAt: row.decided_at ?? null,
  };
}

/**
 * Whether a change goes to the coach first: the round counts in a qualifier or a linked tournament, each of which has a team, or it is
 * an event round of its own team. Some rounds carry no team and still count in a team's event. An event type with no team anywhere has
 * nobody to ask and changes at once. The database (request_golf_round_correction) has the last word.
 */
export function correctionWaitsForCoach(round: { teamId: string | null; roundType: string | null; qualifierId: string | null; tournamentLink: boolean }): boolean {
  if (round.qualifierId != null || round.tournamentLink) return true;
  return round.teamId != null && ['qualifier', 'qualifying', 'tournament'].includes(round.roundType ?? '');
}
