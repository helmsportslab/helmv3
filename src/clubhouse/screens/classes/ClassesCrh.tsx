'use client';

import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { AlertTriangle, CalendarDays, ChevronRight } from 'lucide-react';
import { formatWith } from '../../lib/dates';
import { useChClock } from '../../lib/use-clock';
import {
  addDays,
  clashLines,
  timeLabel,
  dateOf,
  dayToken,
  eventLabel,
  eventWhen,
  eventWindowOn,
  hasNoDays,
  inTerm,
  longDay,
  meetsOn,
  shortDay,
  tabParts,
  timeRange,
  toMinutes,
  DAY_LONG,
  DAY_SHORT,
  type ChClass,
  type ChClassClash,
  type ChConflictGroup,
  type ChTeamEvent,
  type ChTerm,
  type ChWeek,
} from '../../data/classes-shape';
import { Icon } from '../../ui/Icon';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Tile } from '../../ui/Tile';
import { plural } from '../../lib/plural';
import { TYPE_ICON } from '../calendar/type-icon';
import { eventHref, type ChTermWeek, type ChTrip } from '../../data/classes-week';
import { termFigures } from './parts';

/** The hours the day bar runs, in minutes: 7 AM to 5 PM, opened to the hour that holds a class before or after them. */
export function ribbonHours(classes: ReadonlyArray<Pick<ChClass, 'start' | 'end'>>): { from: number; to: number } {
  const at = classes.map((c) => [toMinutes(c.start), toMinutes(c.end)] as const).filter((x): x is readonly [number, number] => x[0] != null && x[1] != null);
  return {
    from: Math.floor(Math.min(7 * 60, ...at.map((x) => x[0])) / 60) * 60,
    to: Math.ceil(Math.max(17 * 60, ...at.map((x) => x[1])) / 60) * 60,
  };
}
/** "7 AM", or "10" beside a label that already says AM. */
const hourWords = (minutes: number, bare = false) => `${(minutes / 60) % 12 || 12}${bare ? '' : (minutes / 60) % 24 < 12 ? ' AM' : ' PM'}`;

/**
 * The classes that meet on one day, once each: none outside the term or on a no-class day (RD-024 I-4). Today's rule by id and start, and also by code or name and start, because a duplicated
 * import is separate rows with separate ids (classes-roster-home 02 §3.2).
 */
export function meetingsOn(classes: readonly ChClass[], term: ChTerm, iso: string): ChClass[] {
  const seen = new Set<string>();
  const out: ChClass[] = [];
  const sorted = classes.filter((c) => inTerm(c, term) && !hasNoDays(c) && meetsOn(c, iso, term)).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
  for (const c of sorted) {
    const byId = `${c.id}|${c.start}`;
    const byName = `${(c.code || c.name).toLowerCase()}|${c.start}`;
    if (seen.has(byId) || seen.has(byName)) continue;
    seen.add(byId);
    seen.add(byName);
    out.push(c);
  }
  return out;
}

/** "Soon": the term end and this week's team events, nothing without a source (owner, 31 Oct), at most four. */
export function soonItems(term: ChTerm, week: ChWeek, todayIso: string): Array<{ when: string; what: string }> {
  const events = week.error ? [] : week.events.filter((e) => e.startDate >= todayIso).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startMin - b.startMin);
  return [...events.slice(0, 3).map((e) => ({ when: shortDay(e.startDate), what: eventLabel(e) })), { when: shortDay(term.end), what: 'Term ends' }];
}

/** The view's one feature card (06 §4.2): week, weeks left, credits by class, how far through the term today is, and Soon. */
export function TermCard({ term, classes, week, todayIso, overlaps, overlapsError, onOverlaps, desk = false, lead, weeks }: { /** Next up, over the term. */ lead?: ReactNode; /** The term a bar a week, with what is marked on each. */ weeks?: readonly ChTermWeek[]; desk?: boolean; term: ChTerm; classes: readonly ChClass[]; week: ChWeek; todayIso: string; overlaps: number; overlapsError: boolean; onOverlaps: () => void }) {
  const mine = classes.filter((c) => inTerm(c, term));
  const fig = termFigures(mine);
  // The bar is each class's share of the credits, so it needs every class's: short of that the classes share it evenly and no total is claimed.
  const credited = mine.length > 0 && mine.every((c) => !!c.credits);
  const left = term.week != null ? Math.max(0, term.weeks - term.week) : null;
  const week1 = term.week != null ? `Week ${term.week}` : `Starts in ${plural(term.startsIn ?? 0, 'day')}`;
  const heading = desk && left != null ? `${week1} · ${plural(left, 'week')} left` : week1;
  // Desktop folds the counts into the line under the heading (06 §4.9); the phone gives them their own row.
  const sub = desk ? [mine.length > 0 ? fig.text : null, `term ends ${shortDay(term.end)}`].filter(Boolean).join(' · ') : left != null ? `${plural(left, 'week')} left · term ends ${shortDay(term.end)}` : `Term ends ${shortDay(term.end)}`;
  const headingId = useId();
  const pct = `${Math.max(0, Math.min(1, term.progress)) * 100}%`;
  return (
    <section className={'ch-cl-term' + (desk ? ' is-desk' : '')} aria-labelledby={headingId} data-on-green="">
      {lead && <div className="ch-cl-term__lead">{lead}</div>}
      <div className="ch-cl-term__main">
      <div className="ch-cl-term__top">
        {term.week != null && (
          <span className="ch-cl-term__wk" aria-hidden="true">
            <b className="ch-num">{term.week}</b>
            <span className="ch-num">of {term.weeks}</span>
          </span>
        )}
        <span className="ch-cl-term__h">
          <h2 id={headingId}>
            <span className="ch-sr-only">{term.label}, </span>
            {heading}
          </h2>
          <span className="ch-num">{sub}</span>
        </span>
        {!overlapsError && overlaps > 0 && (
          <button data-ctl="CTL-P012-019" type="button" className="ch-cl-term__over" onClick={onOverlaps}>
            <Icon icon={AlertTriangle} size={13} />
            <span className="ch-num">{plural(overlaps, 'overlap')}</span>
          </button>
        )}
      </div>
      {mine.length > 0 && (credited || !weeks || !desk) && (
        <div className="ch-cl-term__credits">
          {!desk && (
            <span className="ch-cl-term__cl">
              <span className="ch-num">{plural(fig.count, 'class', 'classes')}</span>
              {credited && <b className="ch-num">{plural(fig.credits, 'credit')}</b>}
            </span>
          )}
          {(credited || !weeks) && (
          <span className="ch-cl-term__bar" aria-hidden="true">
            {mine.map((c) => (
              <i key={c.id} className={`ch-cl-t-${c.tone}`} style={{ flexGrow: credited ? (c.credits ?? 0) : 1 }} />
            ))}
          </span>
          )}
        </div>
      )}
      {weeks ? (
        <TermWeeks weeks={weeks} pct={pct} />
      ) : (
        <span className="ch-cl-term__line" aria-hidden="true">
          <i className="ch-cl-term__fill" style={{ width: pct }} />
          <i className="ch-cl-term__now" style={{ left: pct }} />
        </span>
      )}
      <dl className="ch-cl-term__soon">
        {soonItems(term, week, todayIso).map((s) => (
          <div key={`${s.when}${s.what}`}>
            <dt className="ch-num">{s.when}</dt>
            <dd>{s.what}</dd>
          </div>
        ))}
      </dl>
      </div>
    </section>
  );
}

/** The term, a bar a week: gone ones filled, no-class weeks hollow, and a mark over each week with a trip or an exam. The key names only the marks that are there. */
function TermWeeks({ weeks, pct }: { weeks: readonly ChTermWeek[]; pct: string }) {
  const list = (pick: (w: ChTermWeek) => boolean) => weeks.filter(pick).map((w) => w.n);
  const keys = [
    { k: 'is-trip', name: 'Trip', on: list((w) => w.trip) },
    { k: 'is-exam', name: 'Exam', on: list((w) => w.exam) },
    { k: 'is-off', name: 'No classes', on: list((w) => w.off) },
  ].filter((x) => x.on.length > 0);
  return (
    <div className="ch-cl-weeks">
      <span className="ch-cl-weeks__bar" aria-hidden="true">
        {weeks.map((w) => (
          <i key={w.n} className={`is-${w.state}${w.off ? ' is-off' : ''}`}>
            {w.trip && <em className="is-trip" />}
            {w.exam && <em className="is-exam" />}
          </i>
        ))}
        <i className="ch-cl-term__now" style={{ left: pct }} />
      </span>
      {keys.length > 0 && (
        <ul className="ch-cl-weeks__key">
          {keys.map((x) => (
            <li key={x.k}>
              <em className={x.k} aria-hidden="true" />
              {x.name}
              <span className="ch-sr-only">
                {' '}
                in {x.on.length === 1 ? 'week' : 'weeks'} {x.on.join(', ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function clockParts(label: string | null): [string, string] {
  if (!label) return ['—', ''];
  const m = label.match(/^(\S+)\s*(AM|PM)?$/i);
  return m ? [m[1]!, m[2] ?? ''] : [label, ''];
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** A row's time: when it starts, and under it when it ends (RD-024 I-8). `words` stands in for both on an all-day event. */
function RowTime({ start, end, words }: { start?: string | null; end?: string | null; words?: string }) {
  const hours = useChClock();
  if (words) return <span className="ch-cl-tr__t"><b>{words}</b></span>;
  const [time, ampm] = clockParts(timeLabel(start, hours));
  const until = timeLabel(end, hours);
  return (
    <span className="ch-cl-tr__t">
      <span className="ch-cl-tr__from">
        <b className="ch-num">{time}</b>
        {ampm && <em> {ampm}</em>}
      </span>
      {until && (
        <span className="ch-cl-tr__to ch-num">
          <span className="ch-sr-only"> to </span>
          {until}
        </span>
      )}
    </span>
  );
}

function ClassRow({ c, sub, on, onOpen }: { /** Against now, on today's rows. */ on?: 'over' | 'now'; c: ChClass; sub: string | null; onOpen?: (c: ChClass) => void }) {
  const body = (
    <>
      <RowTime start={c.start} end={c.end} />
      <span className="ch-cl-tr__what">
        <i className={`ch-cl-tr__dot ch-cl-t-${c.tone}`} />
        <span className="ch-cl-tr__b">
          <b>{c.name}</b>
          {sub && <span>{sub}</span>}
        </span>
      </span>
      {on === 'now' && (
        <span className="ch-cl-tr__now">
          <span className="ch-sr-only">, on </span>Now
        </span>
      )}
    </>
  );
  return (
    <GroupRow twoLine className={'ch-cl-tr' + (on === 'over' ? ' is-over' : '')}>
      {onOpen ? (
        <button data-ctl="CTL-P012-020" type="button" className="ch-cl-tr__btn" data-ch-class-row="" onClick={() => onOpen(c)}>
          {body}
          <Icon icon={ChevronRight} size={16} />
        </button>
      ) : (
        <span className="ch-cl-tr__btn">{body}</span>
      )}
    </GroupRow>
  );
}

function EventRow({ e, date }: { e: ChTeamEvent; date: string }) {
  const w = eventWindowOn(e, date);
  const allDay = !!w && w[0] === 0 && w[1] === 1440;
  return (
    <GroupRow twoLine className="ch-cl-tr">
      <Link data-ctl="CTL-P012-084" href={'href' in e ? (e as ChTrip).href : eventHref(e)} className="ch-cl-tr__btn">
        {/* A trip that carries on past midnight has no end today, so none is given. */}
        <RowTime words={allDay ? 'All day' : undefined} start={w ? hhmm(w[0]) : null} end={w && w[1] < 1440 ? hhmm(w[1]) : null} />
        <span className="ch-cl-tr__what">
          <i className="ch-cl-tr__dot is-team" />
          <span className="ch-cl-tr__b">
            <b>{eventLabel(e)}</b>
            {e.where && <span>{e.where}</span>}
          </span>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </Link>
    </GroupRow>
  );
}

const ribbonBox = (hours: { from: number; to: number }, from: number, to: number) => {
  const span = hours.to - hours.from;
  const a = Math.max(0, Math.min(1, (from - hours.from) / span));
  const b = Math.max(0, Math.min(1, (to - hours.from) / span));
  return { left: `${a * 100}%`, width: `${Math.max(0, b - a) * 100}%` };
};

/** A class day at a glance (06 §4.3), 7 AM to 5 PM or as far as its classes run: classes in their tone, team events in green. An event past the ends clamps to them. */
function DayRibbon({ iso, classes, events, minute }: { /** Now, on today's own bar. */ minute?: number | null; iso: string; classes: readonly ChClass[]; events: readonly ChTeamEvent[] }) {
  const longName = DAY_LONG[dayToken(iso)];
  const range = ribbonHours(classes);
  // Two labels between the ends, on the hour: 10 and 1 PM on the ordinary day.
  const marks = [0.3, 0.6].map((k) => range.from + Math.round(((range.to - range.from) / 60) * k) * 60);
  return (
    <div className="ch-cl-ribbon-wrap">
      <div className="ch-cl-ribbon" role="img" aria-label={`${longName} from ${hourWords(range.from)} to ${hourWords(range.to)}`}>
        {classes.map((c) => {
          const a = toMinutes(c.start);
          const b = toMinutes(c.end);
          return a != null && b != null ? <i key={c.id} className={`ch-cl-t-${c.tone}`} style={ribbonBox(range, a, b)} /> : null;
        })}
        {events.map((e) => {
          const w = eventWindowOn(e, iso);
          return w ? <i key={e.id} className={'is-team' + (w[1] <= range.from || w[0] >= range.to ? ' is-out' : '')} style={ribbonBox(range, w[0], w[1])} /> : null;
        })}
        {minute != null && minute > range.from && minute < range.to && <b className="ch-cl-ribbon__now" style={{ left: ribbonBox(range, minute, minute).left }} />}
      </div>
      <span className="ch-cl-ribbon__axis ch-num" aria-hidden="true">
        <span>{hourWords(range.from)}</span>
        {marks.map((m, i) => (
          <span key={m} className="is-at" style={{ left: `${((m - range.from) / (range.to - range.from)) * 100}%` }}>
            {hourWords(m, (m < 720) === ((i ? marks[0]! : range.from) < 720))}
          </span>
        ))}
        <span>{hourWords(range.to)}</span>
      </span>
    </div>
  );
}

/** Where a class of today stands against now. */
const whenOf = (c: ChClass, minute: number): 'over' | 'now' | undefined => {
  const from = toMinutes(c.start);
  const to = toMinutes(c.end);
  return from == null || to == null || minute < from ? undefined : minute < to ? 'now' : 'over';
};

const dayWords = (iso: string) => `${DAY_LONG[dayToken(iso)]}, ${shortDay(iso)}`;

/** Why there is no class today, when the term or the coach's calendar says: "Fall break until Tuesday, Oct 13", "Classes start Aug 24". Null on an ordinary day off. */
export function whyNoClass(term: Pick<ChTerm, 'start' | 'end' | 'breaks'>, todayIso: string): string | null {
  if (todayIso < term.start) return `Classes start ${shortDay(term.start)}`;
  if (todayIso > term.end) return `Classes ended ${shortDay(term.end)}`;
  const off = term.breaks?.find((b) => b.startsOn <= todayIso && todayIso <= b.endsOn);
  if (!off) return null;
  const name = off.label?.trim() || 'Your coach marked no classes';
  return off.endsOn > todayIso ? `${name} until ${dayWords(off.endsOn)}` : `${name} today`;
}

/** The first day after today with a class on it, no further than the term's end. */
function nextClassDay(classes: readonly ChClass[], term: ChTerm, todayIso: string): { iso: string; list: ChClass[] } | null {
  for (let iso = addDays(todayIso < term.start ? addDays(term.start, -1) : todayIso, 1); iso <= term.end; iso = addDays(iso, 1)) {
    const list = meetingsOn(classes, term, iso);
    if (list.length) return { iso, list };
  }
  return null;
}

/**
 * Today (06 §4.3): today's classes and the team's events today, over the day's strip. On a day with no class it says why when the term or
 * a break is the reason, keeps today's events, and gives the next class day its own heading (RD-024 I-20).
 */
export function TodayCard({ classes, term, todayIso, week, covered = false, minute = null, onOpen }: { classes: readonly ChClass[]; term: ChTerm; todayIso: string; week: ChWeek; /** The page's own notice carries the Try again. */ covered?: boolean; /** Now on the team's clock, for the mark on the bar and the row that is on. */ minute?: number | null; onOpen: (c: ChClass) => void }) {
  const hours = useChClock();
  const today = meetingsOn(classes, term, todayIso);
  const next = today.length ? null : nextClassDay(classes, term, todayIso);
  const on = (iso: string) => (week.error ? [] : week.events.filter((e) => eventWindowOn(e, iso)));
  const events = on(todayIso);
  const weekday = formatWith(dateOf(todayIso), { weekday: 'long', timeZone: 'UTC' });
  const why = today.length ? null : whyNoClass(term, todayIso);
  const first = today[0];
  const rows = (iso: string, list: readonly ChClass[], team: readonly ChTeamEvent[]) =>
    (list.length > 0 || team.length > 0) && (
      <GroupList inset="var(--ch-tile-inset)">
        {list.map((c) => (
          <ClassRow key={c.id} c={c} sub={c.location} onOpen={onOpen} on={iso === todayIso && minute != null ? whenOf(c, minute) : undefined} />
        ))}
        {team.map((e) => <EventRow key={e.id} e={e} date={iso} />)}
      </GroupList>
    );
  return (
    <Tile title="Today" meta={weekday} flush className="ch-cl-today">
      {first ? (
        // A class day: how many, when the first one starts, and where they fall over the day. Nothing here reads a clock, so
        // the server and the phone draw the same line.
        <div className="ch-cl-today2">
          {/* L-071: the card's title already says Today; this is its caption, not a second header. */}
          <div className="ch-cl-today2__h">
            <span className="ch-num">
              {plural(today.length, 'class', 'classes')}
              {first.start ? `, first at ${timeLabel(first.start, hours)}` : ''}
            </span>
          </div>
          <DayRibbon iso={todayIso} classes={today} events={events} minute={minute} />
        </div>
      ) : (
        <div className="ch-cl-today2" data-ch-code="CH-12308">
          <div className="ch-cl-today2__h">
            <b>{next || why ? 'No classes today' : 'No classes this week'}</b>
            {why && <span className="ch-num">{why}</span>}
          </div>
        </div>
      )}
      {rows(todayIso, today, events)}
      {next && (
        <div className="ch-cl-next">
          <div className="ch-cl-today2">
            <h3 className="ch-cl-next__h ch-num">Next: {dayWords(next.iso)}</h3>
            <DayRibbon iso={next.iso} classes={next.list} events={on(next.iso)} />
          </div>
          {rows(next.iso, next.list, on(next.iso))}
        </div>
      )}
      {week.error && (
        <div className="ch-cl-tilenote">
          <RefreshNotice code="CH-12207" title="Practice and travel didn’t load" body="Your classes are right. The team’s events for these days are missing. Try again." covered={covered} />
        </div>
      )}
    </Tile>
  );
}

/** Overlaps (06 §4.4): only when this week has one, or the read failed. Two of the player's own classes at once need no team event, so they show either way. */
export function OverlapsCardCrh({ groups, clashes: allClashes = [], error, covered = false }: { groups: readonly ChConflictGroup[]; /** Two of the player's own classes at once. */ clashes?: readonly ChClassClash[]; error: boolean; /** The page's own notice carries the Try again. */ covered?: boolean }) {
  const hours = useChClock();
  const clashes = clashLines(allClashes);
  if (!groups.length && !clashes.length && !error) return null;
  const count = groups.length + clashes.length;
  return (
    <Tile title="Overlaps" flush className="ch-cl-overlaps" meta={count > 0 ? <span className="ch-cl-chip is-warn ch-num">{count}{groups.length ? ' this week' : ''}</span> : undefined}>
      {error && (
        <div className="ch-cl-tilenote">
          <RefreshNotice code="CH-12202" title="The team’s events didn’t load" body="Overlaps with practice and travel can’t be checked right now. Nothing has changed. Try again." covered={covered} />
        </div>
      )}
      {count > 0 && <GroupList inset="var(--ch-tile-inset)">
        {clashes.map((x) => (
          <li key={x.key} className="ch-cl-ov" data-ch="class-clash">
            <div className="ch-group__row ch-cl-ov__lead">
              <span className="ch-cl-ov__ic">
                <Icon icon={AlertTriangle} size={18} />
              </span>
              <span className="ch-cl-tr__b is-wrap">
                <b>
                  {x.a.code || x.a.name} and {x.b.code || x.b.name} meet at the same time
                </b>
                <span className="ch-num">
                  {x.days.map((d) => DAY_SHORT[d] ?? d).join(', ')} · {timeRange(x.start, x.end, hours)}
                </span>
              </span>
            </div>
          </li>
        ))}
        {groups.map((g) => (
          <li key={g.key} className="ch-cl-ov">
            <div className="ch-group__row ch-cl-ov__lead">
              <span className="ch-cl-ov__ic">
                <Icon icon={TYPE_ICON[g.event.type as keyof typeof TYPE_ICON] ?? CalendarDays} size={18} />
              </span>
              <span className="ch-cl-tr__b is-wrap">
                <b>
                  {eventLabel(g.event)} on {longDay(g.date)} overlaps {plural(g.classes.length, 'class', 'classes')}
                </b>
                <span className="ch-num">
                  {DAY_SHORT[dayToken(g.date)]} · {eventWhen(g.event, g.date, hours)}
                </span>
              </span>
            </div>
            <ul className="ch-cl-ov__rows">
              {g.classes.map((c) => (
                <ClassRow key={c.id} c={c} sub={[tabParts(c).top && c.code, c.location].filter(Boolean).join(' · ') || null} />
              ))}
            </ul>
          </li>
        ))}
      </GroupList>}
      {count > 0 && <p className="ch-cl-tilefoot">{count === 1 ? 'Your coach sees this overlap too.' : 'Your coach sees these overlaps too.'}</p>}
    </Tile>
  );
}
