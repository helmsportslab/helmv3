'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { groupLabel } from '@/lib/golf/group-label';
import { scoreText, type DrillResult, type ScoredDrill } from '@/lib/golf/practice-scores';
import type { ChPlayerPracticeHome } from '../../data/practice-home-shape';
import { dayWords, hoursWords } from '../../data/practice-insights-shape';
import { myDrills, type ChMyDrill, type ChMyDrillCard, type ChPlayerTime } from '../../data/practice-widgets-shape';
import { formatWith } from '../../lib/dates';
import { listInWords } from '../../lib/hub-tab-logic';
import { plural } from '../../lib/plural';
import { Avatar } from '../../ui/Avatar';
import { ChartTable } from '../../ui/charts/ChartTable';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Tile } from '../../ui/Tile';
import { AreaSeat } from './AreaSeat';
import { PathBar } from './PathBar';
import { HoursChart } from './PracticeWidgets';
import { AREA_WORDS } from './starters';
import type { PlayerPracticeData, PlayerStop } from '../coachhelm/plan/player/PlayerPractice';
import { fmtMinutes } from './builder/builder-model';
import { onCalendarWords, wholeFacts } from './facts';

/**
 * A player's own two widgets (1 Jan 2027): is it getting better (their drill scores over time), and what have I been working on
 * (their own minutes). Their rows and their plans only: nothing here is the team's, or another player's.
 */
const W = 96;
const H = 36;
const PAD = 5;

/** The score line: makes on their full range from none to all, points between their own least and most. Newest last; the best ringed in brass. */
function Spark({ d }: { d: ChMyDrill }) {
  const vs = d.points.map((p) => p.value);
  const lo = d.format === 'makes' ? 0 : Math.min(...vs);
  const hi = d.format === 'makes' ? (d.attempts ?? Math.max(...vs)) : Math.max(...vs);
  const x = (i: number) => (vs.length === 1 ? W / 2 : PAD + (i * (W - 2 * PAD)) / (vs.length - 1));
  const y = (v: number) => (hi === lo ? H / 2 : H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD));
  const bestAt = vs.lastIndexOf(d.best);
  return (
    <svg className="ch-prw-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {/* A floor only where it is a true zero. */}
      {d.format === 'makes' && <line className="is-base" x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} />}
      {vs.length > 1 && <polyline points={vs.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />}
      {bestAt >= 0 && <circle className="is-best" cx={x(bestAt)} cy={y(d.best)} r={4.5} />}
      <circle className="is-last" cx={x(vs.length - 1)} cy={y(vs[vs.length - 1]!)} r={3} />
    </svg>
  );
}

/** The same line, large, in a stop's own pane: every score written on its point, the best ringed in brass. Two scores make a line; one doesn't. */
export function ScoreLine({ drill, results, planId, zone }: { /** The team's. */ zone?: string; drill: Pick<ScoredDrill, 'drillId' | 'name'>; results: readonly DrillResult[]; /** Today's plan: its score is the one being entered, so it isn't drawn until it is an earlier one. */ planId: string }) {
  const d = myDrills(results.filter((r) => r.drillId === drill.drillId && r.planId !== planId), new Map([[drill.drillId, drill.name]]))[0];
  if (!d || d.points.length < 2) return null;
  const vs = d.points.map((p) => p.value);
  const lo = d.format === 'makes' ? 0 : Math.min(...vs);
  const hi = d.format === 'makes' ? (d.attempts ?? Math.max(...vs)) : Math.max(...vs);
  const x = (i: number) => 6 + (i * 88) / (vs.length - 1);
  const y = (v: number) => (hi === lo ? 50 : 100 - ((v - lo) / (hi - lo)) * 100);
  const bestAt = vs.lastIndexOf(d.best);
  const text = (v: number) => scoreText({ format: d.format, value: v, attempts: d.attempts });
  return (
    <figure className="ch-prw-line">
      <figcaption>
        <b>Your last {vs.length}</b>
        <span className="ch-num">Best of these {text(d.best)}</span>
      </figcaption>
      <div className="ch-prw-line__plot" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
          <polyline points={vs.map((v, i) => `${x(i)},${y(v)}`).join(' ')} vectorEffect="non-scaling-stroke" />
        </svg>
        {vs.map((v, i) => (
          <span key={i} className={'ch-num' + (i === bestAt ? ' is-best' : '') + (i === vs.length - 1 ? ' is-last' : '')} style={{ insetInlineStart: `${x(i)}%`, top: `${y(v)}%` }}>
            <i />
            <small>{v}</small>
          </span>
        ))}
      </div>
      <ChartTable caption={`${d.name}, your scores`} columns={['Day', 'Score']} rows={d.points.map((p) => [shortDay(p.at, zone), text(p.value)])} />
    </figure>
  );
}

const shortDay = (iso: string, zone?: string) => formatWith(new Date(iso), { month: 'short', day: 'numeric', ...(zone ? { timeZone: zone } : {}) });

/** The newest score beside the one before, in plain words: one practice is not a trend, so nothing is called better or worse. */
function beside(d: ChMyDrill, zone?: string): string {
  const [last, before] = [d.points[d.points.length - 1]!, d.points[d.points.length - 2]];
  if (!before) return `First score, ${shortDay(last.at, zone)}`;
  const diff = last.value - before.value;
  return diff === 0 ? `Level with ${shortDay(before.at, zone)}` : `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than ${shortDay(before.at, zone)}`;
}

/** How many drills the card lists. */
const SHOWN = 5;
export function MyScores({ drills, zone }: { drills: ChMyDrillCard[] | 'failed'; zone?: string }) {
  if (drills === 'failed')
    return (
      <Tile title="Your scores">
        <RefreshNotice code="CH-17122" title="Your scores didn’t load" body="Nothing you saved is lost. Try again." />
      </Tile>
    );
  return (
    <Tile title="Your scores" className="ch-prw-mine" meta={drills.length ? plural(drills.length, 'drill') : undefined}>
      {drills.length === 0 ? (
        <p className="ch-prw-none">When a drill in your plan keeps score, enter yours at practice. It shows here, and builds a line as you do it again.</p>
      ) : (
        <ul className="ch-prw-my" aria-label="Your drill scores">
          {drills.slice(0, SHOWN).map((d) => {
            const last = d.points[d.points.length - 1]!;
            const text = (v: number) => scoreText({ format: d.format, value: v, attempts: d.attempts });
            const body = (
              <>
                <span className="ch-prw-my__w">
                  <b>{d.name}</b>
                  <span className="ch-num">{beside(d, zone)}</span>
                </span>
                <Spark d={d} />
                <span className="ch-prw-my__v ch-num">
                  <b>{text(last.value)}</b>
                  <span>{d.points.length > 1 ? (last.value === d.best ? 'Your best' : `Best ${text(d.best)}`) : ''}</span>
                </span>
                {d.href && <Icon icon={ChevronRight} size={16} />}
              </>
            );
            return (
              <li key={d.drillId}>
                {d.href ? (
                  <Link data-ctl="CTL-P017-285" className="ch-prw-my__r" href={d.href} data-ch-press=".97">
                    {body}
                  </Link>
                ) : (
                  <div className="ch-prw-my__r">{body}</div>
                )}
                <ChartTable caption={`${d.name}, your scores`} columns={['Day', 'Score']} rows={d.points.map((p) => [shortDay(p.at, zone), text(p.value)])} />
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}

const partWord = (b: ChPlayerTime['parts'][number]['bucket']) => (b === 'own' ? 'Own work' : b === 'unassigned' ? 'No drill set' : b === 'break' ? 'Breaks' : AREA_WORDS[b]);

export function MyTime({ time }: { time: ChPlayerTime }) {
  const coming = time.weeks.reduce((n, w) => n + w.planned, 0);
  const any = time.total + coming > 0;
  const from = time.weeks[0]?.monday;
  return (
    <Tile title="Your practice time" className="ch-prw-mytime" meta={from ? `Since ${dayWords(from, { month: 'short', day: 'numeric' })}` : undefined}>
      {!any ? (
        <p className="ch-prw-none">Your minutes add up here from the plans you’re in, by week and by part of the game.</p>
      ) : (
        <>
          <p className="ch-prw-fig ch-num">
            <b>{hoursWords(time.total)}</b>
            <span>
              in {plural(time.practices, 'practice')}
              {coming > 0 ? `, ${hoursWords(coming)} to come this week` : ''}
            </span>
          </p>
          <HoursChart bars={time.weeks.map((w) => ({ monday: w.monday, sunday: w.monday, done: w.done, planned: w.planned, cap: null, current: w.current }))} limits={false} />
          {time.parts.length > 0 && (
            <ul className="ch-prw-parts" aria-label="By part of the game">
              {time.parts.map((p) => (
                <li key={p.bucket}>
                  <AreaSeat part={p.bucket === 'unassigned' ? null : p.bucket} size="sm" />
                  <span>{partWord(p.bucket)}</span>
                  <span className="ch-num">{hoursWords(p.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Tile>
  );
}

/**
 * The next practice, answered in the order a player asks: when it starts, when to be there, where, then what it is for and who with.
 * The one green card on the tab and on the plan's own page.
 */
export function NextCard({ next, under = false, label, action = null }: { /** The way into the plan, as the card's one brass key. */ action?: ReactNode; /** On the plan's own page, which may be a practice already run. */ label?: string; next: Pick<PlayerPracticeData, 'at' | 'context' | 'when' | 'title'> & Partial<Pick<PlayerPracticeData, 'focus' | 'group'>> & { onCalendar?: NonNullable<ChPlayerPracticeHome['next']>['onCalendar'] }; /** A nearer practice with no plan yet is above it. */ under?: boolean }) {
  const at = next.at;
  const facts = [at?.beThere ? { k: 'Be there', v: at.beThere } : null, at?.end ? { k: 'Ends', v: at.end } : null].filter((f) => f !== null);
  return (
    <section className="ch-prw-next" aria-label={label ?? (under ? 'Next plan' : 'Next practice')}>
      <p className="ch-prw-next__k">{at?.day ?? next.context}</p>
      {at ? <p className="ch-prw-next__t ch-num">{at.start}</p> : <p className="ch-prw-next__w ch-num">{wholeFacts(next.when)}</p>}
      <h2>{next.title}</h2>
      {at?.place && <p className="ch-prw-next__w">{at.place}</p>}
      {next.onCalendar && <p className="ch-prw-next__w ch-num">{onCalendarWords(next.onCalendar)}</p>}
      {(facts.length > 0 || next.focus || next.group) && (
      <div className="ch-prw-next__d">
      {facts.length > 0 && (
        <dl className="ch-prw-next__f">
          {facts.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd className="ch-num">{f.v}</dd>
            </div>
          ))}
        </dl>
      )}
      {next.focus && <p className="ch-prw-next__focus">{next.focus}</p>}
      {next.group && (
        <div className="ch-prw-next__g">
          <span className="avs" aria-hidden="true">
            {[...(next.group.me ? [next.group.me] : []), ...next.group.mates].slice(0, 3).map((m) => (
              <Avatar key={m} name={m} size="xs" />
            ))}
          </span>
          <span>
            <b>{groupLabel(next.group.name)}</b>
            {next.group.mates.length > 0 && ` with ${listInWords(next.group.mates)}`}
          </span>
        </div>
      )}
      </div>
      )}
      {action}
    </section>
  );
}

const STOP_WORDS = { team: 'Everyone', group: 'Your group', own: 'Your own work', course: 'On the course', break: 'Break' } as const;
/** The player's practice to scale: each stop as wide as its minutes, its kind by shade, with the clock at both ends. */
export function StopsToScale({ stops }: { stops: readonly PlayerStop[] }) {
  const timed = stops.flatMap((s) => (s.startsAt != null && s.endsAt != null && s.endsAt > s.startsAt ? [{ ...s, startsAt: s.startsAt, endsAt: s.endsAt }] : []));
  if (timed.length !== stops.length || timed.length < 2) return null;
  const kinds = [...new Set(timed.map((s) => s.kind ?? 'team'))];
  const min = (k: string) => Math.round(timed.filter((s) => (s.kind ?? 'team') === k).reduce((n, s) => n + (s.endsAt - s.startsAt) / 60_000, 0));
  return (
    <div className="ch-prw-path">
      <PathBar label={kinds.map((k) => `${STOP_WORDS[k]} ${fmtMinutes(min(k))}`).join(', ')} parts={timed.map((s) => ({ kind: s.kind ?? 'team', min: (s.endsAt - s.startsAt) / 60_000, now: s.now }))} />
      <p className="ch-prw-path__k ch-num" aria-hidden="true">
        {kinds.map((k) => (
          <span key={k} data-kind={k}>
            {STOP_WORDS[k]} {fmtMinutes(min(k))}
          </span>
        ))}
      </p>
    </div>
  );
}
