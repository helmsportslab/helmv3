import { NoData } from '../../ui/NoData';
import { scoreKind, type ScoreKind } from '../../ui/ScoreMark';

/**
 * RD-002: a round's 18 holes as marks only, two rows of nine with the Out and In totals at the right: no digits, no hole numbers
 * (helm-redesigns' call). A hole is judged by `scoreKind` (ui/ScoreMark.tsx), so a score is classed in one place:
 *   par          a small dot
 *   birdie       a filled green circle
 *   eagle        a filled green circle with an outer ring
 *   bogey        an outlined square
 *   double+      a double square (outlined, with a second outline inside)
 *   not scored   a hollow circle
 * `empty` draws the strip as an empty card's outline: 18 hollow circles and "–" in both totals, nothing real.
 */
export interface StripHole {
  n: number;
  par: number | null;
  score: number | null;
}

export type Mark = ScoreKind | 'par' | 'open';

export const markOf = (h: StripHole): Mark => (h.score == null || h.par == null ? 'open' : scoreKind(h.score, h.par) || 'par');

export const total = (list: readonly StripHole[]): number | null => (list.length > 0 && list.every((h) => h.score != null) ? list.reduce((s, h) => s + (h.score as number), 0) : null);

const COUNT_WORD: Record<'eagle' | 'birdie' | 'bogey' | 'double', [string, string]> = {
  eagle: ['eagle', 'eagles'],
  birdie: ['birdie', 'birdies'],
  bogey: ['bogey', 'bogeys'],
  double: ['double bogey or worse', 'doubles or worse'],
};

/** The strip in words, for VoiceOver and the test: what is drawn is what is said. */
export function scorecardStripLabel(holes: readonly StripHole[] | null): string {
  if (!holes) return 'Scorecard, no round yet';
  const front = holes.filter((h) => h.n <= 9);
  const back = holes.filter((h) => h.n > 9);
  const count = (k: keyof typeof COUNT_WORD) => holes.filter((h) => markOf(h) === k).length;
  const parts = (['eagle', 'birdie', 'bogey', 'double'] as const).flatMap((k) => {
    const n = count(k);
    return n ? [`${n} ${COUNT_WORD[k][n === 1 ? 0 : 1]}`] : [];
  });
  const outs = total(front);
  const ins = total(back);
  const sums = [outs != null ? `Out ${outs}` : '', ins != null ? `In ${ins}` : ''].filter(Boolean).join(', ');
  return ['Scorecard', sums, parts.join(', ')].filter(Boolean).join('. ');
}

function Row({ cells, sum }: { cells: ReadonlyArray<{ key: string; mark: Mark }>; sum: number | null }) {
  return (
    <div className="ch-h-strip__row" role="presentation">
      {cells.map((c) => (
        <i key={c.key} className="ch-h-strip__m" data-mark={c.mark} />
      ))}
      <b className="ch-h-strip__sum ch-num">{sum ?? <NoData />}</b>
    </div>
  );
}

export function ScorecardStrip({ holes, empty = false }: { holes?: readonly StripHole[] | null; empty?: boolean }) {
  if (empty || !holes) {
    const blank = (from: number) => Array.from({ length: 9 }, (_, i) => ({ key: `e${from + i}`, mark: 'open' as Mark }));
    return (
      <div className="ch-h-strip is-empty" role="img" aria-label={scorecardStripLabel(null)}>
        <Row cells={blank(1)} sum={null} />
        <Row cells={blank(10)} sum={null} />
      </div>
    );
  }
  const nines = [holes.filter((h) => h.n <= 9), holes.filter((h) => h.n > 9)].filter((n) => n.length > 0);
  return (
    <div className="ch-h-strip" role="img" aria-label={scorecardStripLabel(holes)}>
      {nines.map((nine) => (
        <Row key={nine[0]!.n} cells={nine.map((h) => ({ key: `h${h.n}`, mark: markOf(h) }))} sum={total(nine)} />
      ))}
    </div>
  );
}
