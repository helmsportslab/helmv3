'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronRight, CircleDashed, Flag, History, Scale } from 'lucide-react';
import { courseHref } from '../../data/course-key';
import { shortDate } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import type { ChReviewHistory, ChRoundsHere, ChUsualFigures } from '../../data/round-history-shape';
import { distribution, type ChRoundReview } from '../../data/round-review-shape';
import { scoreName } from './track/labels';
import { changeTone, formatFixed, formatSigned, formatToPar } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { Meter, StatFigure } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { ScoreMark } from '../../ui/ScoreMark';
import { Tile } from '../../ui/Tile';
import type { HeadFigure } from './frame/RoundsHead';
import { parSplit } from './round-insights';
import { againstUsual, decided, missedGreens, pattern, type DecidedHole } from './round-story';

/**
 * The round's story, under its card (Nick, 1 Jan 2027: "more detail and intentionality on each screen"): the holes that made
 * the score and why, each kind of hole against par, how the missed greens ended, and the round among the others here.
 * Its brass is the shared one (styles/brass.css): the player's own usual is the brass tick on every bar here.
 */

/** A hole's number as the plate at its tee; filled for the hole the page has open, as on the scorecard. */
const Plate = ({ n, open }: { n: number | string; open: boolean }) => (
  <span className={'ch-rv-plate ch-num' + (open ? ' ch-br-chosen' : '')} aria-hidden="true">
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
  /** The rows a press brought in follow each other by a frame or so; the rest were already there. */
  const late = (i: number) => (all && i >= first ? ({ '--ch-rv-late': Math.min(i - first, 6) } as CSSProperties) : undefined);
  return { list, late, shown: all || !over ? rows : rows.slice(0, first), rest: all || !over ? 0 : rows.length - first, open: () => setAll(true) };
}

const ROWS = 4;

function DecidedRows({ rows, label, nineStart, sel, onHole }: { rows: readonly DecidedHole[]; label: string; nineStart: ChRoundReview['nineStart']; sel: number; onHole: (n: number) => void }) {
  const { list, late, shown, rest, open } = useMore(rows, ROWS);
  return (
    <>
      <ul ref={list} className="ch-rv-why" aria-label={label}>
        {shown.map((h, i) => {
          // Past a triple there is no name for it, and "+4 Par 3" reads as a sum.
          const name = h.saved ? 'Par saved' : h.delta > 3 ? `${h.delta} over` : scoreName(h.score, h.par);
          return (
            <li key={h.n} style={late(i)}>
              <button data-ctl="CTL-P011-042" type="button" data-ch-press="" className="ch-rv-why__row" aria-current={h.n === sel || undefined} onClick={() => onHole(h.n)}>
                <span className="ch-sr-only">{`Hole ${holeLabel(h.n, nineStart)}, `}</span>
                <Plate n={holeLabel(h.n, nineStart)} open={h.n === sel} />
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

/** The scoring bar's segments, best first. A bar holds only what the round has. */
const RESULTS: Array<{ of: string; one: string; many: string; is: string }> = [
  { of: 'Eagle+', one: 'Eagle or better', many: 'Eagles or better', is: 'eagle' },
  { of: 'Birdie', one: 'Birdie', many: 'Birdies', is: 'birdie' },
  { of: 'Par', one: 'Par', many: 'Pars', is: 'par' },
  { of: 'Bogey', one: 'Bogey', many: 'Bogeys', is: 'bogey' },
  { of: 'Double+', one: 'Double or worse', many: 'Doubles or worse', is: 'double' },
];

/** How the holes were scored, as one bar and its key. */
function Scored({ holes }: { holes: ChRoundReview['holes'] }) {
  const results = useMemo(() => {
    const counts = distribution(holes);
    return RESULTS.map((k) => ({ ...k, count: counts.find((d) => d.label === k.of)?.count ?? 0 })).filter((k) => k.count > 0);
  }, [holes]);
  if (!results.length) return null;
  return (
    <div className="ch-rv-dist">
      <span className="ch-rv-dist__b" aria-hidden="true">
        {results.map((k) => (
          <i key={k.of} className={`is-${k.is}`} style={{ '--ch-rv-p': k.count } as CSSProperties} />
        ))}
      </span>
      <ul className="ch-rv-dist__k" aria-label="Scoring distribution">
        {results.map((k) => (
          <li key={k.of}>
            <i className={`is-${k.is}`} aria-hidden="true" />
            <b className="ch-num">{k.count}</b> {k.count === 1 ? k.one : k.many}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What decided it: the strokes given away on one side, the strokes won on the other, each hole with what happened there. */
export function DecidedCard({ review: r, sel, onHole }: { review: ChRoundReview; sel: number; onHole: (n: number) => void }) {
  const { lost, won, gave, earned } = useMemo(() => decided(r.holes), [r.holes]);
  const why = useMemo(() => pattern(r.holes), [r.holes]);
  if (!r.holes.some((h) => h.score != null && h.par != null)) return null;
  const pick = (n: number) => {
    haptic('select');
    onHole(n);
  };
  // How the holes were scored stands on the side with fewer rows, where there is room for it.
  const scored = <Scored holes={r.holes} />;
  const saves = won.filter((h) => h.saved).length;
  return (
    <Tile title="What decided it" icon={Scale} rank="lead" className="ch-rv-tile ch-rv-decided">
      <p className={why ? 'ch-rv-point ch-num' : 'ch-rv-sub'}>{why ?? 'The holes that made the score'}</p>
      {(gave > 0 || earned > 0) && (
        <span className="ch-rv-scale" aria-hidden="true">
          {gave > 0 && <i style={{ flexGrow: gave }} />}
          {earned > 0 && <i className="is-won" style={{ flexGrow: earned }} />}
        </span>
      )}
      <div className="ch-rv-sides">
        <section aria-label="Given away">
          <h3>
            <b className="ch-num">{gave}</b> {pluralWord(gave, 'stroke')} given away
          </h3>
          {lost.length ? <DecidedRows rows={lost} nineStart={r.nineStart} sel={sel} label="Holes over par" onHole={pick} /> : <p className="ch-rv-side0">No hole over par.</p>}
          {won.length > lost.length && scored}
        </section>
        <section aria-label="Earned back">
          <h3>
            <b className="ch-num">{earned}</b> earned back{saves > 0 && <small className="ch-num">{`, ${plural(saves, 'par')} saved`}</small>}
          </h3>
          {won.length ? <DecidedRows rows={won} nineStart={r.nineStart} sel={sel} label="Holes won or saved" onHole={pick} /> : <p className="ch-rv-side0">No birdies, and no par saved from off the green.</p>}
          {won.length <= lost.length && scored}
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
  const up = (v: number, to: number) => Math.ceil(v / to - 1e-9) * to;
  const [low, high] = [Math.max(0, -Math.min(...values)), Math.max(0.5, ...values)];
  // Every line of the axis is a whole step from par, so par is always one of them.
  const step = up(high, 0.5) + up(low, 0.5) > 2 ? 1 : 0.5;
  const hi = up(high, step);
  const lo = -up(low, step);
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const strokes = rows.map((p) => ({ ...p, sum: Math.round((p.avg as number) * p.holes) }));
  const worst = strokes.reduce((a, b) => ((b.avg as number) > (a.avg as number) ? b : a));
  return (
    <Tile title="By par" icon={Flag} className="ch-rv-tile ch-rv-bypar">
      <p className="ch-rv-sub ch-num">{(worst.avg as number) > 0 ? `The par ${worst.par}s were hardest, ${formatSigned(worst.avg, 2)} a hole` : 'No kind of hole over par'}</p>
      <dl className="ch-rv-pars">
        {strokes.map((p) => {
          const v = p.avg as number;
          const u = usual?.par[p.par] ?? null;
          const [a, b] = [placed(Math.min(0, v), lo, hi), placed(Math.max(0, v), lo, hi)];
          return (
            <div key={p.par}>
              <dt>
                {`Par ${p.par}s`}
                <small className="ch-num">{`${plural(p.holes, 'hole')}, ${formatToPar(p.sum)}`}</small>
              </dt>
              <dd>
                <span className="ch-rv-pars__track" aria-hidden="true">
                  {ticks.map((t) => (
                    <i key={t} className={'ch-rv-grid' + (t === 0 ? ' is-zero' : '')} style={{ left: `${placed(t, lo, hi)}%` }} />
                  ))}
                  {Math.abs(v) >= 0.005 && <i className={'ch-rv-pars__v ' + changeTone(v, true, 2)} style={{ left: `${a}%`, width: `${b - a}%` }} />}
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

/** Around the green: every green missed, where the next shot came from, how far it left the first putt, and whether the par was saved. */
export function AroundGreenCard({ review: r, usual, waiting, sel, onHole }: { review: ChRoundReview; usual: ChUsualFigures | null; waiting: boolean; sel: number; onHole: (n: number) => void }) {
  const rows = useMemo(() => missedGreens(r.holes), [r.holes]);
  const { list, late, shown, rest, open } = useMore(rows, 5);
  if (!rows.length) return null;
  const saved = rows.filter((g) => g.saved).length;
  const rate = Math.round((saved / rows.length) * 100);
  const usually = usual?.saves == null ? null : Math.round(usual.saves * 100);
  const lefts = rows.flatMap((g) => (g.left == null ? [] : [g.left]));
  const far = Math.max(30, Math.ceil(Math.max(0, ...lefts) / 10) * 10);
  return (
    <Tile title="Around the green" icon={CircleDashed} className="ch-rv-tile ch-rv-saves">
      <StatFigure label="Par saved after a missed green" value={`${saved} of ${rows.length}`} unit={usually == null ? (waiting ? '\u00a0' : undefined) : <span className="ch-rv-tousual ch-num">{`Usually ${usually}%`}</span>}>
        <Meter value={rate} benchmark={usually} label={`Saved ${rate}%${usually == null ? '' : `, usually ${usually}%`}`} />
      </StatFigure>
      {/* Without shots the rows would only say again what the card above does. */}
      {(lefts.length > 0 || rows.some((g) => g.from)) && (
        <>
          {lefts.length > 1 && <p className="ch-rv-saves__avg ch-num">{`${Math.round(lefts.reduce((a, b) => a + b, 0) / lefts.length)} ft left for the first putt, on average`}</p>}
          <ul ref={list} className="ch-rv-why" aria-label="Greens missed">
            {shown.map((g, i) => (
              <li key={g.n} style={late(i)}>
                <button
                  data-ctl="CTL-P011-271"
                  type="button"
                  data-ch-press=""
                  className="ch-rv-why__row"
                  aria-current={g.n === sel || undefined}
                  onClick={() => {
                    haptic('select');
                    onHole(g.n);
                  }}
                >
                  <span className="ch-sr-only">{`Hole ${holeLabel(g.n, r.nineStart)}, `}</span>
                  <Plate n={holeLabel(g.n, r.nineStart)} open={g.n === sel} />
                  <span className="ch-rv-why__t ch-num">
                    <b>{g.from ?? scoreName(g.score, g.par)}</b>
                    <span>
                      {g.saved ? <em>Saved</em> : <span className="ch-sr-only">Not saved</span>}
                      {g.putts != null && (
                        <>
                          {g.saved ? ', ' : <span className="ch-sr-only">, </span>}
                          {g.putts ? plural(g.putts, 'putt') : 'no putt needed'}
                        </>
                      )}
                    </span>
                  </span>
                  {g.left != null && (
                    <span className="ch-rv-left ch-num">
                      <span className="ch-rv-left__t" aria-hidden="true">
                        <i className={g.saved ? 'is-saved' : undefined} style={{ left: `${(g.left / far) * 100}%` }} />
                      </span>
                      <b>
                        <span className="ch-sr-only">, </span>
                        {`${g.left} ft`}
                        <span className="ch-sr-only"> left</span>
                      </b>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {lefts.length > 0 && (
            <p className="ch-rv-left is-axis ch-num" aria-hidden="true">
              <span className="ch-rv-left__t">
                <span>Hole</span>
                <span>{`${far} ft`}</span>
              </span>
              <b />
            </p>
          )}
          {rest > 0 && (
            <button data-ctl="CTL-P011-272" type="button" data-ch-press="" className="ch-rv-morebtn" onClick={open}>
              {`Show ${rest} more`}
            </button>
          )}
        </>
      )}
    </Tile>
  );
}

const ORDINAL = new Intl.PluralRules('en-US', { type: 'ordinal' });
const SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinal = (n: number) => `${n}${SUFFIX[ORDINAL.select(n)] ?? 'th'}`;

/** "Lowest of 10 rounds here", "4th lowest of 10 rounds here", "Ties 2nd lowest of 10 rounds here". */
export function rankWords(p: Pick<ChRoundsHere, 'rank' | 'tied' | 'of'>): string {
  const last = p.rank > 1 && p.rank === p.of - (p.tied ? 1 : 0);
  const place = last ? 'highest' : p.rank === 1 ? 'lowest' : `${ordinal(p.rank)} lowest`;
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
  // The course page is for players on the team.
  const href = course && !(coach && r.playerFormer) && rebuiltHref(courseHref(course.key, coach ? { player: r.playerId } : {}), coach ? 'coach' : 'player');
  return (
    <Tile
      title="Rounds here"
      icon={History}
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
      <div className="ch-rv-here__in">
        <div className="ch-rv-here__say">
          <StatFigure label={name} value={d.is === 'same' ? 'Level' : formatFixed(diff, 1)} unit={d.is === 'same' ? 'with the average here' : `${d.is} than the average here`} />
          <p className="ch-rv-here__rank ch-num">{rankWords(played)}</p>
          <p className="ch-rv-key ch-num">
            <svg width="18" height="2" aria-hidden="true">
              <line className="ch-br-ref" x2="18" y1="1" y2="1" />
            </svg>
            {`Average of the other ${played.of - 1}: ${formatFixed(played.average, 1)}`}
          </p>
          {rounds.length < played.of && <p className="ch-rv-sub ch-num">{`${rounds.length} of the ${played.of} drawn`}</p>}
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
              <line className="ch-br-ref" x2="100" y1={y(played.average)} y2={y(played.average)} />
              <polyline points={rounds.map((h, i) => `${x(i)},${y(h.score)}`).join(' ')} />
            </svg>
            <ul>
              {rounds.map((h, i) => {
                // The line leaves a low point upwards, so its score stands under it.
                const near = [rounds[i - 1], rounds[i + 1]].filter((n) => n != null);
                const under = near.every((n) => n.score < h.score);
                const style = { '--ch-rv-y': y(h.score) / 100, left: `${x(i)}%`, width: `${100 / rounds.length}%` } as CSSProperties;
                const face = (
                  <>
                    <b>{h.score}</b>
                    <i className={'ch-br-pt' + (h.here ? ' ch-br-pt--key' : '')} aria-hidden="true" />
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
                      <Link data-ctl="CTL-P011-273" href={`/golf/dashboard/rounds/${h.id}`} prefetch={false} data-ch-press="">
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
