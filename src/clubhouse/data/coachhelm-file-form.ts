import { courseDisplayName } from './course-key';
import { formatAvg, formatToPar, printedDelta } from '../lib/format';
import { deltaTone, diffSe, meanSe } from '../lib/stats-signal';
import { rebuiltHref } from '../shell/nav';
import { fileDay } from './coachhelm-file-shape';
import { lastTenRounds, playerScoringAverage } from './figure-window';
import type { ChRound } from './season';

/**
 * The player's last ten rounds as scores, for the file and Your reads: the same rounds "Where the strokes go" reads (`lastTenRounds`),
 * and the same average Home and My stats print (`playerScoringAverage`), so no screen gives a second one. Only the one player's own
 * rounds ever reach it.
 */
export interface ChFormRound {
  id: string;
  date: string;
  course: string;
  score: number;
  toPar: number;
  /** "+2", "E", "−1". */
  printed: string;
  href: string | null;
}

export interface ChFileForm {
  /** "74.4". */
  average: string;
  /** Oldest to newest. */
  rounds: ChFormRound[];
  /** The lowest against par, the newer on a tie; null when it is the newest round, which has its own row. */
  best: ChFormRound | null;
  /** The newest five against the five before; null under ten rounds. The word says a change only past its noise (`deltaTone`). */
  halves: { last: string; before: string; word: 'Scoring better' | 'Scoring worse' | 'No clear change' } | null;
}

/** Fewer rounds than this is a list, not a form. */
export const FORM_MIN = 3;
const HALF = 5;

export function toChFileForm(rounds: readonly ChRound[], role: 'coach' | 'player', zone: string): ChFileForm | null {
  const ten = lastTenRounds(rounds);
  const { avg } = playerScoringAverage(rounds);
  const drawn: ChFormRound[] = ten
    .flatMap((r) =>
      r.total_score == null || r.score_to_par == null
        ? []
        : [{ id: r.id, date: fileDay(r.round_date, zone) ?? '', course: courseDisplayName(r) ?? 'Round', score: r.total_score, toPar: r.score_to_par, printed: formatToPar(r.score_to_par), href: rebuiltHref(`/golf/dashboard/rounds/${r.id}`, role) }],
    )
    .reverse();
  // A scored round with no par on file can't be drawn, and an average over rounds the card doesn't show would be wrong: no card then.
  if (avg == null || drawn.length < FORM_MIN || drawn.length < ten.filter((r) => r.total_score != null).length) return null;
  const newest = drawn[drawn.length - 1]!;
  const best = drawn.reduce((a, b) => (b.toPar <= a.toPar ? b : a));
  return { average: formatAvg(avg), rounds: drawn, best: best.id === newest.id ? null : best, halves: halvesOf(drawn.map((r) => r.score)) };
}

function halvesOf(scores: readonly number[]): ChFileForm['halves'] {
  if (scores.length < HALF * 2) return null;
  const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const before = scores.slice(0, HALF);
  const last = scores.slice(-HALF);
  const delta = mean(last) - mean(before);
  const tone = printedDelta(delta, 1) === 0 ? '' : deltaTone(delta, diffSe(meanSe([...last], 'score'), meanSe([...before], 'score')), true);
  return { last: formatAvg(mean(last)), before: formatAvg(mean(before)), word: tone === 'is-gain' ? 'Scoring better' : tone === 'is-loss' ? 'Scoring worse' : 'No clear change' };
}
