'use client';

import Link from 'next/link';
import { CalendarOff, CalendarRange, ChevronRight, Clock, Trophy, TriangleAlert } from 'lucide-react';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { Avatar } from '../../../ui/Avatar';
import { StatFigure } from '../../../ui/Brass';
import { Button } from '../../../ui/Button';
import { DigitRoll } from '../../../ui/DigitRoll';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { Tile } from '../../../ui/Tile';
import { haptic } from '../../../lib/haptics';
import { plural, pluralWord } from '../../../lib/plural';
import { useChangedWash } from '../../tournaments/use-changed-wash';
import { EventSeat } from '../event-seat';
import { dayNum, dowOf, monthName, TYPE_LABEL } from '../model';
import { dayBars, daysOffOf, leadOf, madeOf, seasonLine, type ChHoursWeekSum } from './insights';
import { hoursCell, monthDay, shortDay, splitWords, type ChHoursItem, type ChHoursRow, type ChHoursWeek } from './model';
import { fmtHours, type ChHoursSettings } from './rules';

/**
 * Practice hours at a glance (1 Jan 2027). A coach opens this page to learn who is closest to the limit and whether
 * everyone has their day off; a player, how many hours they have left and when their day off is. So that leads, on the
 * green head, and under it the days, the days off and the weeks either side, each opening what it is about. Every figure
 * comes from the same draft as the table (insights.ts).
 */

const vars = (v: Record<string, number>) => Object.fromEntries(Object.entries(v).map(([k, n]) => [`--ch-hrs-${k}`, Math.round(n * 1e4) / 1e4])) as CSSProperties;
const firstName = (name: string) => name.split(' ')[0]!;
/** Averages read to one decimal. */
const fmt1 = (h: number) => fmtHours(Math.round(h * 10) / 10);

/** "this week" only for the week today is in: the page turns to others. */
const inWeek = (week: ChHoursWeek, today: string) => (week.days.includes(today) ? 'this week' : 'that week');

/** The figure the page is about, on the head: hours left for a player, the player closest to the limit for a coach. */
export function LeadFigure({ week, coach, today, limitKnown, onOpen }: { week: ChHoursWeek; coach: boolean; today: string; limitKnown: boolean; onOpen: (id: string) => void }) {
  const lead = leadOf(week);
  const wk = inWeek(week, today);
  // A week that is over has no hours left to use: it reads what it came to.
  const past = week.days.at(-1)! < today;
  // With the season undecided the limit may be the lower one outside it: hours left aren’t known, but over this one is over both.
  const cap = week.limits.week;
  const limit = limitKnown || (cap != null && lead != null && lead.row.total > cap) ? cap : null;
  if (!lead) {
    const all = !coach && limit != null && !past;
    return (
      <div className="ch-hrs-lead ch-br-green is-quiet" role="group" aria-label={coach ? 'Closest to the limit' : `Hours ${wk}`}>
        <span className="ch-hrs-lead__k">{all ? `Hours left ${wk}` : wk === 'this week' ? 'This week' : 'That week'}</span>
        <span className="ch-hrs-lead__n ch-num">
          <b>{all ? fmtHours(limit) : '0'}</b>
          <span>{all ? `of ${fmtHours(limit)} hours` : 'hours counted'}</span>
        </span>
        <span className="ch-hrs-lead__f">{coach ? 'Nothing countable is on the calendar' : past ? 'Nothing counted' : 'Nothing has counted yet'}</span>
      </div>
    );
  }
  const { row, same, unknown } = lead;
  const left = limit == null ? null : limit - row.total;
  const over = left != null && left < 0;
  const total = coach || left == null || (past && !over);
  const share = (h: number) => (limit ? Math.max(0, Math.min(1, h / Math.max(limit, row.total))) : 0);
  const kicker = coach
    ? limit == null ? `Most hours ${wk}` : over ? 'Over the limit' : 'Closest to the limit'
    : over ? 'Over the limit' : total ? `Your hours ${wk}` : `Hours left ${wk}`;
  const figure = total ? hoursCell(row.total, unknown) : fmtHours(Math.abs(left!));
  const unit = total ? (limit == null ? pluralWord(row.total, 'hour') : `of ${fmtHours(limit)} hours`) : over ? `hours over ${fmtHours(limit!)}` : `of ${fmtHours(limit!)}`;
  const split = splitWords(row);
  const off = daysOffOf(week);
  // The coach's other question, answered beside the first. Unknown season, unknown need: said by neither.
  const rest = !coach || !limitKnown || !off.needed ? null : off.team ? (off.teamDays.length >= off.needed ? 'the team has its day off' : 'no day off for the whole team') : off.short.length ? `${plural(off.short.length, 'player')} short of a day off` : 'everyone has a day off';
  const foot = [
    coach && left != null && (over ? `${fmtHours(-left)} over` : `${fmtHours(left)} left`),
    split === 'Planned' ? 'All still planned' : split,
    unknown && 'leaves out an event with no times',
    rest,
  ].filter(Boolean);
  const body = (
    <>
      <span className="ch-hrs-lead__k">
        {over && <Icon icon={TriangleAlert} size={14} />}
        {kicker}
      </span>
      {coach && (
        <span className="ch-hrs-lead__who">
          <Avatar name={row.name} id={row.id} size="sm" />
          <span>
            {row.name}
            {same > 0 && ` and ${same} more`}
          </span>
          <Icon icon={ChevronRight} size={16} />
        </span>
      )}
      <span className="ch-hrs-lead__n ch-num">
        <b>
          <DigitRoll value={figure} />
        </b>
        <span>{unit}</span>
      </span>
      {limit != null && (
        // The shared Meter, drawn in its parts: it holds one value, and this week is two, done and planned.
        <span className="ch-br-meter ch-hrs-lead__bar" aria-hidden="true" style={vars({ done: share(row.done), all: share(row.total), cap: limit / Math.max(limit, row.total) })}>
          <i className="ch-br-meter__fill is-plan" />
          <i className="ch-br-meter__fill is-done" />
          <i className="ch-br-meter__tick is-cap" />
        </span>
      )}
      {foot.length > 0 && <span className="ch-hrs-lead__f ch-num">{foot.join(' · ')}</span>}
    </>
  );
  return coach ? (
    <button
      type="button"
      data-ctl="CTL-P006-230"
      className="ch-hrs-lead ch-br-green"
      data-ch-press-scale=".98"
      onClick={() => {
        haptic('select');
        onOpen(row.id);
      }}
    >
      {body}
    </button>
  ) : (
    <div className="ch-hrs-lead ch-br-green" role="group" aria-label={kicker}>
      {body}
    </div>
  );
}

/** One day's column. A change that moves its figure lands on it with the wash, as on the table's cell (MO-17). */
function DayCol({ bar, scale, today, coach, people, onOpen }: { bar: ReturnType<typeof dayBars>[number]; scale: number; today: boolean; coach: boolean; people: number; onOpen: ((date: string) => void) | null }) {
  const text = bar.allOff ? 'Off' : hoursCell(bar.hours, bar.unknown);
  const washed = useChangedWash(`${text}:${bar.warn}`);
  const words = bar.allOff
    ? coach ? 'the whole team is off' : 'day off'
    : `${hoursCell(bar.hours, bar.unknown)} ${pluralWord(bar.hours, 'hour')}${coach ? ' at most' : ''}${bar.warn ? ', with a warning' : ''}${bar.competition ? ', competition day' : ''}${coach && bar.off ? `, ${bar.off} of ${people} off` : ''}`;
  const cls = 'ch-hrs-day ch-hrs-wash' + (today ? ' is-today' : '') + (bar.warn ? ' is-warn' : '') + (bar.allOff ? ' is-off' : '');
  const inner = (
    <>
      <span className="ch-hrs-day__plot" style={vars({ v: bar.hours / scale, d: bar.hours ? bar.done / bar.hours : 0 })} aria-hidden="true">
        <span className="ch-hrs-day__v ch-num">
          {bar.warn && <Icon icon={TriangleAlert} size={12} />}
          {text}
        </span>
        {bar.hours > 0 && (
          <i className="ch-hrs-day__bar">
            <i />
          </i>
        )}
      </span>
      <span className={'ch-hrs-day__d' + (today ? ' ch-br-chosen' : '')} aria-hidden="true">
        <span>{dowOf(bar.date)}</span>
        <b className="ch-num">{dayNum(bar.date)}</b>
      </span>
      <span className="ch-hrs-day__c" aria-hidden="true">{bar.competition && <Icon icon={Trophy} size={12} />}</span>
      <span className="ch-sr-only">{`${shortDay(bar.date)}${today ? ', today' : ''}: ${words}`}</span>
    </>
  );
  return (
    <li>
      {onOpen ? (
        <button type="button" data-ctl="CTL-P006-231" className={cls} data-changed={washed ? '' : undefined} data-ch-press-scale=".97" onClick={() => (haptic('select'), onOpen(bar.date))}>
          {inner}
        </button>
      ) : (
        <span className={cls} data-changed={washed ? '' : undefined}>
          {inner}
        </span>
      )}
    </li>
  );
}

/** The week's days against the day's limit. A coach's shows the most any player has; a player's is their own week. */
export function DayByDay({ week, coach, today, head, onDay, children }: { week: ChHoursWeek; coach: boolean; today: string; head?: ReactNode; onDay: (date: string) => void; children?: ReactNode }) {
  const bars = dayBars(week);
  const cap = week.limits.day;
  const scale = Math.max((cap ?? 0) * 1.1, ...bars.map((b) => b.hours), 1);
  const has = new Set(week.lines.map((l) => l.date));
  const anyDone = bars.some((b) => b.done > 0);
  const anyPlan = bars.some((b) => b.hours - b.done > 1e-6);
  return (
    <Tile className="ch-hrs-w ch-hrs-w--days" icon={Clock} rank="rim" title={coach ? 'Day by day' : 'Your week'} meta={coach ? 'The most any player has' : head} code="CH-6880">
      <div className="ch-hrs-plot">
        {cap != null && <span className="ch-hrs-cap" style={vars({ v: cap / scale })} aria-hidden="true" />}
        <ol className="ch-hrs-days" aria-label={cap != null ? `Hours each day, against a limit of ${fmtHours(cap)}` : 'Hours each day'}>
          {bars.map((b) => (
            <DayCol key={b.date} bar={b} scale={scale} today={b.date === today} coach={coach} people={week.rows.length} onOpen={has.has(b.date) ? onDay : null} />
          ))}
        </ol>
      </div>
      <p className="ch-hrs-key">
        {cap != null && <span className="ch-hrs-w__lim is-day ch-num">{`Limit ${fmtHours(cap)} a day`}</span>}
        {anyDone && <span className="is-done">Done</span>}
        {anyPlan && <span className="is-plan">Planned</span>}
        {bars.some((b) => b.competition) && (
          <span className="is-comp">
            <Icon icon={Trophy} size={12} />
            Competition
          </span>
        )}
      </p>
      {children}
    </Tile>
  );
}

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** Whether everyone has the day off the rules ask for, and which days they are. */
export function DaysOff({ week, coach, today, limitKnown, onOpen }: { week: ChHoursWeek; coach: boolean; today: string; limitKnown: boolean; onOpen: (id: string) => void }) {
  const off = daysOffOf(week);
  const bars = dayBars(week);
  const need = off.needed;
  const what = need > 1 ? `${need} days off` : 'day off';
  // Division III asks for a day with nobody on, so the players' own days off are not the answer.
  const first = off.team ? undefined : off.short[0];
  const short = off.team ? off.teamDays.length < need : off.short.length > 0;
  const wk = inWeek(week, today);
  let label: string;
  let value: string;
  let unit: string | undefined;
  let foot: string;
  if (coach) {
    const each = need > 0 && !off.team;
    // With no season dates the number needed isn't known: what they have is said, never that it is enough.
    label = each ? `Players with ${limitKnown ? `their ${what}` : 'a day off'}` : 'Whole team off';
    value = String(each ? off.have : off.teamDays.length);
    unit = each ? `of ${week.rows.length}` : pluralWord(off.teamDays.length, 'day');
    foot = off.team && short ? `${need === 1 ? 'One is' : `${need} are`} needed` : off.teamDays.length > 3 ? `Whole team off ${plural(off.teamDays.length, 'day')}` : off.teamDays.length ? `Whole team off ${list(off.teamDays.map((d) => dowOf(d)))}` : 'No day with the whole team off';
  } else {
    const next = wk === 'this week' ? (off.teamDays.find((d) => d >= today) ?? null) : null;
    label = next ? 'Your next day off' : `Days off ${wk}`;
    value = next ? (next === today ? 'Today' : shortDay(next)) : off.teamDays.length ? String(off.teamDays.length) : 'None';
    foot = need > 0 && limitKnown ? `${plural(off.teamDays.length, 'day')} off ${wk}, ${need} needed` : plural(off.teamDays.length, 'day') + ` off ${wk}`;
  }
  return (
    <Tile className={'ch-hrs-w ch-hrs-w--off' + (short ? ' is-short' : '')} icon={CalendarOff} title={coach ? 'Days off' : 'Your day off'}>
      <StatFigure label={label} value={value} unit={unit} size="lg" />
      {coach && (
        <p className="ch-hrs-offs__k" aria-hidden="true">
          Players off each day
        </p>
      )}
      <ol className="ch-hrs-offs" aria-label={coach ? 'Players off each day' : 'Your days'}>
        {bars.map((b) => (
          <li key={b.date} className={b.allOff ? 'is-all' : b.off ? 'is-some' : undefined}>
            <span className="ch-sr-only">{`${shortDay(b.date)}: ${b.allOff ? (coach ? 'everyone off' : 'off') : coach ? `${b.off} off` : 'not off'}`}</span>
            <i aria-hidden="true" className="ch-num">{b.allOff ? 'Off' : coach && b.off ? b.off : ''}</i>
            <span aria-hidden="true" className={b.date === today ? 'ch-br-chosen' : undefined}>{dowOf(b.date).slice(0, 1)}</span>
          </li>
        ))}
      </ol>
      {coach && first ? (
        <Button data-ctl="CTL-P006-232" size="sm" variant="ghost" rightIcon={ChevronRight} className="ch-hrs-w__go" onClick={() => onOpen(first.id)}>
          {off.short.length === 1 ? `${first.name} needs ${need > 1 ? need : 'one'}` : `${firstName(first.name)} and ${off.short.length - 1} more need ${need > 1 ? need : 'one'}`}
        </Button>
      ) : (
        <p className="ch-hrs-w__foot">{foot}</p>
      )}
    </Tile>
  );
}

const weekWord = (from: string, now: string) => {
  const diff = Math.round((Date.parse(`${from}T12:00:00Z`) - Date.parse(`${now}T12:00:00Z`)) / 604800000);
  return diff === 0 ? 'This week' : diff === 1 ? 'Next week' : diff === -1 ? 'Last week' : null;
};

/** The weeks either side, each against its own limit; pressing one turns the page to it. */
export function WeekByWeek({ weeks, shown, today, coach, limitKnown, onWeek, onRetry, retrying }: { weeks: ChHoursWeekSum[] | null; shown: string; today: string; coach: boolean; limitKnown: boolean; onWeek: (date: string) => void; onRetry: () => void; retrying: boolean }) {
  const title = 'Week by week';
  if (!weeks)
    return (
      <Tile className="ch-hrs-w ch-hrs-w--weeks" icon={CalendarRange} title={title}>
        <InlineNotice title="The other weeks didn’t load" body="This week’s hours are all here." onRetry={onRetry} retrying={retrying} />
      </Tile>
    );
  const current = weeks.find((w) => today >= w.from && today <= w.to)?.from ?? null;
  const scale = Math.max(...weeks.map((w) => Math.max(w.hours, w.limit ?? 0)), 1);
  // What to plan for: the week after this one, and the room it has.
  const next = current ? weeks[weeks.findIndex((w) => w.from === current) + 1] : undefined;
  const room = limitKnown && next?.limit != null ? next.limit - next.hours : null;
  // Two limits in view is a season's edge: both are named, so a shorter line has its reason.
  const caps = [...new Set(weeks.flatMap((w) => (w.limit == null ? [] : [w.limit])))].sort((a, b) => b - a);
  const ahead = !next || next.from === shown
    ? null
    : !next.events || (next.hours === 0 && !next.unknown)
      ? 'Next week has nothing planned'
      : `Next week has ${hoursCell(next.hours, next.unknown)} planned${room == null ? '' : room < 0 ? `, ${fmtHours(-room)} over` : `, ${fmtHours(room)} left`}`;
  return (
    <Tile className="ch-hrs-w ch-hrs-w--weeks" icon={CalendarRange} title={title} meta={coach ? 'The most any player has' : 'Your hours'}>
      <ol className="ch-hrs-weeks">
        {weeks.map((w) => {
          const over = w.limit != null && w.hours > w.limit;
          const warn = over || w.flagged > 0;
          const value = w.events ? hoursCell(w.hours, w.unknown) : '—';
          const when = current ? weekWord(w.from, current) : null;
          const words = `${when ? `${when}, ` : ''}${monthDay(w.from)} to ${monthDay(w.to)}: ${w.events ? `${hoursCell(w.hours, w.unknown)} ${pluralWord(w.hours, 'hour')}${limitKnown && w.limit != null ? ` of ${fmtHours(w.limit)}` : ''}${over ? ', over the limit' : warn ? ', with a warning' : ''}` : 'nothing countable'}`;
          return (
            <li key={w.from}>
              <button
                type="button"
                data-ctl="CTL-P006-233"
                data-hrs-week={w.from}
                className={'ch-hrs-wk' + (w.events ? '' : ' is-none') + (warn ? ' is-warn' : '') + (w.from === current ? ' is-now' : '') + (w.from === shown ? ' is-shown' : '')}
                aria-current={w.from === shown ? 'true' : undefined}
                data-ch-press-scale=".97"
                onClick={() => w.from !== shown && (haptic('select'), onWeek(w.from))}
              >
                <span className="ch-hrs-wk__v ch-num" aria-hidden="true">
                  {warn && <Icon icon={TriangleAlert} size={12} />}
                  {value}
                </span>
                <span className="ch-hrs-wk__plot" aria-hidden="true" style={vars({ v: w.hours / scale, d: w.hours ? w.done / w.hours : 0, cap: (w.limit ?? 0) / scale })}>
                  <i className="ch-hrs-wk__track" />
                  {w.hours > 0 && (
                    <i className="ch-hrs-day__bar">
                      <i />
                    </i>
                  )}
                  {/* Over the bar, so a week past its limit still shows where the limit was. */}
                  {w.limit != null && <i className="ch-hrs-wk__cap" />}
                </span>
                <span className={'ch-hrs-wk__d ch-num' + (w.from === shown ? ' ch-br-chosen' : '')} aria-hidden="true">
                  <span>{monthName(w.from).slice(0, 3)}</span>
                  <b>{dayNum(w.from)}</b>
                </span>
                <span className="ch-sr-only">{words}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="ch-hrs-w__foot is-weeks ch-num">
        {caps.length > 0 && <span className="ch-hrs-w__lim">{`Limit ${fmtHours(caps[0]!)} a week${caps.length > 1 ? `, ${fmtHours(caps.at(-1)!)} out of season` : limitKnown ? '' : ' in season'}`}</span>}
        {ahead && <span>{ahead}</span>}
      </p>
    </Tile>
  );
}

/** What the hours are made of, over What counted: one bar, its parts named with their hours. */
export function MadeOf({ week, coach }: { week: ChHoursWeek; coach: boolean }) {
  const { total, parts } = madeOf(week);
  if (!parts.length) return null;
  return (
    <div className="ch-hrs-made">
      <p className="ch-hrs-made__t ch-num">
        <b>{fmt1(total)}</b> {coach ? `hours for an average player` : `${pluralWord(total, 'hour')} counted for you`}
      </p>
      <span className="ch-hrs-made__bar" aria-hidden="true">
        {parts.map((p) => (
          <i key={p.type} className={`is-${p.type}`} style={{ flexGrow: p.hours }} />
        ))}
      </span>
      <ul className="ch-hrs-made__l">
        {parts.map((p) => (
          <li key={p.type} className={`is-${p.type}`}>
            {TYPE_LABEL[p.type]} <b className="ch-num">{fmt1(p.hours)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const MONTHS = ['Aug', 'Oct', 'Dec', 'Feb', 'Apr', 'Jun'];

/** The season the week falls in: the declared fall and spring along the year, and where this week sits. */
export function SeasonLine({ settings, week }: { settings: ChHoursSettings; week: ChHoursWeek }) {
  const line = seasonLine(settings, week.days[0]!);
  if (!line) return null;
  return (
    <div className="ch-hrs-season" role="img" aria-label={`${line.spans.map((s) => `${s.name} season ${monthDay(s.from)} to ${monthDay(s.to)}`).join(', ')}. The week on this page starts ${monthDay(week.days[0]!)}.`}>
      <span className="ch-hrs-season__bar">
        {line.spans.map((s) => (
          <i key={s.name} style={vars({ x: s.x, w: s.w })} />
        ))}
        <b style={vars({ x: line.at })} />
      </span>
      <span className="ch-hrs-season__m">
        {MONTHS.map((m) => (
          <span key={m}>{m}</span>
        ))}
      </span>
      <span className="ch-hrs-season__l ch-num">
        {line.spans.map((s) => (
          <Fragment key={s.name}>
            <span>
              <b>{s.name}</b> {monthDay(s.from)} to {monthDay(s.to)}
            </span>
          </Fragment>
        ))}
      </span>
    </div>
  );
}

const itemHours = (i: ChHoursItem) => (i.rule === 'absorbed' ? 'In the day' : i.hours == null ? 'No times' : fmtHours(i.hours));

/** What one player's week is made of, day by day; each event opens on the Calendar. */
export function PlayerWeek({ row, when }: { row: ChHoursRow; when: string }) {
  const days = row.days.filter((d) => d.items.length);
  if (!days.length) return <p className="ch-hrs-pw__none">Nothing counted for {row.name} {when}.</p>;
  return (
    <ul className="ch-hrs-pw">
      {days.map((d) => (
        <li key={d.date}>
          <span className="ch-hrs-pw__d ch-num">{`${dowOf(d.date)} ${dayNum(d.date)}`}</span>
          <ul>
            {d.items.map((i) => (
              <li key={i.key}>
                <Link data-ctl="CTL-P006-234" className="ch-hrs-pw__e" href={eventHref(i.eventId, d.date)}>
                  <EventSeat base="ch-hrs-seat" type={i.type} />
                  <span>{i.title}</span>
                </Link>
                <span className="ch-hrs-pw__h ch-num">{itemHours(i)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** An event on the Calendar, on the day it is read from. */
export const eventHref = (id: string, date: string) => `/golf/dashboard/calendar?date=${date}&event=${id}`;
