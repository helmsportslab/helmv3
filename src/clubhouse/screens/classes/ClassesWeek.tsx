'use client';

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, Flag, Hourglass, MapPin, NotebookPen, Plus, TriangleAlert } from 'lucide-react';
import { clockLabel, dateOf, DAY_LONG, eventLabel, eventWhen, eventWindowOn, inTerm, isFlexible, shortDay, tabParts, timeLabel, timeRange, toMinutes, DAY_SHORT, dayToken, longDay, type ChClass, type ChTeamEvent, type ChTerm } from '../../data/classes-shape';
import { dayHref, daysBetween, eventHref, isAway, longestOpen, meetingsHit, nextUpName, OPEN_FROM, OPEN_TO, spanWords, type ChGrid, type ChGridDay, type ChNextUp, type ChTrip, type ChTripClasses } from '../../data/classes-week';
import type { ChClock } from '../../lib/clock-cookie';
import { clockFromMinutes } from '../../lib/clock-format';
import { formatWith } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { useChClock } from '../../lib/use-clock';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { EmptyState } from '../../ui/States';
import { Swap } from '../../ui/Swap';
import { Tile, TileLoading } from '../../ui/Tile';
import { Menu } from '../../ui/Menu';
import { Button } from '../../ui/Button';
import { TYPE_ICON } from '../calendar/type-icon';
import type { ChExam } from './class-status-writes';
import { examsOfClass } from './exam-form';

const at = (minute: number, hours: ChClock) => clockFromMinutes(minute, hours);
const codeOf = (c: ChClass) => c.code || c.name;
const hrefOf = (e: ChTeamEvent | ChTrip) => ('href' in e ? e.href : eventHref(e));

// ── Next up ──────────────────────────────────────────────────────────────────

const dayName = (iso: string, todayIso: string) => {
  const days = daysBetween(todayIso, iso);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : days > 0 && days < 7 ? DAY_LONG[dayToken(iso)]! : longDay(iso);
};

/** The lead's three words: what the large time is, the time, and how far off it is. An end is only said when one is saved. */
function leadOf(n: ChNextUp, todayIso: string, minute: number): { k: string; at: number; far: string } {
  if (!n.now) return { k: 'Next up', at: n.from, far: n.iso === todayIso ? `in ${spanWords(n.from - minute)}` : dayName(n.iso, todayIso) };
  if (!n.until) return { k: 'On now, since', at: n.from, far: '' };
  return n.until.iso === todayIso ? { k: 'On now, until', at: n.until.minute, far: `${spanWords(n.until.minute - minute)} left` } : { k: 'On now, until', at: n.until.minute, far: dayName(n.until.iso, todayIso) };
}

/** The page's lead: where to be next. The time is the one large brass figure on the page; the whole of it opens the class or the event. */
export function NextUp({ next, then, todayIso, minute, onOpen }: { next: ChNextUp; /** What follows it. */ then: readonly ChNextUp[]; todayIso: string; minute: number; onOpen: (c: ChClass) => void }) {
  const hours = useChClock();
  const lead = leadOf(next, todayIso, minute);
  const time = at(lead.at % 1440, hours);
  const [figure, half] = time.split(' ');
  const where = next.kind === 'class' ? next.c.location : next.e.where;
  const code = next.kind === 'class' && next.c.code ? next.c.code : null;
  const body = (
    <>
      <span className="ch-cl-up__k">{lead.k}</span>
      <Icon icon={ChevronRight} size={18} className="ch-cl-up__go" />{' '}
      <span className="ch-cl-up__t ch-num">
        {figure}
        {half && <em> {half}</em>}
      </span>{' '}
      <span className="ch-cl-up__in ch-num">{lead.far}</span>{' '}
      <span className="ch-cl-up__n">
        <b>{nextUpName(next)}</b>{' '}
        {(code || where) && (
          <span>
            {code}{' '}
            {where && (
              <span className="ch-cl-up__w">
                <Icon icon={MapPin} size={14} />
                {where}
              </span>
            )}
          </span>
        )}
      </span>
    </>
  );
  return (
    <>
      <Swap swapKey={`${next.iso}${next.kind === 'class' ? next.c.id : next.e.id}${next.now}`}>
      {next.kind === 'class' ? (
        <button data-ctl="CTL-P012-072" type="button" className="ch-cl-up" onClick={() => onOpen(next.c)}>
          {body}
        </button>
      ) : (
        <Link data-ctl="CTL-P012-073" href={hrefOf(next.e)} className="ch-cl-up">
          {body}
        </Link>
      )}
      </Swap>
      {then.length > 0 && (
        <ul className="ch-cl-then" aria-label="After that">
          {then.map((x, i) => {
            const day = x.iso !== (then[i - 1] ?? next).iso ? (x.iso === todayIso ? 'Today' : daysBetween(todayIso, x.iso) === 1 ? 'Tomorrow' : daysBetween(todayIso, x.iso) < 7 ? DAY_SHORT[dayToken(x.iso)] : shortDay(x.iso)) : null;
            const row = (
              <>
                <span className="ch-num">
                  {day && !x.now && <em>{day} </em>}
                  {x.now ? 'Now' : at(x.from, hours)}
                </span>{' '}
                <b>{nextUpName(x)}</b>
              </>
            );
            return (
              <li key={`${x.iso}${x.from}${x.kind === 'class' ? x.c.id : x.e.id}`}>
                {x.kind === 'class' ? (
                  <button data-ctl="CTL-P012-082" type="button" className="ch-cl-then__r" onClick={() => onOpen(x.c)}>
                    {row}
                  </button>
                ) : (
                  <Link data-ctl="CTL-P012-083" href={hrefOf(x.e)} className="ch-cl-then__r">
                    {row}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

// ── The week ─────────────────────────────────────────────────────────────────

const hourWord = (m: number, hours: ChClock) => (hours === '24' ? String(m / 60).padStart(2, '0') : `${(m / 60 + 11) % 12 + 1} ${(m / 60) % 24 < 12 ? 'AM' : 'PM'}`);

const sizeOf = (from: number, to: number) => (to - from < 45 ? 's' : to - from < 70 ? 'm' : 'l');

/**
 * The week as a timetable: a column a day, each class at its hour in its own tone, team events in green behind them, and a brass line at
 * now. Every block opens what it is, and the class that is on fills with brass as it runs. A class a team event meets wears the amber ring its card does.
 */
export function WeekTile({ title = 'Your week', grid, todayIso, minute, partial, onOpen }: { title?: string; grid: ChGrid; todayIso: string; minute: number | null; /** Some of the team's events didn't load. */ partial: boolean; onOpen: (c: ChClass) => void }) {
  const hours = useChClock();
  const place = (from: number, to: number): CSSProperties => {
    const a = Math.max(from, grid.from);
    const b = Math.min(to, grid.to);
    return { '--a': (a - grid.from) / 60, '--d': Math.max(0, b - a) / 60 } as CSSProperties;
  };
  const marks = Array.from({ length: (grid.to - grid.from) / 60 }, (_, i) => grid.from + i * 60);
  const showNow = minute != null && minute >= grid.from && minute <= grid.to && grid.days.some((d) => d.iso === todayIso);
  const allDay = grid.days.some((d) => d.allDay.length > 0);
  // At large text the days can be wider than the phone: today is the one in view.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const day = el?.querySelector<HTMLElement>('.ch-cl-tt__day.is-today');
    if (el && day && el.scrollWidth > el.clientWidth) el.scrollLeft = day.offsetLeft + day.offsetWidth - el.clientWidth;
  }, [todayIso]);
  const meta = grid.inClass > 0 ? `${spanWords(grid.inClass)} in class` : undefined;
  return (
    <Tile rank="rim" icon={CalendarDays} title={title} meta={meta} flush className="ch-cl-week">
      <div ref={box} className={'ch-cl-tt' + (allDay ? ' has-all' : '')} style={{ '--n': grid.days.length, '--hrs': (grid.to - grid.from) / 60 } as CSSProperties}>
        <div className="ch-cl-tt__rail ch-num" aria-hidden="true">
          <div className="ch-cl-tt__hrs">
          {marks.map((m) => (
            <span key={m} style={place(m, m)} data-near={showNow && Math.abs(m - minute) < 22 ? '' : undefined}>
              {hourWord(m, hours)}
            </span>
          ))}
          {showNow && (
            <b className="ch-cl-tt__pill" style={place(minute, minute)}>
              {clockFromMinutes(minute, hours, false)}
            </b>
          )}
          </div>
        </div>
        {grid.days.map((d) => (
          <section key={d.iso} className={'ch-cl-tt__day' + (d.iso === todayIso ? ' is-today' : '') + (d.iso < todayIso ? ' is-past' : '')} aria-label={`${longDay(d.iso)}${d.iso === todayIso ? ', today' : ''}`}>
            <header className="ch-cl-tt__h" aria-hidden="true">
              <span>{DAY_SHORT[d.token]}</span>
              <b className="ch-num">{Number(d.iso.slice(8))}</b>
            </header>
            {allDay && (
              <div className="ch-cl-tt__all">
                {d.allDay.map((e) => (
                  <Link key={e.id} data-ctl="CTL-P012-074" href={hrefOf(e)} className="ch-cl-tt__trip" title={eventLabel(e)}>
                    <Icon icon={TYPE_ICON[e.type as keyof typeof TYPE_ICON] ?? TYPE_ICON.other} size={12} />
                    <span>{eventLabel(e)}</span>
                    <span className="ch-sr-only">, all day</span>
                  </Link>
                ))}
              </div>
            )}
            <div className="ch-cl-tt__col">
              {d.events.map(({ e, from, to }) => (
                <Link key={e.id} data-ctl="CTL-P012-075" href={hrefOf(e)} className="ch-cl-tt__b is-team" data-size={sizeOf(from, to)} data-under={d.classes.some((k) => k.from < from + 40 && k.to > from) ? '' : undefined} style={place(from, to)}>
                  <b>{eventLabel(e)}</b> <span className="ch-sr-only">{eventWhen(e, d.iso, hours)}</span>
                  <span className="ch-num" aria-hidden="true">
                    {from === 0 ? (isAway(e) ? 'Away' : '') : clockFromMinutes(from, hours, false)}
                  </span>
                </Link>
              ))}
              {d.classes.map(({ c, from, to, lane, lanes, clash }) => {
                const tab = tabParts(c);
                const on = d.iso === todayIso && minute != null && from <= minute && minute < to;
                return (
                  <button
                    key={c.id}
                    data-ctl="CTL-P012-076"
                    type="button"
                    className={`ch-cl-tt__b is-class ch-cl-t-${c.tone}${clash ? ' is-clash' : ''}`}
                    data-size={sizeOf(from, to)}
                    data-on={on ? '' : undefined}
                    title={[c.code && c.name, timeRange(c.start, c.end, hours), c.location].filter(Boolean).join('\n')}
                    style={{ ...place(from, to), '--l': lane, '--ls': lanes, ...(on && { '--gone': `${((minute - from) / (to - from)) * 100}%` }) } as CSSProperties}
                    onClick={() => {
                      haptic('select');
                      onOpen(c);
                    }}
                  >
                    {/* Said first, since the same class is here once a day: the day and its hours, then what it is. */}
                    <span className="ch-sr-only">
                      {DAY_LONG[d.token]} {timeRange(c.start, c.end, hours)}
                      {clash ? ', overlaps a team event' : ''},{' '}
                    </span>
                    <b>
                      {tab.top} <i>{tab.bottom}</i>
                    </b>{' '}
                    {clash && <Icon icon={TriangleAlert} size={12} className="ch-cl-tt__warn" />}
                    <span className="ch-cl-tt__n">{c.code ? c.name : ''}</span>
                    <span className="ch-cl-tt__w ch-num" aria-hidden="true">
                      {clockLabel(c.start, hours)}
                    </span>
                  </button>
                );
              })}
              {d.exams.map(({ x, from, to }) => (
                <span key={x.id} className="ch-cl-tt__b is-exam" style={place(from, to)}>
                  <b>{x.label || 'Exam'}</b> <span className="ch-sr-only">{timeRange(x.start, x.end, hours)}</span>
                </span>
              ))}
              {showNow && d.iso === todayIso && <i className="ch-cl-tt__now" style={place(minute, minute)} aria-hidden="true" />}
            </div>
            <footer className="ch-cl-tt__f ch-num">
              {d.inClass ? (
                <>
                  <span className="ch-sr-only">In class </span>
                  {spanWords(d.inClass)
                    .replace('h ', 'h|')
                    .split('|')
                    .map((part, i) => (
                      <Fragment key={part}>
                        {i > 0 && ' '}
                        <span>{part}</span>
                      </Fragment>
                    ))}
                </>
              ) : (
                <span className="ch-cl-tt__free">{d.allDay.some(isAway) ? 'Away' : 'No class'}</span>
              )}
            </footer>
          </section>
        ))}
      </div>
      {partial && <p className="ch-cl-tilefoot">Some of the team’s events didn’t load, so they are missing here.</p>}
    </Tile>
  );
}

// ── Trips and competition ────────────────────────────────────────────────────

const TRIPS_SHOWN = 3;

/** A day on a small plate: the month over the date. */
function DatePlate({ iso }: { iso: string }) {
  return (
    <span className="ch-cl-plate" aria-hidden="true">
      <em>{formatWith(dateOf(iso), { month: 'short', timeZone: 'UTC' })}</em>
      <b className="ch-num">{Number(iso.slice(8))}</b>
    </span>
  );
}

const dates = (from: string, to: string) => (from === to ? longDay(from) : `${longDay(from)} to ${from.slice(0, 7) === to.slice(0, 7) ? `${DAY_SHORT[dayToken(to)]} ${Number(to.slice(8))}` : longDay(to)}`);

/** Every trip, tournament and qualifier left this term, and each class that meets while it is on: what a player has to tell their professors. */
export function TripsTile({ list, term, error, covered }: { list: readonly ChTripClasses[]; term: ChTerm; error: boolean; covered: boolean }) {
  const [all, setAll] = useState(false);
  const total = meetingsHit(list);
  // Only what meets a class is listed, as long as anything does; the rest is named under it.
  const meets = list.filter((t) => t.hits.length > 0);
  const rows = meets.length > 0 ? meets : list;
  const clear = list.filter((t) => !rows.includes(t));
  const shown = all ? rows : rows.slice(0, TRIPS_SHOWN);
  return (
    <Tile icon={Flag} title="Golf during class" meta={total > 0 ? plural(total, 'class meeting') : undefined} flush list={!error && list.length > 0} className="ch-cl-trips">
      {error ? (
        <div className="ch-cl-tilenote">
          <RefreshNotice code="CH-12207" title="The team’s trips didn’t load" body="Your classes are right. The trips and competition that meet them are missing. Try again." covered={covered} />
        </div>
      ) : list.length === 0 ? (
        <div className="ch-cl-tilenote ch-br-empty">
          <EmptyState kind="first-run" shape="rows" shapeCount={2} title="No trips or competition yet" body={`What your coach adds before ${shortDay(term.end)} shows here with the classes it meets.`} />
        </div>
      ) : (
        <>
          <GroupList inset="var(--ch-tile-inset)">
            {shown.map((t) => (
              <GroupRow key={t.key} twoLine className="ch-cl-wr">
                <Link data-ctl="CTL-P012-077" href={t.trip.href} className="ch-cl-wr__btn">
                  <DatePlate iso={t.from} />
                  <span className="ch-cl-wr__b">
                    <b>{eventLabel(t.trip)}</b>{' '}
                    <span className="ch-num">{dates(t.from, t.to)}</span>{' '}
                    {t.hits.length > 0 ? (
                      <span className="ch-cl-hits">
                        {t.hits.map(({ c, dates: on }) => (
                          <span key={c.id} className={`ch-cl-hit ch-cl-t-${c.tone}`}>
                            <b>{codeOf(c)}</b> <span>{on.map((d) => DAY_SHORT[dayToken(d)]).join(', ')}</span>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span>No class meets</span>
                    )}
                  </span>
                  <Icon icon={ChevronRight} size={16} />
                </Link>
              </GroupRow>
            ))}
          </GroupList>
          {rows.length > TRIPS_SHOWN && (
            <button data-ctl="CTL-P012-078" type="button" className="ch-cl-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              <span>{all ? 'Show fewer' : `Show all ${rows.length}`}</span>
              <Icon icon={ChevronDown} size={16} className="ch-chev" />
            </button>
          )}
          {total > 0 && <p className="ch-cl-tilefoot">If you’re going, tell these professors early.{clear.length === 1 ? ` ${eventLabel(clear[0]!.trip)} meets no class.` : clear.length > 1 ? ` ${clear.length} other trips and events this term meet no class.` : ''}</p>}
        </>
      )}
    </Tile>
  );
}

// ── Exams ────────────────────────────────────────────────────────────────────

/** The exams still to come, soonest first, each counted down and checked against the trips. Adding one starts from its class. */
export function ExamsTile({ exams, ready, failed, loading, onRetry, classes, trips, term, todayIso, onOpen, onAdd }: { exams: readonly ChExam[]; /** The read has answered once. Until then nothing is said about there being none. */ ready: boolean; failed: boolean; loading: boolean; onRetry: () => void; classes: readonly ChClass[]; trips: readonly ChTrip[]; term: ChTerm; todayIso: string; onOpen: (c: ChClass) => void; /** Opens the class with its exam form up. */ onAdd: (c: ChClass) => void }) {
  const hours = useChClock();
  if (!ready) return <TileLoading icon={NotebookPen} title="Exams" rows={2} lead flush className="ch-cl-exams" />;
  const mine = classes.filter((c) => inTerm(c, term));
  const rows = [...exams].filter((x) => x.on >= todayIso).sort((a, b) => a.on.localeCompare(b.on) || a.start.localeCompare(b.start));
  const awayFor = (x: ChExam) =>
    trips.find((t) => {
      const w = eventWindowOn(t, x.on);
      return w && w[0] < (toMinutes(x.end) ?? 1440) && (toMinutes(x.start) ?? 0) < w[1];
    });
  const add = mine.length > 0 && (
    <Menu
      label="Add an exam for"
      items={mine.map((c) => ({ label: codeOf(c), caption: c.code ? c.name : undefined, onSelect: () => onAdd(c) }))}
      trigger={(p) => (
        <Button data-ctl="CTL-P012-079" size="sm" leftIcon={Plus} menu={p}>
          Add exam
        </Button>
      )}
    />
  );
  return (
    <Tile icon={NotebookPen} title="Exams" meta={rows.length ? `${rows.length} to come` : undefined} flush list={!failed && rows.length > 0} className="ch-cl-exams">
      {failed ? (
        <div className="ch-cl-tilenote">
          <InlineNotice code="CH-12210" title="Your exams didn’t load" body="Nothing you saved is lost. Try again." onRetry={onRetry} retrying={loading} />
        </div>
      ) : (
        <>
          {rows.length > 0 && (
            <GroupList inset="var(--ch-tile-inset)">
              {rows.map((x) => {
                const c = [...mine, ...classes].find((k) => examsOfClass([x], k, classes).length > 0);
                const days = daysBetween(todayIso, x.on);
                const away = awayFor(x);
                const body = (
                  <>
                    <span className="ch-cl-count ch-num" data-soon={days <= 7 ? '' : undefined}>
                      <b>{days === 0 ? 'Today' : days}</b> {days > 0 && <em>{pluralWord(days, 'day')}</em>}
                    </span>{' '}
                    <span className="ch-cl-wr__b">
                      <b>{x.label || 'Exam'}</b>{' '}
                      <span className="ch-num">
                        {longDay(x.on)}, {timeRange(x.start, x.end, hours)}
                      </span>{' '}
                      {away && <span className="ch-cl-chip is-warn">During {eventLabel(away)}</span>}
                    </span>
                  </>
                );
                return (
                  <GroupRow key={x.id} twoLine className="ch-cl-wr">
                    {c ? (
                      <button data-ctl="CTL-P012-080" type="button" className="ch-cl-wr__btn" onClick={() => onOpen(c)}>
                        {body}
                        <Icon icon={ChevronRight} size={16} />
                      </button>
                    ) : (
                      <span className="ch-cl-wr__btn">{body}</span>
                    )}
                  </GroupRow>
                );
              })}
            </GroupList>
          )}
          <div className="ch-cl-exnone">
            {rows.length === 0 && <p>{mine.length ? 'No exams added. Each one you add counts down here, and counts as class time for your coach.' : 'Exams you add to a class count down here.'}</p>}
            {add}
          </div>
        </>
      )}
    </Tile>
  );
}

// ── Open time ────────────────────────────────────────────────────────────────

const along = (m: number) => `${((Math.max(OPEN_FROM, Math.min(OPEN_TO, m)) - OPEN_FROM) / (OPEN_TO - OPEN_FROM)) * 100}%`;
const wide = (from: number, to: number) => `${((Math.min(OPEN_TO, to) - Math.max(OPEN_FROM, from)) / (OPEN_TO - OPEN_FROM)) * 100}%`;

/** The longest open stretch of each of the next five weekdays. Only with the team's events: without them an afternoon of practice would read as free. */
export function OpenTile({ days, todayIso, minute, error, covered, examsMissing = false }: { examsMissing?: boolean; days: readonly ChGridDay[]; todayIso: string; minute: number; error: boolean; covered: boolean }) {
  const hours = useChClock();
  const rows = days.map((d) => ({ d, open: longestOpen(d, d.iso === todayIso ? minute : undefined) }));
  return (
    <Tile icon={Hourglass} title="Open time" meta={error ? undefined : 'Next five weekdays'} flush list={!error} className="ch-cl-open">
      {error ? (
        <div className="ch-cl-tilenote">
          <RefreshNotice code="CH-12207" title="The team’s events didn’t load" body="Open time can’t be worked out without them. Try again." covered={covered} />
        </div>
      ) : (
        <>
          <ul className="ch-cl-ol">
            {rows.map(({ d, open }) => (
              <li key={d.iso}>
                <Link data-ctl="CTL-P012-081" href={dayHref(d.iso)} className="ch-cl-ol__r">
                  <span className="ch-cl-ol__d">{d.iso === todayIso ? 'Today' : DAY_SHORT[d.token]}</span>{' '}
                  <span className="ch-cl-ol__bar" aria-hidden="true">
                    {[...d.classes, ...d.events, ...d.exams].map((b, i) => (b.to > OPEN_FROM && b.from < OPEN_TO ? <i key={i} style={{ left: along(b.from), width: wide(b.from, b.to) }} /> : null))}
                    {d.allDay.some(isAway) && <i style={{ left: 0, width: '100%' }} />}
                    {open && <b style={{ left: along(open.from), width: wide(open.from, open.to) }} />}
                  </span>
                  <span className="ch-cl-ol__t ch-num">
                    {open ? (
                      <>
                        <b>{spanWords(open.to - open.from)}</b> <span>from {at(open.from, hours)}</span>
                      </>
                    ) : (
                      <span>{d.allDay.some(isAway) ? 'Away all day' : d.iso === todayIso && minute >= OPEN_TO - 30 ? 'Day’s over' : 'No gap of 30 min'}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="ch-cl-tilefoot">{examsMissing ? 'Your exams didn’t load, so they aren’t counted. ' : ''}{'The longest stretch with no class or team event, 7\u00a0AM to 7\u00a0PM.'}</p>
        </>
      )}
    </Tile>
  );
}

/** "14 meetings left, next Thu 2:55 PM", on a class's card. Null for one with no fixed time, or outside this term. */
export function LeftLine({ c, left, next, todayIso, minute }: { c: ChClass; left: number; next: string | null; todayIso: string; minute: number }) {
  const hours = useChClock();
  if (isFlexible(c)) return null;
  return (
    <span className="ch-cl-card__left ch-num">
      {next ? (
        <>
          <span>
            <b>{left}</b> {pluralWord(left, 'meeting')} left
          </span>{' '}
          <span>
            {next === todayIso && (toMinutes(c.start) ?? 1440) <= minute ? `On now, until ${timeLabel(c.end, hours)}` : <>Next {next === todayIso ? 'today' : daysBetween(todayIso, next) < 7 ? DAY_LONG[dayToken(next)] : shortDay(next)}, {timeLabel(c.start, hours)}</>}
          </span>
        </>
      ) : (
        'No meetings left this term'
      )}
    </span>
  );
}
