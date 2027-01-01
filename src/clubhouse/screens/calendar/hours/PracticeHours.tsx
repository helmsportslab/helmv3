'use client';

import { CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, Clock, SlidersHorizontal, Trophy, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react';
import type { ChHoursData } from '../../../data/hours';
import { Avatar } from '../../../ui/Avatar';
import { Button, IconButton } from '../../../ui/Button';
import { ExportButton } from '../../../ui/ExportButton';
import { LargeTitle } from '../../../ui/LargeTitle';
import { Icon } from '../../../ui/Icon';
import { EMPTY_COPY, InlineNotice } from '../../../ui/Notices';
import { BackLink, Section } from '../../../ui/Section';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { Swap } from '../../../ui/Swap';
import { EmptyState } from '../../../ui/States';
import { PhoneTop } from '../../../shell/phone-chrome';
import { useChPhone } from '../../../lib/use-phone';
import { useChClock } from '../../../lib/use-clock';
import { useRefresh } from '../../../lib/use-refresh';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { addDays, dayNum, dowOf, rangeLabel } from '../model';
import { useChangedWash } from '../../tournaments/use-changed-wash';
import { EventSeat } from '../event-seat';
import { DayByDay, DaysOff, eventHref, LeadFigure, MadeOf, PlayerWeek, SeasonLine, WeekByWeek } from './HoursBoard';
import { draftHours, FORMER_LABEL, GAP_WORDS, hoursCell, hoursCsv, sharedWords, shortDay, usualPractice, weekTitle, type ChHoursFlag, type ChHoursLine, type ChHoursRow, type ChHoursWeek } from './model';
import { fmtHours, HOURS_DIVISIONS, limitsFor, limitsLine, seasonDecides, SEGMENT_LABEL, type ChHoursLimits } from './rules';
import { SeasonAsk } from './SeasonAsk';
import { AdjustSheet, LimitsSheet } from './sheets';
import { UntimedAsk } from './UntimedAsk';
import { useHoursSettings } from './use-hours-settings';
import { useOpenGlide } from './use-open-glide';
import { WeekFigure } from './WeekFigure';

/**
 * Launch readiness F-03: Practice hours, under Calendar. The team's week of countable athletically related activity,
 * drafted from the calendar and attendance and read against the association's limits (rules.ts), one row a player with
 * the warnings in words; under it every event of the week with whether it counted, how much and why. A coach sets the
 * limits and changes how an event counts; a player sees their own week. A draft for the compliance office, which keeps
 * the official log, and the page says so.
 */

const PATH = '/golf/dashboard/calendar/hours';
const CALENDAR = '/golf/dashboard/calendar';

/** Warnings that belong to a day's cell (the rest are the week's). */
const DAY_FLAGS = new Set<ChHoursFlag['kind']>(['day', 'roundDay', 'civic', 'afterCompetition']);

const divisionLabel = (d: ChHoursLimits['division']) => HOURS_DIVISIONS.find((x) => x.value === d)?.label ?? 'NCAA Division I';

function sourceLine(data: ChHoursData): string {
  if (data.settingsFrom === 'saved') return 'Your saved limits';
  if (data.settingsFrom === 'division') return 'From your division in Settings > Team';
  return 'Division I until you set your limits';
}

/**
 * A week with nothing logged at all is no data, not seven days off: its cells are "—" (L-018). "Off" is for a day with nothing
 * counted in a week where the player did log hours, so it still means a real day off.
 */
const noHoursLogged = (r: ChHoursRow) => r.total === 0 && r.days.every((d) => d.off && !d.unknown);

function DayCell({ day, flags, none, scale, today }: { day: ChHoursRow['days'][number]; flags: ChHoursFlag[]; none: boolean; scale: number; today: boolean }) {
  const warn = flags.some((f) => f.date === day.date && DAY_FLAGS.has(f.kind));
  const text = day.off && !none ? 'Off' : hoursCell(day.hours, day.unknown);
  // MO-17 (motion 3 Dec 2026, CH-6607): a change that moves the day's figure or clears its warning lands on the cell with the wash.
  const washed = useChangedWash(`${text}:${warn}`);
  return (
    <span role="cell" className={'r ch-num ch-hrs-td ch-hrs-wash' + (warn ? ' is-warn' : '') + (day.off ? ' is-off' : '') + (today ? ' is-today' : '')} data-changed={washed ? '' : undefined}>
      {text}
      <i className="ch-hrs-td__bar" aria-hidden="true" style={{ '--ch-hrs-v': Math.min(1, day.hours / scale) } as CSSProperties} />
    </span>
  );
}

/**
 * Each warning's key says which warning it is, never where it sits in the list, so the one that cleared is the one that
 * leaves (MO-17): a day's warning by its kind and day; one after a tournament by the event it names, since a day can have
 * two. A repeat (none today) takes the next number rather than colliding.
 */
export function flagKeys(flags: ChHoursFlag[]): string[] {
  const seen = new Map<string, number>();
  return flags.map((f) => {
    const base = `${f.kind}-${f.date ?? 'wk'}${f.kind === 'afterCompetition' ? `-${f.text}` : ''}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}#${n}` : base;
  });
}

/**
 * A player's warnings, each in words with the bylaw behind it. MO-17: a warning that clears leaves through ListPresence
 * (shrinks to .96 and fades over the quick beat while the ones below close up over the base beat; Reduce Motion fades it
 * and the gap closes at once). The list stays mounted when it has none, and CSS hides it once its last warning has gone
 * (`:not(:has(li))`, hours.css), so the last one leaves as visibly as any other.
 */
function Flags({ flags }: { flags: ChHoursFlag[] }) {
  const keys = flagKeys(flags);
  return (
    <ul className="ch-hrs-flags__l">
      <ListPresence>
        {flags.map((f, i) => (
          <PresenceRow as="li" key={keys[i]} className={f.check ? 'is-check' : undefined}>
            <span>{f.text}</span>
            {/* The same bylaw again under it is read out, not drawn twice. */}
            {f.bylaw && <span className={flags[i + 1]?.bylaw === f.bylaw ? 'ch-sr-only' : 'ch-hrs-flags__by ch-num'}>Bylaw {f.bylaw}</span>}
          </PresenceRow>
        ))}
      </ListPresence>
    </ul>
  );
}

type OpenRow = { openId: string | null; onToggle: (id: string) => void; when: string };

/** What a full bar in a day's cell stands for: the day's limit, or the week's longest day where that is more. */
const dayScale = (week: ChHoursWeek) => Math.max(week.limits.day ?? 0, ...week.rows.flatMap((r) => r.days.map((d) => d.hours)), 1);

/** A player's name opens what their week is made of, under their row. */
function PlayerToggle({ r, open, onToggle }: { r: ChHoursRow; open: boolean; onToggle: (id: string) => void }) {
  return (
    <button
      type="button"
      data-ctl="CTL-P006-235"
      className="ch-hrs-who"
      data-hrs-who={r.id}
      aria-expanded={open}
      onClick={() => {
        haptic('select');
        onToggle(r.id);
      }}
    >
      <Avatar name={r.name} id={r.id} size="sm" />
      {/* L-070: the class under the name, so the name has the column's width and the class never wraps beside it. */}
      <span className="ch-hrs-who__t">
        <span className="ch-hrs-who__n">{r.name}</span>
        {(r.former || r.year) && <span className="ch-hrs-who__y">{r.former ? FORMER_LABEL[r.former] : r.year}</span>}
      </span>
      <Icon icon={ChevronDown} size={16} className="ch-hrs-who__x" />
    </button>
  );
}

/** The desktop week: a row a player, a column a day, the week and the days off; a flagged player's warnings under the row. */
function HoursTable({ week, title, today, openId, onToggle, when }: { week: ChHoursWeek; title: string; today: string } & OpenRow) {
  const scale = dayScale(week);
  const cols = week.days.length + 3;
  return (
    <div className="ch-hrs-tbl" role="table" aria-label={`Practice hours, ${title}`} data-ch-code="CH-6880">
      <div role="rowgroup">
        <div className="ch-hrs-tr ch-hrs-tr--head" role="row">
          <span role="columnheader">Player</span>
          {week.days.map((d) => (
            <span key={d} role="columnheader" className={'r' + (d === today ? ' is-today ch-br-chosen' : '')} aria-current={d === today ? 'date' : undefined}>
              <span className="ch-hrs-dow">{dowOf(d)}</span> <span className="ch-num">{dayNum(d)}</span>
              {week.rows.some((r) => r.days.some((c) => c.date === d && c.competition)) && (
                <>
                  <Icon icon={Trophy} size={12} className="ch-hrs-comp" />
                  <span className="ch-sr-only">, competition</span>
                </>
              )}
            </span>
          ))}
          <span role="columnheader" className="r">
            Week
          </span>
          <span role="columnheader" className="r">
            Days off
          </span>
        </div>
      </div>
      {week.rows.map((r) => {
        const weekWarn = r.flags.some((f) => f.kind === 'week');
        const offWarn = r.flags.some((f) => f.kind === 'dayOff');
        return (
          <div key={r.id} role="rowgroup" data-hrs-row="" className={r.flags.length ? 'is-flagged' : undefined}>
            <div className="ch-hrs-tr" role="row">
              <span role="rowheader" className="ch-hrs-whoc">
                <PlayerToggle r={r} open={openId === r.id} onToggle={onToggle} />
              </span>
              {r.days.map((d) => (
                <DayCell key={d.date} day={d} flags={r.flags} none={noHoursLogged(r)} scale={scale} today={d.date === today} />
              ))}
              <span role="cell" className={'r ch-num ch-hrs-td ch-hrs-td--wk' + (weekWarn ? ' is-warn' : '')}>
                <WeekFigure key={week.days[0]} r={r} limits={week.limits} weekOf={week.days[0] ?? ''} bar />
              </span>
              <span role="cell" className={'r ch-num ch-hrs-td' + (offWarn ? ' is-warn' : '')}>
                {noHoursLogged(r) ? hoursCell(0) : r.off}
              </span>
            </div>
            {/* Always drawn, so a cleared last warning can leave (MO-17); hours.css hides the row once it has none. */}
            <div className="ch-hrs-tr ch-hrs-flags" role="row">
              <span role="cell" aria-colspan={cols}>
                {/* Keyed on the week: a step to another week is a new list, so nothing leaves or arrives on navigation. */}
                <Flags key={week.days[0]} flags={r.flags} />
              </span>
            </div>
            {openId === r.id && (
              <div className="ch-hrs-tr ch-hrs-open" role="row">
                <span role="cell" aria-colspan={cols}>
                  <PlayerWeek row={r} when={when} />
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The phone week: a player a block, the week's figure beside the name, the seven days under it, then any warnings. */
function HoursList({ week, openId, onToggle, when }: { week: ChHoursWeek } & OpenRow) {
  const scale = dayScale(week);
  return (
    <ul className="ch-hrs-pl" aria-label="Players">
      {week.rows.map((r) => (
        <li key={r.id} data-hrs-row="" className={'ch-hrs-pc' + (r.flags.length ? ' is-flagged' : '')}>
          <div className="ch-hrs-pc__h">
            <PlayerToggle r={r} open={openId === r.id} onToggle={onToggle} />
            <span className={'ch-hrs-pc__wk ch-num' + (r.flags.some((f) => f.kind === 'week') ? ' is-warn' : '')}>
              <WeekFigure key={week.days[0]} r={r} limits={week.limits} weekOf={week.days[0] ?? ''} bar />
            </span>
          </div>
          <ol className="ch-hrs-pc__days" aria-label={`${r.name}’s days`}>
            {r.days.map((d) => (
              <PhoneDay key={d.date} day={d} warn={r.flags.some((f) => f.date === d.date && DAY_FLAGS.has(f.kind))} none={noHoursLogged(r)} scale={scale} />
            ))}
          </ol>
          <Flags key={week.days[0]} flags={r.flags} />
          {openId === r.id && (
            <div className="ch-hrs-open">
              <PlayerWeek row={r} when={when} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One day of a player's phone week; MO-17: washed when a change moves its figure or clears its warning. */
function PhoneDay({ day: d, warn, none, scale }: { day: ChHoursRow['days'][number]; warn: boolean; none: boolean; scale: number }) {
  const text = d.off && !none ? 'Off' : hoursCell(d.hours, d.unknown);
  const washed = useChangedWash(`${text}:${warn}`);
  return (
    <li className={'ch-hrs-wash' + (warn ? ' is-warn' : '') + (d.off ? ' is-off' : '')} data-changed={washed ? '' : undefined}>
      <span className="ch-hrs-pc__dow" aria-hidden="true">
        {dowOf(d.date).slice(0, 1)}
      </span>
      <span className="ch-num">
        <span className="ch-sr-only">{shortDay(d.date)}: </span>
        {text}
      </span>
      <i className="ch-hrs-td__bar" aria-hidden="true" style={{ '--ch-hrs-v': Math.min(1, d.hours / scale) } as CSSProperties} />
    </li>
  );
}

/** Every event of the week by day: whether it counted, how much, why; a coach can change how one counts. */
function EventLines({ week, coach, onChange }: { week: ChHoursWeek; coach: boolean; onChange: ((l: ChHoursLine) => void) | null }) {
  const clock = useChClock();
  const byDay = week.days.map((d) => ({ date: d, lines: week.lines.filter((l) => l.date === d) })).filter((g) => g.lines.length);
  return (
    <div className="ch-hrs-ev">
      {byDay.map((g) => (
        <section key={g.date} className="ch-hrs-ev__day" aria-labelledby={`ch-hrs-d-${g.date}`} data-hrs-day={g.date} tabIndex={-1}>
          <h3 id={`ch-hrs-d-${g.date}`} className="ch-hrs-ev__dt">
            {shortDay(g.date)}
          </h3>
          <ul className="ch-hrs-ev__l">
            {g.lines.map((l) => (
              <EventLine key={l.key} l={l} coach={coach} clock={clock} onChange={onChange} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** One event's line. MO-17: a change to whether it counts, or how much, lands on the line with the changed-wash. */
function EventLine({ l, coach, clock, onChange }: { l: ChHoursLine; coach: boolean; clock: ReturnType<typeof useChClock>; onChange: ((l: ChHoursLine) => void) | null }) {
  const washed = useChangedWash(`${l.key}:${l.counted}:${l.hours}`);
  const shares = sharedWords(l);
  return (
    <li className={'ch-hrs-ln ch-hrs-wash' + (l.counted ? '' : ' is-out') + (l.adjustment ? ' is-changed' : '')} data-changed={washed ? '' : undefined}>
      <EventSeat base="ch-hrs-seat" type={l.type} />
      <span className="ch-hrs-ln__main">
        <Link data-ctl="CTL-P006-236" className="ch-hrs-ln__t" href={eventHref(l.eventId, l.date)}>
          {l.title}
        </Link>
        <span className="ch-hrs-ln__m ch-num">
          {rangeLabel(l.when, clock)}
          {coach && l.counted && ` · ${plural(l.players, 'player')}`}
        </span>
        <span className="ch-hrs-ln__why">{l.why}</span>
        {shares && <span className="ch-hrs-ln__why">{shares}</span>}
      </span>
      <span className="ch-hrs-ln__h ch-num">
        {l.counted && l.hours != null ? (
          <>
            {fmtHours(l.hours)}
            <span aria-hidden="true" className="ch-hrs-ln__u">
              h
            </span>
            <span className="ch-sr-only"> hours</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">—</span>
            <span className="ch-sr-only">No hours</span>
          </>
        )}
      </span>
      {onChange && (
        <Button data-ctl="CTL-P006-105" size="sm" variant="ghost" className="ch-hrs-ln__act" onClick={() => onChange(l)} aria={{ label: `Change how ${l.title} counts` }}>
          Change
        </Button>
      )}
    </li>
  );
}

export function PracticeHours({ data }: { data: ChHoursData }) {
  const phone = useChPhone();
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  const [moving, startMove] = useTransition();
  // The week last asked for, so a second press of an arrow before it arrives goes on from there.
  const [aim, setAim] = useState(data.days[0]!);
  // Which way the page last turned: the new week comes from that side.
  const [turn, setTurn] = useState<{ week: string; dir: 1 | -1 }>({ week: data.days[0]!, dir: 1 });
  if (turn.week !== data.days[0]!) setTurn({ week: data.days[0]!, dir: data.days[0]! > turn.week ? 1 : -1 });
  const team = useHoursSettings(data);
  const [standard, setStandard] = useState<string | null>(null);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [changing, setChanging] = useState<ChHoursLine | null>(null);
  const coach = data.role === 'coach';
  const reduced = useChReducedMotion();
  const [openId, setOpenId] = useState<string | null>(null);
  const page = useRef<HTMLElement>(null);
  // The week on the page. While the page turns there are two copies, and the one leaving is inert.
  const inPage = (q: string) => [...(page.current?.querySelectorAll<HTMLElement>(q) ?? [])].find((e) => !e.closest('[inert]'));
  // What a widget opens is further down the page: it is brought into view and takes the focus, so the keyboard follows.
  const [aimAt, setAimAt] = useState<{ q: string; top?: boolean } | null>(null);
  useEffect(() => {
    if (!aimAt) return;
    const el = inPage(aimAt.q);
    el?.scrollIntoView?.({ block: aimAt.top ? 'start' : 'center', behavior: reduced ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  }, [aimAt, reduced]);
  const note = useOpenGlide(() => inPage('[data-hrs-body]') ?? null, openId);
  const openPlayer = (id: string) => {
    note();
    setOpenId(id);
    // On the iPhone what opens is taller than half the screen: the name goes to the top, so the week under it is seen.
    setAimAt({ q: `[data-hrs-who="${CSS.escape(id)}"]`, top: phone });
  };
  const openDay = (date: string) => setAimAt({ q: `[data-hrs-day="${date}"]` });
  // A failed read of the saved limits must not offer a save of the defaults over them (CH-6285).
  const canSave = coach && !data.storeMissing && !data.settingsError;

  const limits = useMemo(() => limitsFor(data.settings, data.days[0]!), [data.settings, data.days]);
  const week = useMemo(
    () =>
      draftHours({
        days: data.days,
        events: data.events,
        people: data.people,
        marks: data.marks,
        adjustments: data.adjustments,
        limits,
        untimedHours: data.untimedHours,
        viewer: data.role,
        now: { date: data.today, hour: data.nowHour },
      }),
    [data, limits],
  );
  const title = weekTitle(data.days, data.today);
  // A player's page is their own week.
  const me = coach ? undefined : week.rows[0];
  const toggle = (id: string) => {
    note();
    setOpenId((cur) => (cur === id ? null : id));
  };
  const thisWeek = data.days.includes(data.today);
  const wk = thisWeek ? 'this week' : 'that week';
  const go = (date: string | null) => {
    setAim(date ?? data.today);
    startMove(() => router.replace(date ? `${PATH}?date=${date}` : PATH, { scroll: false }));
  };
  // The page turns under a week picked in the chart, and may get shorter: the chart keeps the place and the focus.
  const picked = useRef<string | null>(null);
  const pickWeek = (date: string) => {
    picked.current = date;
    go(date);
  };
  const first = data.days[0]!;
  useEffect(() => {
    if (picked.current !== first) return;
    picked.current = null;
    const el = inPage(`[data-hrs-week="${first}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }, [first]);
  const step = (days: number) => go(addDays(moving ? aim : data.days[0]!, days));
  const noRoster = coach && !data.membersError && data.people.length === 0;
  // A player's own row comes from the roster read too, so a failed one is never an empty week (CH-6286).
  const blocked = data.eventsError || data.membersError;
  const busy = refreshing || moving;
  const shown = !blocked && !noRoster;

  const kicker = [data.teamName, divisionLabel(limits.division), SEGMENT_LABEL[limits.segment]].filter(Boolean).join(' · ');
  // A week with nothing on it is within either limit.
  const unknownSeason = seasonDecides(data.settings) && week.lines.length > 0;
  const status =
    blocked || noRoster
      ? null
      : week.flagged || week.teamFlags.length
        ? coach
          ? [week.teamFlags.length > 0 && 'A team warning', week.flagged > 0 && `${plural(week.flagged, 'player')} with a warning`].filter(Boolean).join(' · ')
          : `A warning ${wk}`
        : unknownSeason // The limits may be the lower ones outside the season, so a pass isn't known (CAL-C53).
          ? `Can’t check ${wk} until ${coach ? 'your season dates are set' : 'your coach sets the season dates'}`
          : week.noTimes.length // Never an all clear the page couldn't check (PRAC-C29).
            ? `Can’t check ${wk}`
            : `No warnings ${wk}`;
  const noneTimed = week.noTimes.every((l) => l.gap === 'none');
  const gapWords =
    week.noTimes.length === 1
      ? `${week.noTimes[0]!.title} ${GAP_WORDS[week.noTimes[0]!.gap ?? 'none'].event}, so its hours aren’t counted`
      : `${week.noTimes.length} events have ${noneTimed ? 'no times' : 'times we can’t count'}, so their hours aren’t counted`;

  const stepper = (
    <div className="ch-hrs-step" role="group" aria-label="Week">
      <IconButton data-ctl="CTL-P006-106" icon={ChevronLeft} variant="secondary" label="Previous week" onClick={() => step(-7)} />
      <span className="ch-hrs-step__t ch-num" aria-live="polite">
        <Swap swapKey={title} kind="slide" dir={turn.dir} inline>
          {title}
        </Swap>
      </span>
      <IconButton data-ctl="CTL-P006-107" icon={ChevronRight} variant="secondary" label="Next week" onClick={() => step(7)} />
      {!thisWeek && (
        <Button data-ctl="CTL-P006-108" size="sm" variant="ghost" leftIcon={CalendarCheck} onClick={() => go(null)}>
          This week
        </Button>
      )}
    </div>
  );

  const exportKey = !blocked && !noRoster && week.rows.length > 0 && (
    <ExportButton data-ctl="CTL-P006-109"
      file={() => hoursCsv(week, data.teamName)}
      done={() => `Practice hours exported · ${plural(week.rows.length, 'player')}`}
      failed="Couldn’t export the practice hours"
      code="CH-6082"
      surface="calendar.hours.export"
    />
  );

  // Under a week they turn and make room with it; with no week to show they stand alone.
  const rules = (
    <Section id="ch-hrs-rules" title={`The rules ${wk} is read against`} meta={limits.source}>
      <div className="ch-hrs-counted">
        <SeasonLine settings={data.settings} week={week} />
        {limits.cites.length > 0 ? (
          <ul className="ch-hrs-cites">
            {limits.cites.map((c) => (
              <li key={c.bylaw + c.rule}>
                <span>{c.rule}</span>
                <span className="ch-hrs-cites__by ch-num">Bylaw {c.bylaw}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="ch-hrs-draft">
          {coach
            ? 'A draft from the calendar and attendance for your compliance office, which keeps the official record. Check it against what happened before anyone signs.'
            : 'A draft from the calendar and your attendance. Your coach and compliance office keep the official record.'}
        </p>
      </div>
    </Section>
  );

  return (
    <main ref={page} className={'ch-hrs' + (phone ? ' is-phone' : '')} aria-labelledby="ch-hrs-title" aria-busy={busy || undefined} data-canopy={phone ? undefined : ''}>
      {phone && (
        <PhoneTop
          title={coach ? 'Practice hours' : 'Your practice hours'}
          titleId="ch-hrs-title"
          back={{ label: 'Calendar', onBack: () => router.push(CALENDAR) }}
        />
      )}
      <header className="ch-hrs-h" data-canopy-head={phone ? undefined : 'tight'}>
        <div className="ch-hrs-h__t">
          {!phone && <BackLink data-ctl="CTL-P006-110" href={CALENDAR}>Calendar</BackLink>}
          <span className="ch-hrs-k">{kicker}</span>
          {!phone && <LargeTitle id="ch-hrs-title">{coach ? 'Practice hours' : 'Your practice hours'}</LargeTitle>}
          <p className="ch-hrs-lim ch-num">
            <span>{limitsLine(limits)}</span>
            <span className="ch-hrs-lim__src">
              {/* L-070: one plain sentence first, then where the limits come from. */}
              {limits.segmentAssumed ? `No season dates set, so every week counts as in season. ${sourceLine(data).replace(/^From /, 'Limits from ')}.` : sourceLine(data)}
            </span>
          </p>
        </div>
        {shown && <LeadFigure week={week} coach={coach} today={data.today} limitKnown={!unknownSeason} onOpen={openPlayer} />}
        <div className="ch-hrs-tools">
          {stepper}
          <span className="ch-hrs-tools__act">
            {canSave && (
              <Button data-ctl="CTL-P006-111" variant="secondary" leftIcon={SlidersHorizontal} onClick={() => setLimitsOpen(true)}>
                Limits
              </Button>
            )}
            {exportKey}
          </span>
        </div>
      </header>

      {status && (
        <div className={'ch-hrs-status' + (week.flagged || week.teamFlags.length || week.noTimes.length || unknownSeason ? ' is-warn' : '')} role="status" data-ch-code="CH-6881">
          <Swap swapKey={status} glideAfter=".ch-hrs-status">
            {status}
          </Swap>
        </div>
      )}

      {coach && data.storeMissing && (
        <div className="ch-hrs-note" role="note" data-ch-code="CH-6283">
          <b>Your own limits and changes can’t be saved yet</b>
          <span>
            This week is read against{' '}
            {sourceLine(data)
              .replace(/^From /, '')
              .replace(/^Your /, 'your ')}
            . Saving your limits and changing how an event counts arrive with the next update.
          </span>
        </div>
      )}

      {coach && data.settingsError && !data.storeMissing && (
        <InlineNotice
          code="CH-6285"
          title="Your saved limits didn’t load"
          body="This week is read against the defaults until they do. Limits and changes can’t be saved yet, so nothing you saved is replaced."
          onRetry={refresh}
          retrying={refreshing}
        />
      )}

      {data.eventsError ? (
        <InlineNotice
          code="CH-6280"
          title="The week’s events didn’t load"
          body="No hours are shown until they do. Nothing was changed."
          onRetry={refresh}
          retrying={refreshing}
        />
      ) : coach && data.membersError ? (
        <InlineNotice
          code="CH-6282"
          title="The roster didn’t load"
          body="Hours are drafted for each player, so none are shown until it does."
          onRetry={refresh}
          retrying={refreshing}
        />
      ) : data.membersError ? (
        <InlineNotice
          code="CH-6286"
          title="Your hours didn’t load"
          body="Your week isn’t shown until they do. Nothing was changed."
          onRetry={refresh}
          retrying={refreshing}
        />
      ) : noRoster ? (
        <div className="ch-br-empty">
          <EmptyState
            size="page"
            code="CH-6380"
            icon={Users}
            title="No players on the team yet"
            body="Each player’s practice hours show here once they join the roster."
            // #2922: the one way on from an empty roster is to invite, on Roster's invite sheet (it reads `?invite=1`).
            action={
              <Button data-ctl="CTL-P006-182" variant="primary" leftIcon={UserPlus} href="/golf/dashboard/roster?invite=1">
                Invite players
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {data.partial && (
            <InlineNotice
              code="CH-6281"
              title="Attendance didn’t load"
              body="This week is drafted from invitations alone, so a player marked absent may still be counted. Try again."
              onRetry={refresh}
              retrying={refreshing}
            />
          )}
          {/* A step to another week turns the page the way it went. Within a week, an answered question or a cleared
              warning leaves in place and the week moves up into its room. */}
          <Swap swapKey={data.days[0]!} kind="slide" dir={turn.dir} className="ch-hrs-turn">
            <div className="ch-hrs-body" data-hrs-body="">
              <ListPresence>
                {canSave && unknownSeason && (
                  <PresenceRow as="div" key="season" className="ch-hrs-q">
                    <SeasonAsk send={team.send} idea={data.seasonIdea} onSet={() => setLimitsOpen(true)} onSaved={refresh} />
                  </PresenceRow>
                )}
                {week.teamFlags.map((f) => (
                  <PresenceRow as="div" key={f.kind} className="ch-hrs-note is-warn" role="note" data-ch-code="CH-6383">
                    <b>{f.text}</b>
                    <span>
                      Division III asks for one day a week with nobody on the team at a countable activity. Players off on different days don’t meet it.
                      {f.bylaw && <span className="ch-num"> Bylaw {f.bylaw}</span>}
                    </span>
                  </PresenceRow>
                ))}
                {week.noTimes.length > 0 && (
                  <PresenceRow as="div" key="untimed" className="ch-hrs-note is-warn ch-hrs-q" role="note" data-ch-code="CH-6381">
                    <b>{gapWords}</b>
                    <span>
                      {canSave
                        ? `Figures marked + leave those hours out. ${noneTimed ? 'Add times on' : 'Fix the times on'} the calendar, set hours for one event with Change, or count each as a standard. You can change it in Limits.`
                        : `Figures marked + leave those hours out until times are ${noneTimed ? 'added' : 'fixed'}.`}
                    </span>
                    {canSave && data.untimedHours == null && (
                      <UntimedAsk settings={team.settings} send={team.send} typed={standard} onType={setStandard} usual={usualPractice(data.events)} count={week.noTimes.length} onSaved={refresh} />
                    )}
                  </PresenceRow>
                )}

                <PresenceRow as="div" key="board">
                  <SectionBoundary surface="calendar.hours.board" label="The week at a glance" code="CH-6284">
                    <div className={'ch-hrs-board' + (week.lines.length ? '' : ' is-bare')}>
                      {week.lines.length > 0 && (
                        <DayByDay week={week} coach={coach} today={data.today} onDay={openDay} head={me && <WeekFigure key={data.days[0]} r={me} limits={limits} weekOf={data.days[0]!} />}>
                          {me && <Flags key={data.days[0]} flags={me.flags} />}
                        </DayByDay>
                      )}
                      {week.lines.length > 0 && week.rows.length > 0 && <DaysOff week={week} coach={coach} today={data.today} limitKnown={!unknownSeason} onOpen={openPlayer} />}
                      {!data.partial && data.weeks !== undefined && (
                        <WeekByWeek weeks={data.weeks} shown={data.days[0]!} today={data.today} coach={coach} limitKnown={!seasonDecides(data.settings)} onWeek={pickWeek} onRetry={refresh} retrying={refreshing} />
                      )}
                    </div>
                  </SectionBoundary>
                </PresenceRow>

                {coach && (
                  <PresenceRow as="div" key="week">
                    <SectionBoundary surface="calendar.hours.week" label="The week" code="CH-6284">
                      {phone ? (
                        <HoursList week={week} openId={openId} onToggle={toggle} when={wk} />
                      ) : (
                        <HoursTable week={week} title={title} today={data.today} openId={openId} onToggle={toggle} when={wk} />
                      )}
                    </SectionBoundary>
                  </PresenceRow>
                )}

                <PresenceRow as="div" key="counted">
                  <Section id="ch-hrs-ev" title="What counted" meta={week.lines.length ? `Every event on the calendar ${wk}` : undefined}>
                    {week.lines.length === 0 ? (
                      <div className="ch-br-empty">
                        <EmptyState
                          kind="first-run"
                          code="CH-6382"
                          compact
                          icon={Clock}
                          title={thisWeek ? EMPTY_COPY.noEvents('this week') : 'No events that week'}
                          body={
                            coach
                              ? 'Practices, qualifiers, tournaments and meetings you add show here with their hours.'
                              : 'Events your coach invites you to will show up here with their hours.'
                          }
                        />
                      </div>
                    ) : (
                      <div className="ch-hrs-counted">
                        <MadeOf week={week} coach={coach} />
                        <EventLines week={week} coach={coach} onChange={canSave ? setChanging : null} />
                      </div>
                    )}
                  </Section>
                </PresenceRow>

                <PresenceRow as="div" key="rules">
                  {rules}
                </PresenceRow>
              </ListPresence>
            </div>
          </Swap>
        </>
      )}

      {!shown && rules}

      {canSave && (
        <Fragment>
          <LimitsSheet
            open={limitsOpen}
            onClose={() => setLimitsOpen(false)}
            send={team.send}
            settings={team.settings}
            untimedHours={team.untimedHours}
            today={data.today}
            onSaved={refresh}
          />
          <AdjustSheet line={changing} onClose={() => setChanging(null)} teamId={data.teamId} onSaved={refresh} />
        </Fragment>
      )}
    </main>
  );
}
