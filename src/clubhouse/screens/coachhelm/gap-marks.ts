import type { ChHelmBar, ChInsight } from '../../data/coachhelm-shape';
import { formatFixed } from '../../lib/format';
import type { GapMark } from './GapScale';

export interface ReadGap {
  marks: GapMark[];
  higherBetter: boolean;
  percent: boolean;
}

/** A read that is itself a gap between two of the player's own rates ("Downhill 58%, Level 81%"): the side it is about, and the one it is measured against. */
export function pairGap(bars: readonly ChHelmBar[] | null | undefined): ReadGap | null {
  const weak = bars?.find((b) => b.weak);
  const other = bars?.find((b) => !b.weak);
  if (!weak || !other || bars!.length !== 2) return null;
  const mark = (id: GapMark['id'], b: ChHelmBar): GapMark => ({ id, label: b.label, value: b.pct, figure: `${Math.round(b.pct)}%` });
  return { marks: [mark('you', weak), mark('tour', other)], higherBetter: true, percent: true };
}

/**
 * The read's figures on the gap scale (GapScale.tsx): the player, and whichever of the team and the Tour is on file; a read about two of
 * the player's own rates draws those. Nothing is drawn for a figure that isn't there. `team` stands in only for a read that carries none
 * of its own, so a read shows one Team number wherever it opens.
 */
export function gapOf(i: ChInsight, who: string, team: number | null = null, teamBasis: string | null = null): ReadGap {
  const c = i.compare;
  const shown = c?.team ?? team;
  // A gap between two rates is in points ("23 pts"), never a rate of its own.
  const points = /\bpts?$/.test(i.value);
  const fmt = (v: number) => `${formatFixed(v, c?.unit === '%' ? 0 : Math.abs(v) < 10 ? 1 : 0)}${points ? ' pts' : (c?.unit ?? '')}`;
  const pair = points && shown == null && c?.tour == null ? pairGap(i.evidence.bars) : null;
  if (pair) return pair;
  if (!c || c.own == null) return { marks: [{ id: 'you', label: who, value: 0, figure: i.evidence.gauge?.you ?? i.value }], higherBetter: true, percent: false };
  return {
    marks: [
      { id: 'you', label: who, value: c.own, figure: fmt(c.own) },
      ...(shown != null ? [{ id: 'team' as const, label: 'Team', sub: c.team == null ? teamBasis : null, value: shown, figure: fmt(shown) }] : []),
      ...(c.tour != null ? [{ id: 'tour' as const, label: 'Tour', value: c.tour, figure: fmt(c.tour) }] : []),
    ],
    higherBetter: c.higherBetter,
    percent: c.unit === '%' && !points,
  };
}

/**
 * How far the player stands from each figure they are read against, in words: "0.4 to the team, 0.8 to the Tour", or what they are ahead
 * by. A figure level with theirs as printed is in neither.
 */
export function gapWords(you: { value: number; display: string }, lines: ReadonlyArray<{ source: string; label: string; value: number }>, higherBetter: boolean): { toClose: string | null; ahead: string | null } {
  const share = /%$/.test(you.display);
  const say = (behind: boolean, word: 'to' | 'on') =>
    lines
      .flatMap((l) => {
        const by = higherBetter ? l.value - you.value : you.value - l.value;
        const printed = formatFixed(Math.abs(by), share ? 0 : 1);
        if (Number(printed) === 0 || by > 0 !== behind) return [];
        return [`${printed}${share ? ' pts' : ''} ${word} the ${l.source === 'team_pool' ? 'team' : l.label}`];
      })
      .join(', ') || null;
  return { toClose: say(true, 'to'), ahead: say(false, 'on') };
}
