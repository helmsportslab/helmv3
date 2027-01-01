'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
import { courseHref } from '../../data/course-key';
import { shortDate } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import type { ChReviewHistory, ChRoundsHere, ChUsualFigures } from '../../data/round-history-shape';
import type { ChRoundReview } from '../../data/round-review-shape';
import { scoreName } from './track/labels';
import { formatFixed, formatSigned } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { Icon } from '../../ui/Icon';
import { ScoreMark } from '../../ui/ScoreMark';
import { Tile } from '../../ui/Tile';
import type { HeadFigure } from './frame/RoundsHead';
import { parSplit } from './round-insights';
import { againstUsual, decided, missedGreens, type DecidedHole } from './round-story';

/**
 * The round's story, under its card (Nick, 1 Jan 2027: "more detail and intentionality on each screen"): the holes that made
 * the score and why, each kind of hole against par, how the missed greens ended, and the round among the others here.
 * On this page brass marks the player's own usual, and nothing else drawn in a chart is brass.
 */

/** A hole's number as the plate at its tee. */
const Plate = ({ n }: { n: number | string }) => (
  <span className="ch-rv-plate ch-num" aria-hidden="true">
    {n}
  </span>
);

/** The brass mark's key, said once in each card that draws one. */
export function UsualKey({ usual, whose, waiting }: { usual: ChUsualFigures | null; whose: string; waiting: boolean }) {
  // Its line is held while the other rounds are on their way, so nothing under it moves when they land.
  if (!usual) return waiting ? <p className="ch-rv-key" aria-hidden="true">{'\u00a0'}</p> : null;
  return (
    <p className="ch-rv-key ch-num">
      <i aria-hidden="true" />
      {`${whose} usual, last ${usual.rounds} rounds${usual.practice ? ', practice included' : ''}`}
    </p>
  );
}

/** Rows past the first few wait behind one key, and stay open once shown; the first new one takes the focus the key had. */
function useMore<T>(rows: readonly T[], first: number) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (all) list.current?.querySelectorAll('button')[first]?.focus({ preventScroll: true });
  }, [all, first]);
  const over = rows.length > first + 1;
  return { list, shown: all || !over ? rows : rows.slice(0, first), rest: all || !over ? 0 : rows.length - first, open: () => setAll(true) };
}

const ROWS = 4;

function DecidedRows({ rows, label, nineStart, onHole }: { rows: readonly DecidedHole[]; label: string; nineStart: ChRoundReview['nineStart']; onHole: (n: number) => void }) {
  const { list, shown, rest, open } = useMore(rows, ROWS);
  return (
    <>
      <ul ref={list} className="ch-rv-why" aria-label={label}>
        {shown.map((h) => {
          const name = h.saved ? 'Par saved' : scoreName(h.score, h.par);
          return (
            <li key={h.n}>
              <button data-ctl="CTL-P011-042" type="button" data-ch-press="" className="ch-rv-why__row" onClick={() => onHole(h.n)}>
                <span className="ch-sr-only">{`Hole ${holeLabel(h.n, nineStart)}, `}</span>
                <Plate n={holeLabel(h.n, nineStart)} />
                <span className="ch-rv-why__t">
                  <b>{name}</b> <small>{`Par ${h.par}`}</small>
                  {h.why && <span>{h.why}</span>}
                </span>
                <span className="ch-sr-only">{`, ${h.score}`}</span>
                <ScoreMark score={h.score} par={h.par} size="sm" hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {rest > 0 && (
        <button data-ctl="CTL-P011-270" type="button" data-ch-press="" className="ch-rv-morebtn" onClick={open}>
          {`Show ${rest} more`}
        </button>
      )}
    </>
  );
}

/** What decided it: the strokes given away on one side, the strokes won on the other, each hole with what happened there. */
export function DecidedCard({ review: r, onHole }: { review: ChRoundReview; onHole: (n: number) => void }) {
  const { lost, won, gave, earned } = useMemo(() => decided(r.holes), [r.holes]);
  if (!lost.length && !won.length) return null;
  const pick = (n: number) => {
    haptic('select');
    onHole(n);
  };
  const saves = won.filter((h) => h.saved).length;
  return (
    <Tile title="What decided it" className="ch-rv-tile ch-rv-decided">
      <p className="ch-rv-sub">{r.shotsError || r.holes.every((h) => !h.shots.length) ? 'The holes that made the score' : 'The holes that made the score, and what happened on them'}</p>
      {(gave > 0 || earned > 0) && (
        <span className="ch-rv-scale" aria-hidden="true">
          {gave > 0 && <i className="is-loss" style={{ flexGrow: gave }} />}
          {earned > 0 && <i className="is-gain" style={{ flexGrow: earned }} />}
        </span>
      )}
      <div className="ch-rv-sides">
        <section aria-label="Given away">
          <h3>
            <b className="ch-num">{gave}</b> {pluralWord(gave, 'stroke')} given away
          </h3>
          {lost.length ? <DecidedRows rows={lost} nineStart={r.nineStart} label="Holes over par" onHole={pick} /> : <p className="ch-rv-side0">No hole over par.</p>}
        </section>
        <section aria-label="Earned back">
          <h3>
            <b className="ch-num">{earned}</b> earned back{saves > 0 && <small className="ch-num">{`, ${plural(saves, 'par')} saved`}</small>}
          </h3>
          {won.length ? <DecidedRows rows={won} nineStart={r.nineStart} label="Holes won or saved" onHole={pick} /> : <p className="ch-rv-side0">No birdies, and no par saved from off the green.</p>}
        </section>
      </div>
    </Tile>
  );
}

/** Places a value on a scale that runs from `lo` to `hi`. */
const placed = (v: number, lo: number, hi: number) => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;

/** Each kind of hole: the average against par on one axis, with the player's usual marked. */
export function ByParCard({ review: r, usual, whose, waiting }: { review: ChRoundReview; usual: ChUsualFigures | null; whose: string; waiting: boolean }) {
  const rows = useMemo(() => parSplit(r.holes).filter((p) => p.avg != null), [r.holes]);
  if (rows.length < 2) return null;
  const values = rows.flatMap((p) => [p.avg as number, usual?.par[p.par] ?? 0]);
  const half = (v: number) => Math.ceil(v * 2 - 1e-9) / 2;
  const hi = Math.max(0.5, half(Math.max(...values)));
  const lo = -half(Math.max(0, -Math.min(...values)));
  const step = hi - lo > 2 ? 1 : 0.5;
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const strokes = rows.map((p) => ({ ...p, sum: Math.round((p.avg as number) * p.holes) }));
  const worst = strokes.reduce((a, b) => (b.sum > a.sum ? b : a));
  return (
    <Tile title="By par" className="ch-rv-tile ch-rv-bypar">
      <p className="ch-rv-sub ch-num">{worst.sum > 0 ? `The par ${worst.par}s cost most, ${plural(worst.sum, 'stroke')} over ${plural(worst.holes, 'hole')}` : 'No kind of hole over par'}</p>
      <dl className="ch-rv-pars">
        {strokes.map((p) => {
          const v = p.avg as number;
          const u = usual?.par[p.par] ?? null;
          const [a, b] = [placed(Math.min(0, v), lo, hi), placed(Math.max(0, v), lo, hi)];
          return (
            <div key={p.par}>
              <dt>
                {`Par ${p.par}s`}
                <small className="ch-num">{plural(p.holes, 'hole')}</small>
              </dt>
              <dd>
                <span className="ch-rv-pars__track" aria-hidden="true">
                  {ticks.map((t) => (
                    <i key={t} className={'ch-rv-grid' + (t === 0 ? ' is-zero' : '')} style={{ left: `${placed(t, lo, hi)}%` }} />
                  ))}
                  {Math.abs(v) >= 0.005 && <i className={'ch-rv-pars__v ' + (v > 0 ? 'is-loss' : 'is-gain')} style={{ left: `${a}%`, width: `${b - a}%` }} />}
                  {u != null && <i className="ch-rv-usual" style={{ left: `${placed(u, lo, hi)}%` }} />}
                </span>
                <b className="ch-num">
                  {formatSigned(v, 2)}
                  {u != null && <span className="ch-sr-only">{`, usually ${formatSigned(u, 2)}`}</span>}
                </b>
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="ch-rv-pars__axis ch-num" aria-hidden="true">
        <span>
          {ticks.map((t) => (
            <i key={t} style={{ left: `${placed(t, lo, hi)}%` }}>
              {t === 0 ? 'Par' : formatSigned(t, step === 1 ? 0 : 1)}
            </i>
          ))}
        </span>
      </div>
      <UsualKey usual={usual} whose={whose} waiting={waiting} />
    </Tile>
  );
}

/** Around the green: every green missed, where the next shot came from, what it left, and whether the par was saved. */
export function AroundGreenCard({ review: r, usual, onHole }: { review: ChRoundReview; usual: ChUsualFigures | null; onHole: (n: number) => void }) {
  const rows = useMemo(() => missedGreens(r.holes), [r.holes]);
  const { list, shown, rest, open } = useMore(rows, 5);
  if (!rows.length) return null;
  const saved = rows.filter((g) => g.saved).length;
  return (
    <Tile title="Around the green" className="ch-rv-tile ch-rv-saves">
      <p className="ch-rv-sub">Par saved after a missed green</p>
      <p className="ch-rv-big">
        <b className="ch-num">{`${saved} of ${rows.length}`}</b>
        {usual?.saves != null && <span className="ch-rv-tousual ch-num">{`Usually ${Math.round(usual.saves * 100)}%`}</span>}
      </p>
      <ul ref={list} className="ch-rv-why" aria-label="Greens missed">
        {shown.map((g) => (
          <li key={g.n}>
            <button
              data-ctl="CTL-P011-271"
              type="button"
              data-ch-press=""
              className="ch-rv-why__row"
              onClick={() => {
                haptic('select');
                onHole(g.n);
              }}
            >
              <span className="ch-sr-only">{`Hole ${holeLabel(g.n, r.nineStart)}, `}</span>
              <Plate n={holeLabel(g.n, r.nineStart)} />
              <span className="ch-rv-why__t ch-num">
                <b>{g.from ?? scoreName(g.score, g.par)}</b>
                {(g.left != null || g.putts != null) && <span>{[g.left != null ? `${g.left} ft left` : null, g.putts != null ? (g.putts ? plural(g.putts, 'putt') : 'no putt needed') : null].filter(Boolean).join(', ')}</span>}
              </span>
              <span className={'ch-rv-tag ' + (g.saved ? 'is-saved' : 'is-lost')}>{g.saved ? 'Saved' : 'Not saved'}</span>
            </button>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button data-ctl="CTL-P011-272" type="button" data-ch-press="" className="ch-rv-morebtn" onClick={open}>
          {`Show ${rest} more`}
        </button>
      )}
    </Tile>
  );
}

const ORDINAL = new Intl.PluralRules('en-US', { type: 'ordinal' });
const SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinal = (n: number) => `${n}${SUFFIX[ORDINAL.select(n)] ?? 'th'}`;

/** "Lowest of 10 rounds here", "4th lowest of 10 rounds here", "Ties 2nd lowest of 10 rounds here". */
export function rankWords(p: Pick<ChRoundsHere, 'rank' | 'tied' | 'of'>): string {
  const place = p.rank === 1 ? 'lowest' : `${ordinal(p.rank)} lowest`;
  return p.tied ? `Ties the ${place} of ${p.of} rounds here` : `${place.charAt(0).toUpperCase()}${place.slice(1)} of ${p.of} rounds here`;
}

/** A round score axis: whole strokes, three or four lines, with the lowest score at the top as the running line has it. */
export function scoreAxis(scores: readonly number[]): { lo: number; hi: number; ticks: number[] } {
  const [min, max] = [Math.min(...scores), Math.max(...scores)];
  const step = [2, 4, 5, 10, 20].find((s) => Math.ceil(max / s) - Math.floor(min / s) <= 4) ?? 20;
  let lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (hi - lo < step * 2) {
    lo -= step;
    hi += step;
  }
  return { lo, hi, ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step) };
}

/** This round among the player's others at the course, by date: each is a way into that round. */
export function RoundsHereCard({ review: r, course, played, coach, phone }: { review: ChRoundReview; course: ChReviewHistory['course']; played: ChRoundsHere; coach: boolean; phone: boolean }) {
  const id = useId();
  // A phone draws the newest five, each a finger wide, and always the round that is open.
  const all = played.rounds;
  const at = all.findIndex((h) => h.here);
  const from = phone ? Math.max(0, Math.min(at, all.length - 5)) : 0;
  const rounds = phone ? all.slice(from, from + 5) : all;
  const { lo, hi, ticks } = scoreAxis([...rounds.map((x) => x.score), played.average]);
  const y = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const x = (i: number) => ((i + 0.5) / rounds.length) * 100;
  const own = rounds.find((h) => h.here)!;
  const d = againstUsual(own.score, played.average, '');
  const diff = Math.abs(played.average - own.score);
  const name = course?.name ?? r.course;
  const href = course && rebuiltHref(courseHref(course.key, coach ? { player: r.playerId } : {}), coach ? 'coach' : 'player');
  return (
    <Tile
      title="Rounds here"
      className="ch-rv-tile ch-rv-here"
      action={
        href ? (
          <Link data-ctl="CTL-P011-274" href={href} className="ch-rv-go">
            Course history
            <Icon icon={ChevronRight} size={16} />
          </Link>
        ) : undefined
      }
    >
      <p className="ch-rv-sub">{name}</p>
      <div className="ch-rv-here__in">
        <div className="ch-rv-here__say">
          <p className="ch-rv-big">
            <b className="ch-num">{d.is === 'same' ? 'Level' : formatFixed(diff, 1)}</b>
            <span>{d.is === 'same' ? 'with the average here' : `${d.is} than the average here`}</span>
          </p>
          <p className="ch-rv-here__rank ch-num">{rankWords(played)}</p>
          <p className="ch-rv-key ch-num">
            <i className="is-line" aria-hidden="true" />
            {`Average of the other ${played.of - 1}: ${formatFixed(played.average, 1)}`}
          </p>
        </div>
        <div className="ch-rv-plot ch-num" role="group" aria-labelledby={id}>
          <span id={id} className="ch-sr-only">{`Scores here, oldest first. Average ${formatFixed(played.average, 1)}.`}</span>
          <div className="ch-rv-plot__y" aria-hidden="true">
            {ticks.map((t) => (
              <i key={t} style={{ top: `${y(t)}%` }}>
                {t}
              </i>
            ))}
          </div>
          <div className="ch-rv-plot__in">
            {ticks.map((t) => (
              <i key={t} className="ch-rv-plot__g" style={{ top: `${y(t)}%` }} aria-hidden="true" />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={rounds.map((h, i) => `${x(i)},${y(h.score)}`).join(' ')} />
            </svg>
            <i className="ch-rv-plot__avg" style={{ top: `${y(played.average)}%` }} aria-hidden="true" />
            <ul>
              {rounds.map((h, i) => {
                // The line leaves a low point upwards, so its score stands under it.
                const near = [rounds[i - 1], rounds[i + 1]].filter((n) => n != null);
                const under = near.every((n) => n.score < h.score);
                const style = { '--ch-rv-y': y(h.score) / 100, left: `${x(i)}%`, width: `${100 / rounds.length}%` } as CSSProperties;
                const face = (
                  <>
                    <b>{h.score}</b>
                    <i aria-hidden="true" />
                    <small>{shortDate(h.date)}</small>
                  </>
                );
                return (
                  <li key={h.id} style={style} className={[h.here && 'is-here', under && 'is-under'].filter(Boolean).join(' ') || undefined}>
                    {h.here ? (
                      <span>
                        {face}
                        <span className="ch-sr-only">, this round</span>
                      </span>
                    ) : (
                      <Link data-ctl="CTL-P011-273" href={`/golf/dashboard/rounds/${h.id}`} prefetch={false}>
                        {face}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </Tile>
  );
}

/** The masthead's figures: what the card adds up to, each with the player's usual under it, or its share when there is none yet. */
export function headFigures(r: ChRoundReview, usual: ChUsualFigures | null, waiting: boolean): HeadFigure[] {
  const of = (label: string, c: { hit: number; of: number } | null, share: number | null | undefined): HeadFigure[] =>
    c ? [{ label, value: `${c.hit}/${c.of}`, note: waiting ? '\u00a0' : share != null ? `usually ${formatFixed(share * c.of, 1)}` : `${Math.round((c.hit / c.of) * 100)}%` }] : [];
  return [
    ...of('Fairways', r.fairways, usual?.fairways),
    ...of('Greens', r.greens, usual?.greens),
    ...(r.putts == null ? [] : [{ label: 'Putts', value: String(r.putts), note: waiting ? '\u00a0' : usual?.putts != null ? `usually ${formatFixed(usual.putts, 1)}` : `${formatFixed(r.putts / r.holesPlayed, 1)} a hole` }]),
  ];
}
