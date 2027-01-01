import type { ChReviewHole, ChReviewShot } from '../../data/round-review-shape';
import { plural } from '../../lib/plural';
import { feetOf, flow, type FlowPoint } from './round-insights';

/**
 * What happened on a hole, in the words of its own shots: the reason a hole cost a stroke or won one, and how each missed
 * green ended. A hole whose shots were not tracked has no reason, and none is made up.
 */

const LIE: Partial<Record<ChReviewShot['lie'], string>> = { rough: 'the rough', sand: 'sand', fairway: 'the fairway' };
const OFF: Record<string, string> = { Tee: 'off the tee', Approach: 'on the approach', 'Around green': 'around the green', Putt: 'on the green' };
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const puttsOf = (h: ChReviewHole) => h.putts ?? (h.shots.filter((s) => s.kind === 'Putt' && !s.penalty).length || null);
const played = (h: ChReviewHole) => h.shots.filter((s) => !s.penalty);

/** The first shot from around the green: how far out, and what it lay in (where the shot before it finished). */
function chip(h: ChReviewHole): { from: string | null; lie: string | null; count: number } | null {
  const shots = played(h);
  const i = shots.findIndex((s) => s.kind === 'Around green');
  if (i < 0) return null;
  return { from: shots[i]!.from, lie: i > 0 ? (LIE[shots[i - 1]!.lie] ?? null) : null, count: shots.filter((s) => s.kind === 'Around green').length };
}

const missed = (s: ChReviewShot | undefined) => s?.miss?.replace(/^missed /, '') ?? null;

/** Why a hole went over par: the one or two things that cost most, in the order they happened. */
export function whyOver(h: ChReviewHole): string | null {
  if (!h.shots.length) return null;
  const shots = played(h);
  const putts = puttsOf(h);
  const c = chip(h);
  // `cost` ranks the reasons; `at` is the order of play.
  const why: Array<{ cost: number; at: number; words: string }> = [];
  const lost = h.shots.findIndex((s) => s.lie === 'penalty' || s.penalty);
  if (lost >= 0) {
    const s = h.shots[lost]!;
    const by = s.penalty && s.kind === 'Penalty' ? h.shots[lost - 1] : s;
    why.push({ cost: 6, at: lost, words: `penalty ${OFF[by?.kind ?? ''] ?? ''}`.trim() });
  }
  const tee = shots.find((s) => s.kind === 'Tee');
  if (h.fairway === false && lost !== 0 && tee) why.push({ cost: 1, at: 0, words: `missed the fairway${missed(tee) ? ` ${missed(tee)}` : ''}` });
  // The last approach is the one that had the green to find; one before it was a lay-up.
  const approach = shots.findLastIndex((s) => s.kind === 'Approach');
  if (h.gir === false && approach >= 0 && shots[approach]!.lie !== 'green' && missed(shots[approach])) why.push({ cost: 2, at: approach, words: `approach missed ${missed(shots[approach])}` });
  if (c && c.count >= 2) why.push({ cost: 4, at: 50, words: `${c.count} shots to reach the green${c.from ? ` from ${c.from}` : ''}` });
  if (putts != null && putts >= 3) {
    const first = shots.find((s) => s.kind === 'Putt');
    why.push({ cost: 5, at: 60, words: `${putts} putts${first?.from ? ` from ${first.from}` : ''}` });
  } else if (c && c.count === 1 && putts === 2) why.push({ cost: 3, at: 50, words: `no up and down${c.from ? ` from ${c.from}` : ''}` });
  if (!why.length) return null;
  const two = why.sort((a, b) => b.cost - a.cost).slice(0, 2).sort((a, b) => a.at - b.at);
  return upper(two.map((w) => w.words).join(', then '));
}

/** An approach finishing this close made the hole; from further the putt did. */
const KICK_IN_FT = 6;

/** What won a hole, or saved par on one whose green was missed. */
export function whyWon(h: ChReviewHole): string | null {
  const shots = played(h);
  const end = shots[shots.length - 1];
  if (!end) return null;
  const c = chip(h);
  const from = c?.from ? ` from ${c.from}${c.lie ? ` in ${c.lie}` : ''}` : '';
  if (end.kind !== 'Putt') return end.lie === 'hole' && end.from ? `Holed out from ${end.from}` : null;
  const putts = shots.filter((s) => s.kind === 'Putt').length;
  const ft = feetOf(end.from);
  if (putts === 1 && c) return `Up and down${from}${ft != null && ft > KICK_IN_FT ? `, holing ${end.from}` : ''}`;
  if (putts === 1 && ft != null) return ft <= KICK_IN_FT ? `Hit it to ${end.from}` : `Holed a putt from ${end.from}`;
  const on = shots.findIndex((s) => s.lie === 'green') + 1;
  return putts === 2 && on > 0 && h.par != null && on < h.par - 2 ? `On the green in ${on}` : null;
}

export interface DecidedHole extends FlowPoint {
  why: string | null;
  /** A par made after missing the green: no stroke won against par, but one not lost. */
  saved?: boolean;
}

/** The holes that made the score: what was given away against par, and what was won or saved, the dearest first. */
export function decided(holes: readonly ChReviewHole[]): { lost: DecidedHole[]; won: DecidedHole[]; gave: number; earned: number } {
  const points = flow([...holes]);
  const at = new Map(holes.map((h) => [h.n, h]));
  const lost = points.filter((p) => p.delta > 0).sort((a, b) => b.delta - a.delta || a.n - b.n);
  const under = points.filter((p) => p.delta < 0).sort((a, b) => a.delta - b.delta || a.n - b.n);
  const far = (p: FlowPoint) => {
    const putt = at.get(p.n)!.shots.findLast((s) => s.kind === 'Putt');
    return feetOf(putt?.from ?? null) ?? 0;
  };
  const saves = points.filter((p) => p.delta === 0 && at.get(p.n)!.gir === false && chip(at.get(p.n)!) != null).sort((a, b) => far(b) - far(a) || a.n - b.n);
  return {
    lost: lost.map((p) => ({ ...p, why: whyOver(at.get(p.n)!) })),
    won: [...under.map((p) => ({ ...p, why: whyWon(at.get(p.n)!) })), ...saves.map((p) => ({ ...p, why: whyWon(at.get(p.n)!), saved: true }))],
    gave: lost.reduce((a, p) => a + p.delta, 0),
    earned: under.reduce((a, p) => a - p.delta, 0),
  };
}

export interface MissedGreen {
  n: number;
  score: number;
  par: number;
  saved: boolean;
  /** "28 yds, rough"; null when the shot was not tracked. */
  from: string | null;
  /** Feet left for the first putt. */
  left: number | null;
  putts: number | null;
}

/** Every green missed in regulation, in order: where the next shot was from, what it left, and whether par was saved. */
export function missedGreens(holes: readonly ChReviewHole[]): MissedGreen[] {
  return holes.flatMap((h) => {
    if (h.gir !== false || h.score == null || h.par == null) return [];
    const c = chip(h);
    const putt = played(h).find((s) => s.kind === 'Putt');
    return [{ n: h.n, score: h.score, par: h.par, saved: h.score <= h.par, from: c?.from ? [c.from, c.lie?.replace(/^the /, '')].filter(Boolean).join(', ') : null, left: feetOf(putt?.from ?? null), putts: puttsOf(h) }];
  });
}

/** "1.3 better than usual" for a score, where lower is better; "about your usual" within half a stroke. */
export function againstUsual(value: number, usual: number, whose: string): { words: string; is: 'better' | 'worse' | 'same' } {
  const d = Math.round((usual - value) * 10) / 10;
  if (Math.abs(d) < 0.5) return { words: `about ${whose} usual`, is: 'same' };
  return { words: `${Math.abs(d).toFixed(1).replace(/\.0$/, '')} ${d > 0 ? 'better' : 'worse'} than usual`, is: d > 0 ? 'better' : 'worse' };
}

export const savedWords = (saved: number, of: number) => `${saved} of ${plural(of, 'missed green')} saved`;
