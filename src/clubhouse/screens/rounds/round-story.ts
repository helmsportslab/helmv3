import type { ChReviewHole, ChReviewShot } from '../../data/round-review-shape';
import { formatFixed } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { feetOf, flow, type FlowPoint } from './round-insights';

/**
 * What happened on a hole, in the words of its own shots: the reason a hole cost a stroke or won one, and how each missed
 * green ended. A hole whose shots were not tracked has no reason, and none is made up.
 */

const LIE: Partial<Record<ChReviewShot['lie'], string>> = { rough: 'the rough', sand: 'sand', fairway: 'the fairway' };
const OFF: Record<string, string> = { Tee: 'off the tee', Approach: 'on the approach', [TERMS.sgArg.short]: 'around the green', Putt: 'on the green' };
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const puttsOf = (h: ChReviewHole) => h.putts ?? (h.shots.filter((s) => s.kind === 'Putt' && !s.penalty).length || null);
const played = (h: ChReviewHole) => h.shots.filter((s) => !s.penalty);

/** The shots from around the green before the first putt: each one's distance, and what it lay in (where the shot before it finished). */
function chips(h: ChReviewHole): Array<{ from: string | null; lie: string | null }> {
  const shots = played(h);
  const putt = shots.findIndex((s) => s.kind === 'Putt');
  return shots.flatMap((s, i) => (s.kind === TERMS.sgArg.short && (putt < 0 || i < putt) ? [{ from: s.from, lie: i > 0 ? (LIE[shots[i - 1]!.lie] ?? null) : null }] : []));
}

const missed = (s: ChReviewShot | undefined) => s?.miss?.replace(/^missed /, '') ?? null;

/** Why a hole went over par: the one or two things that cost most, in the order they happened. */
export function whyOver(h: ChReviewHole): string | null {
  if (!h.shots.length) return null;
  const shots = played(h);
  const putts = puttsOf(h);
  const near = chips(h);
  const c = near[0];
  // `cost` ranks the reasons; `at` is the order of play.
  const why: Array<{ cost: number; at: number; words: string }> = [];
  const lost = h.shots.findIndex((s) => s.lie === 'penalty' || s.penalty);
  // The stroke that took the penalty: its own row, or the one before the penalty's. It is one bad shot, so it gives one reason.
  const by = lost < 0 ? undefined : h.shots[lost]!.kind === 'Penalty' ? h.shots[lost - 1] : h.shots[lost];
  if (lost >= 0) {
    why.push({ cost: 6, at: lost, words: `penalty ${OFF[by?.kind ?? ''] ?? ''}`.trim() });
  }
  const tee = shots.find((s) => s.kind === 'Tee');
  if (h.fairway === false && tee && tee !== by) why.push({ cost: 1, at: 0, words: `missed the fairway${missed(tee) ? ` ${missed(tee)}` : ''}` });
  // The last approach is the one that had the green to find; one before it was a lay-up.
  const approach = shots.findLastIndex((s) => s.kind === 'Approach');
  // A par 5's second shot that left a chip may have been a lay-up, which the tracker also asks a side of.
  const layUp = h.par === 5 && approach === 1 && near.length > 0;
  if (h.gir === false && approach >= 0 && !layUp && shots[approach] !== by && shots[approach]!.lie !== 'green' && missed(shots[approach])) why.push({ cost: 2, at: approach, words: `approach missed ${missed(shots[approach])}` });
  if (c && near.length >= 2) why.push({ cost: 4, at: 50, words: `${near.length} shots to reach the green${c.from ? ` from ${c.from}` : ''}` });
  if (putts != null && putts >= 3) {
    const first = shots.find((s) => s.kind === 'Putt');
    why.push({ cost: 5, at: 60, words: `${putts} putts${first?.from ? ` from ${first.from}` : ''}` });
  } else if (c && near.length === 1 && putts === 2) why.push({ cost: 3, at: 50, words: `no up and down${c.from ? ` from ${c.from}` : ''}` });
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
  if (end?.lie !== 'hole') return null;
  const c = chips(h).at(-1);
  const from = c?.from ? ` from ${c.from}${c.lie ? ` in ${c.lie}` : ''}` : '';
  if (end.kind !== 'Putt') return end.from ? `Holed out from ${end.from}` : null;
  const putts = shots.filter((s) => s.kind === 'Putt').length;
  const ft = feetOf(end.from);
  if (putts === 1 && c) return `Up and down${from}${ft != null && ft > KICK_IN_FT ? `, holing ${end.from}` : ''}`;
  if (putts === 1 && ft != null) return ft <= KICK_IN_FT && h.gir !== false ? `Hit it to ${end.from}` : `Holed a putt from ${end.from}`;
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
  const saves = points.filter((p) => p.delta === 0 && at.get(p.n)!.gir === false).sort((a, b) => far(b) - far(a) || a.n - b.n);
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
    const c = chips(h)[0];
    const putt = played(h).find((s) => s.kind === 'Putt');
    return [{ n: h.n, score: h.score, par: h.par, saved: h.score <= h.par, from: c?.from ? [c.from, c.lie?.replace(/^the /, '')].filter(Boolean).join(', ') : null, left: feetOf(putt?.from ?? null), putts: puttsOf(h) }];
  });
}

/** "1.3 better than usual" for a score, where lower is better; "about your usual" within half a stroke. */
export function againstUsual(value: number, usual: number, whose: string): { words: string; is: 'better' | 'worse' | 'same' } {
  const d = Math.round((usual - value) * 10) / 10;
  if (Math.abs(d) < 0.5) return { words: `about ${whose} usual`, is: 'same' };
  return { words: `${formatFixed(Math.abs(d)).replace(/\.0$/, '')} ${d > 0 ? 'better' : 'worse'} than usual`, is: d > 0 ? 'better' : 'worse' };
}

/**
 * The one thing behind most of the strokes given away, in a sentence: what the player works on and what the coach says. Half of
 * them or more, and two at least; when two causes cover the same strokes, the narrower one is named.
 */
export function pattern(holes: readonly ChReviewHole[]): string | null {
  const lost = holes.flatMap((h) => (h.score != null && h.par != null && h.score > h.par ? [{ h, by: h.score - h.par }] : []));
  const gave = lost.reduce((a, l) => a + l.by, 0);
  const causes: Array<[(h: ChReviewHole) => boolean, string]> = [
    [(h) => h.shots.some((s) => s.lie === 'penalty' || s.penalty), 'on holes with a penalty'],
    [(h) => (puttsOf(h) ?? 0) >= 3, 'on holes with three putts or more'],
    [(h) => h.gir === false, 'after a missed green'],
  ];
  const counted = causes.map(([is, words]) => ({ words, n: lost.filter((l) => is(l.h)).reduce((a, l) => a + l.by, 0) }));
  const top = counted.reduce((a, b) => (b.n > a.n ? b : a));
  if (top.n < 2 || top.n * 2 < gave) return null;
  return `${top.n === gave ? (gave === 2 ? 'Both' : `All ${gave}`) : `${top.n} of the ${gave}`} strokes given away came ${top.words}`;
}
