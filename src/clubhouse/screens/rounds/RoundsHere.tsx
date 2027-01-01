'use client';

import Link from 'next/link';
import { AnimatePresence, m } from 'motion/react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { ChCompareCard } from '../../data/compare-rounds';
import { compareRounds } from '../../data/compare-rounds';
import { shortDate } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import type { ChLibraryRound } from '../../data/rounds-shape';
import { formatToPar, toParWords } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { chFade, chTween } from '../../lib/motion';
import { plural } from '../../lib/plural';
import { useChMotionMode } from '../../lib/reduced-motion';
import { useChPhone } from '../../lib/use-phone';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { NoData } from '../../ui/NoData';
import { ScorePlate } from './frame/ScorePlate';
import { TYPE_LABEL } from './labels';
import { PieceCard } from './PieceCard';
import { flowGeometry } from './RoundZones';

/**
 * P-7 4.2.7: the player's rounds at the course, newest first, each opening its review; and Compare, which picks two
 * 18-hole rounds with every hole and lays them over each other (CH-11530). A round that can't be compared says why.
 */

/** "Tournament" over "Blue tees, 34 putts": what the round was, then what it was played on, and "Not counted" when no figure reads it. */
function wordsOf(r: ChLibraryRound, desk: boolean): { first: string; rest: string } {
  const facts = [
    r.type ? TYPE_LABEL[r.type] : null,
    r.tee,
    r.holes === 18 && (r.type || r.tee) ? null : `${r.holes} holes`,
    // On a desk the putts have a column of their own.
    desk || r.putts == null ? null : plural(r.putts, 'putt'),
    // Practice counts in this page's average, so only a round left out of every figure says so.
    r.countable ? null : 'Not counted',
  ].filter((x): x is string => !!x);
  return { first: facts[0]!, rest: facts.slice(1).join(', ') };
}

/** The desk's own columns: each a heading, and what a round has under it. */
const COLUMNS: ReadonlyArray<{ key: string; label: string; of: (r: ChLibraryRound) => string | null }> = [
  { key: 'nines', label: 'Out, in', of: (r) => (r.holes === 18 && r.out != null && r.inn != null ? `${r.out}, ${r.inn}` : null) },
  { key: 'fairways', label: 'Fairways', of: (r) => (r.fairways ? `${r.fairways.hit} of ${r.fairways.of}` : null) },
  { key: 'greens', label: 'Greens', of: (r) => (r.greens ? `${r.greens.hit} of ${r.greens.of}` : null) },
  { key: 'putts', label: 'Putts', of: (r) => (r.putts == null ? null : String(r.putts)) },
];

function RowFace({ r, desk, best }: { r: ChLibraryRound; desk: boolean; best: boolean }) {
  const { first, rest } = wordsOf(r, desk);
  return (
    <>
      <span className="ch-ch-row__d ch-num">{shortDate(r.date)}</span>{' '}
      <span className="ch-ch-row__w">
        <b>
          {first}{' '}
          {best && <em className="ch-ch-row__best">Best</em>}
        </b>{' '}
        {rest && <span className="ch-num">{rest}</span>}
      </span>{' '}
      {desk &&
        COLUMNS.map((c) => (
          <span key={c.key} className={`ch-ch-row__c ch-num is-${c.key}`}>
            <span className="ch-sr-only">{c.label}</span>{' '}
            {c.of(r) ?? <NoData label="not recorded" />}{' '}
          </span>
        ))}
      <b className="ch-ch-row__s ch-num">{r.score}</b> {r.toPar != null && <ScorePlate toPar={r.toPar} text={formatToPar(r.toPar)} label={toParWords(r.toPar)} />}
    </>
  );
}

export function RoundsHere({ rounds, cards, title }: { rounds: ChLibraryRound[]; cards: Record<string, ChCompareCard>; title: string }) {
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const mode = useChMotionMode();
  const desk = !useChPhone();
  const full = rounds.filter((r) => r.holes === 18 && r.countable);
  // Two rounds or more: an only round is not a best.
  const bestId = full.length >= 2 ? full.reduce((a, r) => (r.score < a.score ? r : a)).id : null;
  const press = usePressPrefetch();
  const canCompare = Object.keys(cards).length >= 2;
  const toggle = (id: string) => {
    haptic('select');
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? [p[1]!, id] : [...p, id]));
  };
  const stop = () => {
    setComparing(false);
    setPicked([]);
    setOpen(false);
  };
  // The newer round is named first.
  const pair = picked.length === 2 ? ([...picked].map((id) => cards[id]!).sort((a, b) => (a.date < b.date ? 1 : -1)) as [ChCompareCard, ChCompareCard]) : null;
  const away = mode === 'full' ? { opacity: 0, y: '100%' } : { opacity: 0, y: 0 };
  return (
    <>
      <PieceCard
        className="ch-ch-rounds"
        flush
        title={title}
        action={
          canCompare ? (
            <button data-ctl="CTL-P011-045" type="button" className="ch-ch-textbtn" onClick={() => (comparing ? stop() : setComparing(true))}>
              {comparing ? 'Cancel' : 'Compare'}
              {!comparing && <Icon icon={ChevronRight} size={16} />}
            </button>
          ) : undefined
        }
      >
        {desk && (
          <div className={`ch-ch-row ch-ch-rowhead${comparing ? ' is-comparing' : ''}`} aria-hidden="true">
            <span className="ch-ch-row__d">Date</span>
            <span className="ch-ch-row__w">Round</span>
            {COLUMNS.map((c) => (
              <span key={c.key} className={`ch-ch-row__c is-${c.key}`}>
                {c.label}
              </span>
            ))}
            <span className="ch-ch-row__e">Score</span>
          </div>
        )}
        <ul className="ch-ch-rows">
          {rounds.map((r) => {
            if (!comparing) {
              const href = `/golf/dashboard/rounds/${r.id}`;
              return (
                <li key={r.id}>
                  <Link data-ctl="CTL-P011-047" data-rf-row="" prefetch={false} className="ch-ch-row" href={href} {...press(href)}>
                    <RowFace r={r} desk={desk} best={r.id === bestId} />
                  </Link>
                </li>
              );
            }
            const ok = !!cards[r.id];
            const on = picked.includes(r.id);
            const why = ok ? null : r.holes === 9 ? 'nine holes' : 'no hole scores';
            return (
              <li key={r.id}>
                <button data-ctl="CTL-P011-046"
                  type="button"
                  role="checkbox"
                  data-rf-row=""
                  aria-checked={on}
                  aria-disabled={!ok}
                  className={'ch-ch-row ch-cmp-row' + (on ? ' is-on' : '') + (ok ? '' : ' is-off')}
                  aria-label={ok ? `Compare ${shortDate(r.date)}, ${r.score}` : `${shortDate(r.date)}, ${r.score}. Can’t compare: ${why}`}
                  onClick={() => ok && toggle(r.id)}
                >
                  <span className="ch-cmp-row__c" aria-hidden="true">
                    {on && <Icon icon={Check} size={14} />}
                  </span>
                  <RowFace r={r} desk={desk} best={r.id === bestId} />
                  {why && <span className="ch-cmp-row__y">Can’t compare: {why}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </PieceCard>
      <AnimatePresence>
        {comparing && (
          <m.div
            key="bar"
            className="ch-cmp-bar"
            role="region"
            aria-label="Compare"
            initial={mode === 'off' ? false : away}
            animate={{ opacity: 1, y: mode === 'full' ? '0%' : 0 }}
            exit={away}
            transition={mode === 'full' ? chTween('base') : chFade(mode)}
          >
            <span className="ch-sr-only" aria-live="polite">
              {picked.length === 2 ? '2 chosen' : `${picked.length} of 2 chosen`}
            </span>
            {pair ? (
              <Button data-ctl="CTL-P011-048" variant="primary" className="ch-ch-key" onClick={() => setOpen(true)}>
                Compare {shortDate(pair[0].date)} and {shortDate(pair[1].date)}
              </Button>
            ) : (
              <span className="ch-cmp-bar__t">Choose two rounds</span>
            )}
          </m.div>
        )}
      </AnimatePresence>
      {pair && <CompareSheet open={open} onClose={() => setOpen(false)} a={pair[0]} b={pair[1]} />}
    </>
  );
}

const HOLES = 18;
const AXIS = [1, 3, 6, 9, 12, 15, 18] as const;
/** The least room between the two end labels, as a share of the chart's height. */
const LABEL_GAP = 11;
const total = (scores: readonly number[]) => scores.reduce((t, s) => t + s, 0);

function CompareSheet({ open, onClose, a, b }: { open: boolean; onClose: () => void; a: ChCompareCard; b: ChCompareCard }) {
  const c = useMemo(() => compareRounds(a, b), [a, b]);
  // Both start level with par, one step before hole 1.
  const lines = { a: [0, ...c.cumA], b: [0, ...c.cumB] };
  const all = [...lines.a, ...lines.b];
  const lo = Math.min(...all);
  const { x, y } = flowGeometry({ x0: 0, x1: 100, top: 0, height: 100, holes: HOLES + 1, lo, hi: Math.max(...all, lo + 1) });
  const points = (v: readonly number[]) => v.map((p, i) => `${x(i + 1)},${y(p)}`);
  const at = (left: number, top: number) => ({ '--ch-carc-x': `${left}%`, '--ch-carc-y': `${top}%` }) as CSSProperties;
  const [endA, endB] = [lines.a[HOLES]!, lines.b[HOLES]!];
  const [ya, yb] = [y(endA), y(endB)];
  const push = endA === endB ? 0 : Math.max(0, LABEL_GAP - Math.abs(ya - yb)) / 2;
  const [la, lb] = ya <= yb ? [ya - push, yb + push] : [ya + push, yb - push];
  const clear = [la, ...(endA === endB ? [] : [lb])].every((v) => Math.abs(v - y(0)) > LABEL_GAP - 2);
  const sides = [
    { key: 'a' as const, card: a, end: endA, tint: 'green' },
    { key: 'b' as const, card: b, end: endB, tint: 'sand' },
  ];
  const summary = `${c.summary.replace(' · ', ', ')}.`;
  return (
    <Modal head="large" open={open} onClose={onClose} title={`${shortDate(a.date)} vs ${shortDate(b.date)}`} width={760} code="CH-11530">
      <div className="ch-cmp2">
        <div className="ch-cmp2__two">
          {sides.map((s) => (
            <div key={s.key}>
              <span className={`ch-cmp2__k is-${s.key}`}>{shortDate(s.card.date)}</span>
              <b className="ch-num">{s.card.score}</b>
              <span className="ch-num">{formatToPar(s.end)}</span>
            </div>
          ))}
        </div>
        <p className="ch-cmp2__sum">{summary}</p>
        <div className="ch-carc is-compare" role="img" aria-label={summary}>
          <div className="ch-carc__plot" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="ch-carc__svg">
              <polygon className="ch-carc__band" points={[...points(lines.a), ...points(lines.b).reverse()].join(' ')} />
              <line className="ch-carc__par" x1={0} x2={100} y1={y(0)} y2={y(0)} />
              <polyline className="ch-carc__last" points={points(lines.b).join(' ')} />
              <polyline className="ch-carc__mean" points={points(lines.a).join(' ')} />
            </svg>
            {clear && (
              <span className="ch-carc__lab" style={at(100, y(0))}>
                Par
              </span>
            )}
            <span className="ch-carc__dot is-b" style={at(100, yb)} />
            <span className="ch-carc__dot" style={at(100, ya)} />
            <span className="ch-carc__lab is-end ch-num" style={at(100, la)}>
              {formatToPar(endA)}
            </span>
            {endA !== endB && (
              <span className="ch-carc__lab ch-num" style={at(100, lb)}>
                {formatToPar(endB)}
              </span>
            )}
            {AXIS.map((n) => (
              <span key={n} className="ch-carc__n ch-num" style={at(x(n + 1), 100)}>
                {holeLabel(n)}
              </span>
            ))}
          </div>
        </div>
        <ul className="ch-cmp__legend">
          {sides.map((s) => (
            <li key={s.key}>
              <i className={`is-${s.key}`} aria-hidden="true" />
              {shortDate(s.card.date)}, better holes tinted {s.tint}
            </li>
          ))}
        </ul>
        <div className="ch-cmp2__nines">
          {[0, 9].map((from) => {
            const cells = c.cells.slice(from, from + 9);
            return (
              <table key={from} className="ch-cmp2__t ch-num">
                <thead>
                  <tr>
                    <th scope="col">Hole</th>
                    {cells.map((cell) => (
                      <th key={cell.n} scope="col">
                        {holeLabel(cell.n)}
                      </th>
                    ))}
                    <th scope="col">{from ? 'In' : 'Out'}</th>
                  </tr>
                </thead>
                <tbody>
                  {sides.map((s) => (
                    <tr key={s.key}>
                      <th scope="row">{shortDate(s.card.date)}</th>
                      {cells.map((cell) => (
                        <td key={cell.n} className={cell.better === s.key ? `is-${s.key}` : undefined}>
                          {cell[s.key]}
                          {cell.better === s.key && <span className="ch-sr-only">, better</span>}
                        </td>
                      ))}
                      <td>
                        <b>{total(cells.map((cell) => cell[s.key]))}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
