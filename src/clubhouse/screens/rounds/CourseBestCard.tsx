'use client';

import Link from 'next/link';
import { avgToPar, shortDate } from '../../data/course-page-shape';
import type { ChCardBest, ChCourseBestCard } from '../../data/course-insights';
import { holeLabel } from '../../data/hole-label';
import { formatFixed, toParWords } from '../../lib/format';
import { plural } from '../../lib/plural';
import { useChPhone } from '../../lib/use-phone';
import { ScoreMark } from '../../ui/ScoreMark';
import { PieceCard } from './PieceCard';

/**
 * The best of every hole (1 Jan 2027), the page's one large brass thing: a scorecard on the green of the lowest score ever
 * made on each hole here, and what they add up to. No single round has matched it. Each score opens the round it was made
 * in, at that hole. The card's facts (par, length, rating and slope) are on its second line.
 */

const sum = (hs: readonly ChCardBest[], f: (h: ChCardBest) => number) => hs.reduce((a, h) => a + f(h), 0);
const GROUPED = new Intl.NumberFormat('en-US');
const yardsWords = (y: number) => GROUPED.format(y);

/** "Eight under par, and 6 better than the best round here, 68." */
function claim(c: ChCourseBestCard): string {
  const toPar = c.total - c.par;
  const par = toPar === 0 ? 'Level par' : `${Math.abs(toPar)} ${toPar < 0 ? 'under' : 'over'} par`;
  const gap = c.bestRound == null ? 0 : c.bestRound - c.total;
  return gap > 0 ? `${par}, ${gap} better than the best round here` : `${par} over ${plural(c.holes.length, 'hole')}`;
}

export function CourseBestCard({ card: c, selected, onSelect, who }: { card: ChCourseBestCard; selected: number; onSelect: (n: number) => void; who: string | null }) {
  const phone = useChPhone();
  const nines = [c.holes.slice(0, 9), c.holes.slice(9)].filter((n) => n.length);
  const tables = phone ? nines : [c.holes];
  const facts = [
    `Par ${c.par}`,
    c.yards == null ? null : `${yardsWords(c.yards)} yards`,
    c.rating != null && c.slope != null ? `rated ${formatFixed(c.rating, 1)}, slope ${c.slope}` : null,
    c.plays === c.rounds ? `from ${plural(c.rounds, 'round')}` : `each hole played ${c.plays} times or more`,
  ];
  const total = (
    <p className="ch-cbest__sum">
      <b className="ch-num">{c.total}</b> <span className="ch-num">{claim(c)}</span>
    </p>
  );
  return (
    <PieceCard
      className="ch-cbest ch-scoreboard"
      title={who ? `${who}’s best on every hole` : 'Your best on every hole'}
      sub={<span className="ch-num">{facts.filter(Boolean).join(', ')}</span>}
      action={phone ? undefined : total}
    >
      {phone && total}
      <div className="ch-cbest__in">
        {tables.map((t, i) => (
          <div key={i} className="ch-cbest__nine">
            {/* Above the phone's card, where no size of text can push them off its side. */}
            {phone && (
              <p>
                <b>{nines.length === 1 ? 'Every hole' : i ? 'Back nine' : 'Front nine'}</b> <span className="ch-num">{`par ${sum(t, (h) => h.par)}`}</span> <strong className="ch-num">{sum(t, (h) => h.best)}</strong>
              </p>
            )}
            <div className="ch-cbest__slide">
              <Card holes={t} split={!phone && nines.length === 2} nine={i} selected={selected} onSelect={onSelect} phone={phone} />
            </div>
          </div>
        ))}
      </div>
    </PieceCard>
  );
}

type Column = { h: ChCardBest } | { total: string; of: readonly ChCardBest[] };

function Card({ holes, split, nine, selected, onSelect, phone }: { holes: readonly ChCardBest[]; split: boolean; nine: number; selected: number; onSelect: (n: number) => void; phone: boolean }) {
  const cols: Column[] = split
    ? [...holes.slice(0, 9).map((h) => ({ h })), { total: 'Out', of: holes.slice(0, 9) }, ...holes.slice(9).map((h) => ({ h })), { total: 'In', of: holes.slice(9) }]
    : [...holes.map((h) => ({ h })), ...(phone ? [] : [{ total: 'Out', of: holes }])];
  const row = (label: string, cell: (h: ChCardBest) => React.ReactNode, total: (hs: readonly ChCardBest[]) => React.ReactNode, cls?: string) => (
    <tr className={cls}>
      <th scope="row">{label}</th>
      {cols.map((c) =>
        'h' in c ? (
          <td key={c.h.n} className={c.h.n === selected ? 'is-sel' : undefined}>
            {cell(c.h)}
          </td>
        ) : (
          <td key={c.total} className="is-total">
            {total(c.of)}
          </td>
        ),
      )}
    </tr>
  );
  const long = holes.every((h) => h.yards != null);
  return (
    <table className={`ch-cbest__t ch-num${holes.length > 9 ? ' is-long' : ''}`}>
      <caption className="ch-sr-only">{split || holes.length > 9 ? 'Every hole' : nine ? 'Back nine' : 'Front nine'}</caption>
      <thead>
        <tr>
          <th scope="col">Hole</th>
          {cols.map((c) =>
            'h' in c ? (
              <th key={c.h.n} scope="col" className={c.h.n === selected ? 'is-sel' : undefined}>
                <button data-ctl="CTL-P011-283" type="button" aria-pressed={c.h.n === selected} onClick={() => onSelect(c.h.n)}>
                  <span className="ch-sr-only">Hole</span>{' '}
                  {holeLabel(c.h.n)}
                </button>
              </th>
            ) : (
              <th key={c.total} scope="col" className="is-total">
                {c.total}
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {row('Par', (h) => h.par, (hs) => sum(hs, (h) => h.par))}
        {!phone && long && row('Yards', (h) => h.yards, (hs) => yardsWords(sum(hs, (h) => h.yards as number)))}
        {/* Eighteen averages don't fit a phone's columns; the hole's card and the list there have them. */}
        {!phone && row('Average', (h) => avgToPar(h.avg), (hs) => avgToPar(sum(hs, (h) => h.avg)), 'is-avg')}
        {row(
          'Best',
          (h) => (
            <Link data-ctl="CTL-P011-282" prefetch={false} href={`/golf/dashboard/rounds/${h.roundId}?hole=${h.n}`}>
              <ScoreMark score={h.best} par={h.par} size="sm" hidden />
              <span className="ch-sr-only">{`Hole ${holeLabel(h.n)}, best ${h.best}, ${toParWords(h.best - h.par)}, on ${shortDate(h.date)}. Open the round at this hole`}</span>
            </Link>
          ),
          (hs) => <b>{sum(hs, (h) => h.best)}</b>,
          'is-best',
        )}
      </tbody>
    </table>
  );
}
