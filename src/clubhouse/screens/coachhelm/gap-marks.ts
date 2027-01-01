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

/** One number of decimals for every mark: two where one would print different figures alike ("0.0" for both −0.04 and 0.03), none from ten up. */
function placesFor(values: readonly number[]): 0 | 1 | 2 {
  if (values.every((v) => Math.abs(v) >= 10)) return 0;
  const alike = (places: number) => new Set(values).size > new Set(values.map((v) => formatFixed(v, places))).size;
  return alike(1) && !alike(2) ? 2 : 1;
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
  const places = c?.unit === '%' ? 0 : placesFor([c?.own, shown, c?.tour].filter((v): v is number => v != null));
  const fmt = (v: number) => `${formatFixed(v, places)}${points ? ' pts' : (c?.unit ?? '')}`;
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

/** A figure back as the number it prints, so a difference is the one a reader gets by taking one printed figure from the other. */
const printedValue = (figure: string): number => Number(figure.replace('\u2212', '-').replace(/[^\d.-]/g, ''));

/** The gap the scale draws, from the player to the figure it runs to: "0.8 to close", "0.3 ahead", "23 pts apart" for two of the player's own rates; null when level. */
export function gapLabel(gap: ReadGap): string | null {
  const you = gap.marks.find((m) => m.id === 'you');
  const to = gap.marks.find((m) => m.id === 'tour') ?? gap.marks.find((m) => m.id === 'team');
  if (!you || !to) return null;
  const { toClose, ahead } = gapWords({ ...gap, marks: [you, to] });
  const words = toClose ?? ahead;
  if (!words) return null;
  const by = words.replace(/ (to|on) the (team|Tour)$/, '');
  if (to.label !== 'Tour' && to.label !== 'Team') return `${by} apart`;
  const who = to.id === 'team' ? 'the team' : 'the Tour';
  return toClose ? `${by} to close on ${who}` : `${by} ahead of ${who}`;
}

/**
 * How far the player stands from each figure on the scale, in words: "0.4 to the team, 0.8 to the Tour", or what they are ahead by. A
 * figure level with theirs as printed is in neither.
 */
export function gapWords(gap: ReadGap): { toClose: string | null; ahead: string | null } {
  const you = gap.marks.find((m) => m.id === 'you');
  if (!you) return { toClose: null, ahead: null };
  const own = printedValue(you.figure);
  const places = you.figure.match(/\.(\d+)/)?.[1]?.length ?? 0;
  const unit = /%$|\bpts$/.test(you.figure) ? ' pts' : '';
  const say = (behind: boolean, word: 'to' | 'on') =>
    gap.marks
      .flatMap((m) => {
        if (m.id === 'you') return [];
        const theirs = printedValue(m.figure);
        const by = Math.round((gap.higherBetter ? theirs - own : own - theirs) * 10 ** places) / 10 ** places;
        return by === 0 || by > 0 !== behind ? [] : [`${formatFixed(Math.abs(by), places)}${unit} ${word} the ${m.id === 'team' ? 'team' : 'Tour'}`];
      })
      .join(', ') || null;
  return { toClose: say(true, 'to'), ahead: say(false, 'on') };
}
