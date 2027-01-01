'use client';

import { CalendarDays, ChevronRight, MapPin, Medal, Target, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ChTeamRound } from '../../data/team-rounds-shape';
import type { ChCourseScoring, ChMover, ChPart, ChPartKey, ChPlayerWeeks, ChSeasonPoint } from '../../data/team-rounds-insight';
import { TREND_SAME_BELOW } from '../../data/team-events';
import { changeTone, formatFixed, formatSigned, printedDelta, toParWords } from '../../lib/format';
import { CH_DUR_MS } from '../../lib/motion';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { CardFoot, CardSub, CutRows, RoundPlate } from './EventBoard';
import { shortDay } from './parts';
import { ARRIVE, GROW, useBarsGrow } from './PlayerForm';

/**
 * The coach's Rounds beyond its lists (1 Jan 2027): how the season is going, who is moving and why. One rule runs through them:
 * brass is now (the latest event, a player's last five rounds, this week) or leads, and further right, or further up, is better
 * golf. The cards that answer a question carry a brass seat; the lists of rounds around them don't.
 */

/** A verdict's class, as `changeTone` names it. */
const TONE = { better: 'is-gain', worse: 'is-loss', quiet: 'is-quiet' } as const;

const avgToPar = (v: number) => (printedDelta(v, 1) === 0 ? 'E' : formatSigned(v, 1));
/** An average to par in words: "3.4 over par". */
const avgWords = (v: number) => (printedDelta(v, 1) === 0 ? 'even par' : `${formatFixed(Math.abs(v), 1)} ${v > 0 ? 'over' : 'under'} par`);
const at = (v: number) => ({ '--ch-trw-at': v }) as CSSProperties;

/* ---------- The season line (masthead) ---------- */

/** The last point has landed by `ARRIVE.last`, as the last of a player's bars has. */
const stepFor = (n: number) => (n > 1 ? Math.min(40, (ARRIVE.last - ARRIVE.wait - CH_DUR_MS.fade) / (n - 1)) : 0);
/** Events further apart than this are joined by a dotted line: nothing was played between them. */
const BREAK_DAYS = 45;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** The team's average to par at each event, with the season's as the dashed line; the latest event in brass. Each opens its event. */
export function SeasonLine({ points: all, avg, limit, phone }: { points: readonly ChSeasonPoint[]; avg: number; limit: number; phone: boolean }) {
  const points = all.slice(-limit);
  const last = points[points.length - 1]!;
  const [over, setOver] = useState<string | null>(null);
  const said = points.find((p) => p.key === over) ?? last;
  const step = stepFor(points.length);
  const box = useBarsGrow();
  const drawn = useRef<SVGSVGElement>(null);
  // The line is drawn through its points as they land, and ends on the brass one. Only where the points arrive too.
  useLayoutEffect(() => {
    if (!box.current?.hasAttribute('data-grow')) return;
    drawn.current?.animate?.([{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% 0 -10% 0)' }], { duration: points.length * step, delay: ARRIVE.wait, fill: 'backwards' });
    // Once, as the chart arrives.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Par is always on the scale's good side, and a level season is never stretched into a wild one.
  const top = Math.min(0, ...points.map((p) => p.avg));
  const bottom = Math.max(top + 4, 0, avg, ...points.map((p) => p.avg));
  const y = (v: number) => (v - top) / (bottom - top);
  const x = (i: number) => (i + 0.5) / points.length;
  const spot = (i: number) => `${Math.round(x(i) * 1e4) / 100} ${Math.round(y(points[i]!.avg) * 1e4) / 100}`;
  const apart = (i: number) => daysBetween(points[i - 1]!.end, points[i]!.start) > BREAK_DAYS;
  const line = points.map((_, i) => `${i && !apart(i) ? 'L' : 'M'}${spot(i)}`).join('');
  const breaks = points.map((_, i) => (i && apart(i) ? `M${spot(i - 1)}L${spot(i)}` : '')).join('');
  const gap = printedDelta(printedDelta(avg, 1) - printedDelta(said.avg, 1), 1);
  const heading = all.length > points.length ? `Team average, last ${points.length} events` : 'Team average at each event';
  return (
    <div ref={box} className="ch-trw-line" style={{ ...GROW, '--ch-trl-step': `${step}ms` } as CSSProperties}>
      <p className="ch-trw-line__h">
        <span>{heading}</span>
        <span className="ch-trw-line__said">
          {said.name}, <b className="ch-num">{Math.abs(gap) < TREND_SAME_BELOW ? 'about level' : `${formatFixed(Math.abs(gap), 1)} ${gap > 0 ? 'better' : 'worse'}`}</b>
          {!phone && (Math.abs(gap) < TREND_SAME_BELOW ? ' with the season' : ' than the season')}
        </span>
      </p>
      <div className="ch-trw-line__in" onPointerLeave={() => setOver(null)}>
        <span className="ch-trw-line__ref is-par" style={at(y(0))} aria-hidden="true">
          {/* The season's own word wins where the two would touch. */}
          {Math.abs(y(avg) - y(0)) > 0.34 ? 'Par' : ''}
        </span>
        <span className="ch-trw-line__ref is-avg" style={at(y(avg))} aria-hidden="true">
          Season
          <b className="ch-num">{avgToPar(avg)}</b>
        </span>
        <div className="ch-trw-line__plot">
          <svg ref={drawn} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={line} />
            {breaks && <path className="is-break" d={breaks} />}
          </svg>
          <ol aria-label={`Team average to par at each event, oldest first. The season’s is ${avgWords(avg)}.`}>
            {points.map((p, i) => {
              const face = (
                <>
                  <span className="ch-sr-only">
                    {p.name}, {avgWords(p.avg)} over {plural(p.rounds, 'round')},{' '}
                  </span>
                  <i aria-hidden="true" />
                  <b className="ch-num" aria-hidden="true">
                    {avgToPar(p.avg)}
                  </b>
                  <small className="ch-num">
                    {shortDay(p.start).split(' ').map((part, n) => (
                      <span key={n}>{part} </span>
                    ))}
                  </small>
                </>
              );
              const cls = 'ch-trw-line__pt' + (p === last ? ' is-now' : '') + (p.avg > avg ? ' is-under' : '');
              const style = { ...at(y(p.avg)), '--ch-trl-i': i } as CSSProperties;
              const show = { onPointerEnter: () => setOver(p.key), onFocus: () => setOver(p.key), onBlur: () => setOver(null) };
              return (
                <li key={p.key}>
                  {p.href ? (
                    <Link data-ctl="CTL-P011-320" prefetch={false} href={p.href} className={cls} style={style} {...show}>
                      {face}
                    </Link>
                  ) : (
                    <span className={cls} style={style} {...show}>
                      {face}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

/* ---------- Who's moving ---------- */

const MOVERS = 5;

/** Each player's last five counted rounds against the five before, on one scale. A row picks the player. */
export function Moving({ rows, phone, onPick }: { rows: readonly ChMover[]; phone: boolean; onPick: (id: string) => void }) {
  const values = rows.flatMap((r) => [r.now, r.before].filter((v): v is number => v != null));
  if (!values.length) return null;
  const best = Math.floor(Math.min(0, ...values));
  const worst = Math.max(best + 4, Math.ceil(Math.max(...values)));
  const x = (v: number) => (worst - v) / (worst - best);
  const word = (r: ChMover): { text: string; tone: keyof typeof TONE; said: string } => {
    if (!r.trend) return { text: r.counted ? plural(r.counted, 'round') : 'No rounds', tone: 'quiet', said: r.counted ? `${plural(r.counted, 'counted round')} so far` : 'no counted rounds yet' };
    if (r.trend.direction === 'same') return { text: 'About level', tone: 'quiet', said: 'about the same' };
    const by = formatFixed(Math.abs(r.trend.change), 1);
    // Fewer than five rounds to compare with are counted out loud.
    const than = r.trend.earlier < MOVERS ? ` than the ${r.trend.earlier} before` : '';
    return { text: `${by} ${r.trend.direction}${than}`, tone: r.trend.direction, said: `${by} a round ${r.trend.direction}${than}` };
  };
  return (
    <Tile flush list className="ch-trl-card ch-trw-moving" title="Who’s moving" icon={TrendingUp}>
      <CardSub>Last five counted rounds against the five before, to par. Biggest move first</CardSub>
      <div className="ch-trw-mv is-head" aria-hidden="true">
        <span className="ch-trl-deskonly">Player</span>
        <span className="ch-trw-mv__axis ch-num">
          <i style={at(0)}>{avgAxis(worst)}</i>
          {worst > 0 && best < 0 && <i style={at(x(0))}>Par</i>}
          {(best === 0 || x(0) < 0.85) && <i style={at(1)}>{avgAxis(best)}</i>}
        </span>
        <span className="ch-trl-deskonly">Now</span>
        <span />
      </div>
      <CutRows
        data-ctl="CTL-P011-321"
        name="moving"
        label="Players by how far their scoring has moved"
        limit={phone ? MOVERS : Infinity}
        rows={rows.map((r) => {
          const w = word(r);
          const now = r.now == null ? null : x(r.now);
          const was = r.before == null ? null : x(r.before);
          return (
            <li key={r.id} className="ch-trl-li">
              <button data-ctl="CTL-P011-322" data-pick={r.id} type="button" className="ch-trw-mv is-link" onClick={() => onPick(r.id)}>
                <span className="ch-trw-mv__who">
                  <Avatar name={r.name} id={r.id} size="sm" />
                  <span>
                    <b>{r.name}</b>{' '}
                    <small className={`ch-num ${TONE[w.tone]}`}>
                      <span aria-hidden="true">{w.text}</span>
                      <span className="ch-sr-only">{w.said},</span>
                    </small>{' '}
                  </span>
                </span>
                <span className="ch-trw-track" aria-hidden="true" style={worst > 0 && best < 0 ? ({ '--ch-trw-par': x(0) } as CSSProperties) : undefined}>
                  {now != null && was != null && <i className={`ch-trw-track__run ${TONE[w.tone]}`} style={{ '--ch-trw-from': Math.min(now, was), '--ch-trw-to': Math.max(now, was) } as CSSProperties} />}
                  {was != null && <i className="ch-trw-track__was" style={at(was)} />}
                  {now != null && <i className={'ch-trw-track__now' + (r.trend ? '' : ' is-few')} style={at(now)} />}
                </span>
                <b className="ch-trw-mv__now ch-num">
                  {r.now == null ? '–' : avgToPar(r.now)}
                  <span className="ch-sr-only">{r.now == null ? '' : ' now'}</span>
                </b>
                <Icon icon={ChevronRight} size={16} className="ch-trl-go" />
              </button>
            </li>
          );
        })}
      />
      <Key before="Five before" now="Last five" />
    </Tile>
  );
}
const avgAxis = (v: number) => (v === 0 ? 'Par' : formatSigned(v, 0));

/** What the two marks are, and which way is better. */
const Key = ({ before, now }: { before: string; now: string }) => (
  <p className="ch-trw-key">
    <span>
      <i className="ch-trw-track__was" aria-hidden="true" />
      {before}
    </span>
    <span>
      <i className="ch-trw-track__now" aria-hidden="true" />
      {now}
    </span>
    <span className="ch-trw-key__end">Further right is better</span>
  </p>
);

/* ---------- Behind the score ---------- */

const PART: Record<ChPartKey, { label: string; unit: string; digits: number; /** How far from the middle the track's end stands. */ span: number; /** Under this the two are about level: a round or two would do it. */ same: number }> = {
  score: { label: 'Score to par', unit: '', digits: 1, span: 4, same: TREND_SAME_BELOW },
  greens: { label: 'Greens hit', unit: '%', digits: 0, span: 16, same: 3 },
  fairways: { label: 'Fairways hit', unit: '%', digits: 0, span: 16, same: 3 },
  putts: { label: 'Putts', unit: '', digits: 1, span: 3, same: TREND_SAME_BELOW },
  under: { label: 'Rounds under par', unit: '%', digits: 0, span: 30, same: 5 },
};
/** Under this many rounds a figure is shown with its count and no verdict. */
const VERDICT_ROUNDS = 3;
const partText = (key: ChPartKey, v: number) => (key === 'score' ? avgToPar(v) : `${formatFixed(v, PART[key].digits)}${PART[key].unit}`);

/** What made the score: one set of rounds (the latest event, or a player's season) against another (the season, or the team's). */
export function Behind({ parts, sub, against, href, hrefLabel, 'data-ctl': ctl }: { 'data-ctl': string; parts: readonly ChPart[]; sub: string; /** "Season", "Team". */ against: string; href: string | null; hrefLabel: string }) {
  if (!parts.length) return null;
  return (
    <Tile flush list className="ch-trl-card ch-trw-behind" title="Behind the score" icon={Target}>
      <CardSub>{sub}</CardSub>
      <p className="ch-trw-mid" aria-hidden="true">
        <span>{against}</span>
      </p>
      <ul className="ch-trl-rows ch-trw-parts">
        {parts.map((p) => {
          const of = PART[p.key];
          // The gap between the two figures as they are printed, so a reader's own sum always agrees.
          const gap = Math.abs(printedDelta(p.value, of.digits) - printedDelta(p.against, of.digits));
          const better = printedDelta(p.better < 0 ? -gap : gap, of.digits);
          const few = p.rounds < VERDICT_ROUNDS;
          const tone = few || Math.abs(better) < of.same ? 'quiet' : better > 0 ? 'better' : 'worse';
          const now = 0.5 + Math.max(-0.5, Math.min(0.5, p.better / of.span / 2));
          const by = `${formatFixed(Math.abs(better), of.digits)}${of.unit === '%' ? ' points' : ''}`;
          return (
            <li key={p.key} className="ch-trl-li ch-trw-part">
              <span className="ch-trw-part__l">{of.label}</span>{' '}
              <b className="ch-trw-part__n ch-num">
                {partText(p.key, p.value)}
              </b>{' '}
              <span className="ch-trw-track is-mid" aria-hidden="true">
                {tone !== 'quiet' && <i className={`ch-trw-track__run ${TONE[tone]}`} style={{ '--ch-trw-from': Math.min(0.5, now), '--ch-trw-to': Math.max(0.5, now) } as CSSProperties} />}
                <i className="ch-trw-track__now" style={at(now)} />
              </span>{' '}
              <span className="ch-trw-part__a ch-num">
                {against} {partText(p.key, p.against)}
              </span>{' '}
              <small className={`ch-trw-part__d ch-num ${TONE[tone]}`}>{few ? `From ${plural(p.rounds, 'round')}` : tone === 'quiet' ? 'About level' : `${by} ${tone}`}</small>
            </li>
          );
        })}
      </ul>
      {href && (
        <CardFoot>
          <Link data-ctl={ctl} prefetch={false} href={href} className="ch-trl-more">
            {hrefLabel}
            <Icon icon={ChevronRight} size={14} />
          </Link>
        </CardFoot>
      )}
    </Tile>
  );
}

/* ---------- Courses ---------- */

const COURSES = 5;

/** Scoring by course, hardest first, each from its highest round to its lowest. Opens every round there, or the player's history. */
export function Courses({ rows, name, onCourse }: { rows: readonly ChCourseScoring[]; /** The picked player's first name. */ name: string | null; onCourse: (key: string) => void }) {
  if (rows.length < 2) return null;
  const best = Math.min(0, ...rows.map((r) => r.low));
  const worst = Math.max(best + 4, ...rows.map((r) => r.high));
  const x = (v: number) => (worst - v) / (worst - best);
  return (
    <Tile flush list className="ch-trl-card ch-trw-courses" title={name ? `${name}’s courses` : 'Courses'} icon={MapPin}>
      <CardSub>Average to par since August 1, hardest first</CardSub>
      <div className="ch-trw-co is-head" aria-hidden="true">
        <span>Course</span>
        <span className="ch-trw-span">
          <span>High</span>
          <span className="ch-trw-mv__axis">
            <i style={at(x(0))}>Par</i>
          </span>
          <span>Low</span>
        </span>
        <span>Average</span>
        <span />
      </div>
      <CutRows
        data-ctl="CTL-P011-324"
        name="courses"
        label="Courses, hardest first"
        limit={COURSES}
        rows={rows.map((c) => {
          const face: ReactNode = (
            <>
              <span className="ch-trl-row__txt">
                <b>{c.name}</b> <small className="ch-num">{plural(c.rounds, 'round')}</small>
              </span>{' '}
              <span className="ch-trw-span">
                <span className="ch-num">
                  <span className="ch-sr-only">highest </span>
                  {avgAxis(c.high)}
                </span>{' '}
                <span className="ch-trw-track" aria-hidden="true" style={{ '--ch-trw-par': x(0) } as CSSProperties}>
                  <i className="ch-trw-track__run is-range" style={{ '--ch-trw-from': x(c.high), '--ch-trw-to': x(c.low) } as CSSProperties} />
                  <i className="ch-trw-track__mean" style={at(x(c.avg))} />
                </span>{' '}
                <span className={'ch-num' + (changeTone(c.low, true) === 'is-gain' ? ' is-gain' : '')}>
                  <span className="ch-sr-only">lowest </span>
                  {avgAxis(c.low)}
                </span>
              </span>{' '}
              <b className="ch-trw-mv__now ch-num">
                <span className="ch-sr-only">average </span>
                {avgToPar(c.avg)}
              </b>
              <Icon icon={ChevronRight} size={16} className="ch-trl-go" />
            </>
          );
          return (
            <li key={c.key} className="ch-trl-li">
              {c.href ? (
                <Link data-ctl="CTL-P011-325" prefetch={false} href={c.href} className="ch-trw-co is-link">
                  {face}
                </Link>
              ) : (
                <button data-ctl="CTL-P011-326" data-pick={c.key} type="button" className="ch-trw-co is-link" onClick={() => onCourse(c.key)}>
                  {face}
                </button>
              )}
            </li>
          );
        })}
      />
      <p className="ch-trw-key">
        <span>
          <i className="ch-trw-track__mean" aria-hidden="true" />
          Average
        </span>
        <span>
          <i className="ch-trw-track__run is-range" aria-hidden="true" />
          Highest to lowest round
        </span>
      </p>
    </Tile>
  );
}

/* ---------- Who's been out (Practice) ---------- */

/** Rounds a week for each player, the one longest away first, this week in brass. A row picks the player. */
export function BeenOut({ weeks, players, since, phone, onPick }: { weeks: readonly string[]; players: readonly ChPlayerWeeks[]; /** The season's first day: an older round says its year. */ since: string; phone: boolean; onPick: (id: string) => void }) {
  if (!players.some((p) => p.last)) return null;
  const lastText = (d: string | null) => (d ? (d < since ? `${shortDay(d)}, ${d.slice(0, 4)}` : shortDay(d)) : 'None yet');
  const columns = { '--ch-trw-weeks': weeks.length } as CSSProperties;
  return (
    <Tile flush list className="ch-trl-card ch-trw-out" title="Who’s been out" icon={CalendarDays}>
      <CardSub>Rounds played in the week from each Monday, practice and counted. Longest away first</CardSub>
      <div className="ch-trw-wk is-head" style={columns} aria-hidden="true">
        <span>Player</span>
        {weeks.map((w, i) => (
          <span key={w} className={'ch-num' + (i === weeks.length - 1 ? ' is-now' : '')}>
            {i === weeks.length - 1 ? (phone ? 'Now' : 'This week') : phone ? shortDay(w).split(' ').map((part, n) => <span key={n}>{part} </span>) : shortDay(w)}
          </span>
        ))}
        <span className="ch-trw-wk__last">Last round</span>
      </div>
      <ul className="ch-trl-rows" aria-label="Rounds a week by player, longest away first">
        {players.map((p) => (
          <li key={p.id} className="ch-trl-li">
            <button data-ctl="CTL-P011-327" data-pick={p.id} type="button" className="ch-trw-wk is-link" style={columns} onClick={() => onPick(p.id)}>
              <span className="ch-trw-mv__who">
                {!phone && <Avatar name={p.name} id={p.id} size="sm" />}
                <span>
                  <b>{phone ? firstName(p.name) : p.name}</b> {phone && <small className="ch-num">{lastText(p.last)}</small>}{' '}
                </span>
              </span>
              {p.weeks.map((w, i) => {
                const n = w.counted + w.practice;
                return (
                  <span key={i} className={'ch-trw-wk__w' + (i === weeks.length - 1 ? ' is-now' : '')}>
                    <span className={`ch-trw-wk__c is-${Math.min(n, 3)} ch-num`} aria-hidden="true">
                      {n || ''}
                    </span>
                    <span className="ch-sr-only">{n ? `${plural(n, 'round')} the week of ${shortDay(weeks[i]!)}, ` : ''}</span>
                  </span>
                );
              })}
              {!phone && (
                <span className="ch-trw-wk__last ch-num">
                  <span className="ch-sr-only">last round </span>
                  {lastText(p.last)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/* ---------- Lowest rounds (All) ---------- */

/** The season's lowest rounds, every one that shares the lead in brass. `link` is the page's own row link, so a round opens and comes back as any other. */
export function Lowest({ rounds, name, link }: { rounds: readonly ChTeamRound[]; name: string | null; link: (r: ChTeamRound, className: string, children: ReactNode) => ReactNode }) {
  if (rounds.length < 2) return null;
  return (
    <Tile flush list className="ch-trl-card ch-trw-low" title={name ? `${name}’s lowest rounds` : 'Lowest rounds'} icon={Medal}>
      <CardSub>Counted rounds since August 1, by score to par</CardSub>
      <ol className="ch-trw-low__l" style={{ '--ch-trw-n': rounds.length } as CSSProperties}>
        {rounds.map((r) => (
          <li key={r.id}>
            {link(
              r,
              'ch-trw-low__r' + (r.toPar === rounds[0]!.toPar ? ' is-lead' : ''),
              <>
                <b className="ch-trw-low__n ch-num">{r.score}</b> <RoundPlate toPar={r.toPar} label={r.toPar == null ? '' : toParWords(r.toPar)} />{' '}
                <span className="ch-trl-row__txt">
                  <b>{name ? r.course : r.player}</b>{' '}
                  <small className="ch-num">
                    {name ? '' : `${r.course}, `}
                    {shortDay(r.date)}
                  </small>
                </span>
              </>,
            )}
          </li>
        ))}
      </ol>
    </Tile>
  );
}
