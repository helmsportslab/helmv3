'use client';

import { CalendarDays, ChevronRight, GraduationCap, Repeat, Trophy, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Avatar } from '../../ui/Avatar';
import { BrassSeat } from '../../ui/Brass';
import { haptic } from '../../lib/haptics';
import { Icon } from '../../ui/Icon';
import { useChClock } from '../../lib/use-clock';
import { clockAxisLabel } from '../../lib/clock-format';
import { plural, pluralWord } from '../../lib/plural';
import { noScheduleOn, type ChClassTerms } from './free-check';
import type { ChInsp, InspCtx } from './inspector';
import { addDays, dayNum, dowOf, fmtHour, monthName, rangeLabel, TYPE_LABEL, type ChCalEvent } from './model';
import { clearToCome, dayAround, gapWords, howSoon, lengthWords, loadWords, missedClasses, otherSteps, roundsOf, seriesNext, type HowSoon, type LoadDay } from './panel-model';
import type { ChNow } from './views';
import type { TripAway } from './extras';

/*
 * The event panel's own widgets (1 Jan 2027, "more brass ... more widgets and detail"). Each answers one question about
 * this event from the days the calendar has already read (`panel-model`), and says nothing where those days can't.
 * Brass marks this event and the moment: never good or bad, never an action.
 */

/** One widget: its seat, its name, its context at the end, then what it shows. */
export function Part({ icon, title, meta, children }: { icon: LucideIcon; title: string; meta?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="ch-in__sec ch-pw" aria-labelledby={id}>
      <div className="ch-pw__h">
        <BrassSeat icon={icon} />
        <h3 id={id}>{title}</h3>
        {meta != null && <span className="ch-pw__meta ch-num">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

/** How soon, on the green plate: the figure in brass, and while it is on, a line of how much has gone. */
export function Soon({ e, now, beside }: { e: Parameters<typeof howSoon>[0]; now: ChNow; /** What matters with it until it starts; otherwise how long it runs. */ beside?: string | null }) {
  const s: HowSoon | null = howSoon(e, now);
  if (!s) return null;
  const rest = s.rest ?? beside ?? (!e.allDay && !e.noEnd && !e.span && e.start != null && e.end != null ? `${lengthWords(e.end - e.start)} long` : null);
  return (
    <div className="ch-pw-soon">
      <p>
        <b className="ch-num">{s.lead}</b>
        {rest && <span className="ch-num">{rest}</span>}
      </p>
      {s.part != null && (
        <span className="ch-pw-soon__line" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, s.part))})` }} />
        </span>
      )}
    </div>
  );
}

const shortDay = (date: string) => `${dowOf(date)}, ${monthName(date).slice(0, 3)} ${dayNum(date)}`;

/** A day on one line, with this event (or the time being chosen) in brass and the hour it is now. */
export function DayLine({ from, to, blocks, now }: { from: number; to: number; blocks: ReadonlyArray<{ id: string; start: number; end: number; kind: string }>; now?: number | null }) {
  const clock = useChClock();
  const pct = (h: number) => ((Math.min(to, Math.max(from, h)) - from) / (to - from)) * 100;
  const step = to - from > 14 ? 4 : 3;
  const ticks: number[] = [];
  for (let h = Math.ceil(from / step) * step; h <= to; h += step) ticks.push(h);
  return (
    <div className="ch-pw-day" aria-hidden="true">
      <div className="ch-pw-day__bar">
        {ticks.map((h) => (h > from && h < to ? <i key={h} className="ch-pw-day__tick" style={{ left: `${pct(h)}%` }} /> : null))}
        {[...blocks].sort((a, b) => Number(a.kind === 'this') - Number(b.kind === 'this')).map((b, i) => (
          <span key={`${b.id}${i}`} className={`ch-pw-day__b is-${b.kind}`} style={{ left: `${pct(b.start)}%`, width: `${Math.max(0, pct(b.end) - pct(b.start))}%` }} />
        ))}
        {/* Where this one and another share the hour, said again by the row under it. */}
        {blocks.filter((b) => b.kind !== 'this').flatMap((b, i) => blocks.filter((t) => t.kind === 'this' && t.start < b.end && b.start < t.end).map((t) => {
          const [s, n] = [Math.max(t.start, b.start), Math.min(t.end, b.end)];
          return <span key={`x${b.id}${i}`} className="ch-pw-day__b is-clash" style={{ left: `${pct(s)}%`, width: `${pct(n) - pct(s)}%` }} />;
        }))}
        {now != null && now > from && now < to && <i className="ch-pw-day__now" style={{ left: `${pct(now)}%` }} />}
      </div>
      <div className="ch-pw-day__axis ch-num">
        {ticks.map((h) => (
          <span key={h} data-end={h === from ? 'from' : h === to ? 'to' : undefined} style={{ left: `${pct(h)}%` }}>
            {clockAxisLabel(h, clock)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The day this event sits in, and the way to what comes before and after it. */
export function AroundIt({ e, ctx }: { e: ChCalEvent; ctx: InspCtx }) {
  const clock = useChClock();
  const d = dayAround(ctx.events, e, ctx.role);
  if (!d) return null;
  // A coach's day with nothing else in it has nothing to show; a player is told that theirs is clear.
  if (ctx.role === 'coach' && d.blocks.length === 1 && !d.allDay.length) return null;
  const today = e.date === ctx.now.date;
  // Classes that didn't load are said, never read as a free day.
  const missing = ctx.role === 'player' && ctx.classTerms === null;
  const row = (word: string, n: NonNullable<typeof d.before>, ctl: string) => (
    <button key={word + n.e.id} data-ctl={ctl} type="button" className="ch-pw-row" onClick={() => ctx.go({ kind: 'event', id: n.e.id, date: n.e.date })}>
      <span className="ch-pw-row__k">{word}</span>
      <span className="ch-pw-row__m">
        <b>{n.e.title}</b>
        <span className="ch-num">
          <span>{n.e.allDay || n.e.start == null ? TYPE_LABEL[n.e.type] : rangeLabel(n.e, clock)}</span>
          {gapWords(n.gap) && <> <span>· {gapWords(n.gap)}</span></>}
        </span>
      </span>
      <Icon icon={ChevronRight} size={14} />
    </button>
  );
  const whose = e.type === 'class' && ctx.role === 'coach' ? (ctx.people.get(e.owner ?? '')?.name.split(' ')[0] ?? null) : null;
  const title = whose ? `${whose}’s day` : ctx.role === 'player' ? 'Your day' : 'The day around it';
  return (
    <Part icon={CalendarDays} title={title} meta={shortDay(e.date)}>
      {d.blocks.length > 1 && <DayLine {...d} now={today ? ctx.now.hour : null} />}
      {d.before || d.after || d.allDay.length ? (
        <div className="ch-pw-rows">
          {d.allDay.map((x) => row('All day', { e: x, gap: NaN }, 'CTL-P006-267'))}
          {d.before && row('Before', d.before, 'CTL-P006-260')}
          {d.after && row('After', d.after, 'CTL-P006-261')}
        </div>
      ) : (
        <p className="ch-in__quiet">{missing ? 'No other event of yours that day.' : 'Nothing else of yours that day.'}</p>
      )}
      {missing && <p className="ch-in__quiet">Your classes didn’t load, so they aren’t shown here.</p>}
    </Part>
  );
}

const some = (names: string[]) => (names.length <= 3 ? new Intl.ListFormat('en-US').format(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);

/** Coach: how many on the list have nothing else then, and what holds the rest. Classes that didn't load are said, never read as free. */
export function ClearToCome({ e, ctx, terms, nameOf, told }: { e: ChCalEvent; ctx: InspCtx; terms: ChClassTerms | null; nameOf: (id: string) => string; /** The overlap above already names who is busy. */ told: boolean }) {
  const c = clearToCome({ events: ctx.events, e, people: ctx.people, terms });
  // Nobody's day is known, or it has been: a count of no one would say something false.
  const known = c ? c.of - c.unknown.length : 0;
  if (!c || !known || !howSoon(e, ctx.now)) return null;
  // Who isn't known is counted apart, so a short count never reads as a busy team.
  const held = [c.busy.length && `${c.busy.length} busy`, c.away.length && `${c.away.length} away`, c.unknown.length && `${c.unknown.length} not known`].filter(Boolean);
  const lines = [
    ...(c.busy.length && !told ? [`${some(c.busy.map(nameOf))}: busy then`] : []),
    ...[...new Set(c.away.map((a) => a.title))].map((t) => `${some(c.away.filter((a) => a.title === t).map((a) => nameOf(a.id)))}: ${t}`),
    ...(c.unknown.length ? [`${some(c.unknown.map(nameOf))}: no class schedule saved`] : []),
    ...(c.out.length ? [`${some(c.out.map(nameOf))}: marked out on the roster`] : []),
    ...(c.trips.length ? [`${some(c.trips)}: who travels isn’t saved, so it wasn’t checked`] : []),
    ...(terms ? [] : ['Class schedules didn’t load, so only team events were checked.']),
  ];
  return (
    <div className="ch-pw-free">
      <p className="ch-pw-fig">
        <b className="ch-num">{terms ? `${c.clear} free then` : `${c.clear} with no other team event then`}</b> {held.length > 0 && <span className="ch-num">{held.join(' · ')}</span>}
      </p>
      {lines.length > 0 && (
        <ul className="ch-pw-lines">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A figure with its share of the whole under it, in one bar. The words beside it carry the meaning; the bar only draws it. */
export function Share({ figure, word, parts }: { figure: string; word: string; parts: ReadonlyArray<{ n: number; kind: 'yes' | 'late' | 'clash' | 'open' }> }) {
  return (
    <div className="ch-pw-share">
      <p>
        <b className="ch-num">{figure}</b> <span>{word}</span>
      </p>
      <ShareBar parts={parts} />
    </div>
  );
}

/** The bar on its own, under figures that are already there. Nothing answered yet draws none: an empty bar reads as a control. */
export function ShareBar({ parts }: { parts: ReadonlyArray<{ n: number; kind: 'yes' | 'late' | 'clash' | 'open' }> }) {
  if (!parts.some((p) => p.n && p.kind !== 'open')) return null;
  return (
    <span className="ch-pw-share__bar" aria-hidden="true">
      {parts.map((p) => (
        <i key={p.kind} className={`is-${p.kind}`} style={{ flexGrow: p.n }} data-none={p.n ? undefined : ''} />
      ))}
    </span>
  );
}

/** The classes under a tournament, a trip or any event of whole days: who misses how many. A player reads their own. */
export function ClassesUnder({ e, ctx, nameOf, away = null }: { e: ChCalEvent; ctx: InspCtx; nameOf: (id: string) => string; /** A linked trip's days, which reach past the event's own. */ away?: TripAway | null }) {
  const coach = ctx.role === 'coach';
  // The classes didn't load: unknown is not none.
  if (coach && ctx.classTerms === null) return null;
  if (e.type === 'class' || e.type === 'busy' || e.notInvited) return null;
  // A trip saves no travellers: the whole roster as it is today, never a player who has left.
  const who = e.trip && coach ? [...ctx.people.keys()] : coach ? e.people : ctx.viewerPlayerId ? [ctx.viewerPlayerId] : [];
  const m = !who.length ? null : missedClasses(ctx.events, e, who, ctx.range, away);
  if (!m || !m.total) return null;
  const unsaved = coach ? who.filter((p) => noScheduleOn((ctx.classTerms ?? {})[p], e.date)).length : 0;
  const names = (cs: ChCalEvent[]) => cs.map((c) => `${dowOf(c.date)} ${dayNum(c.date)}, ${c.title}`).join(' · ');
  return (
    <Part icon={GraduationCap} title={coach ? 'Classes under it' : 'Classes you’d miss'} meta={coach ? plural(m.rows.length, 'player') : undefined}>
      <p className="ch-pw-fig">
        <b className="ch-num">{m.total}</b> <span>{e.trip && coach ? `${pluralWord(m.total, 'class', 'classes')} if the whole team travels` : `${pluralWord(m.total, 'class', 'classes')} ${away ? 'while the team is away' : e.span || e.trip?.dates ? 'on these days' : 'on this day'}`}</span>
      </p>
      <ul className="ch-pw-who">
        {m.rows.map((r) => (
          <li key={r.id}>
            {coach && <Avatar name={ctx.people.get(r.id)?.name ?? nameOf(r.id)} size="xs" />}
            <span>
              {coach && <b>{nameOf(r.id)}</b>}
              <span>{names(r.classes)}</span>
            </span>
            {coach && <em className="ch-num">{r.classes.length}</em>}
          </li>
        ))}
      </ul>
      {unsaved > 0 && <p className="ch-in__quiet">{`${plural(unsaved, 'player')} with no class schedule saved ${unsaved === 1 ? 'isn’t' : 'aren’t'} counted.`}</p>}
    </Part>
  );
}

/** Dates as keys in a row: this one in brass, the others open theirs. */
function Dates({ items, ctl, go }: { items: Array<{ id: string; date: string; top: string; label: string; here?: boolean; off?: boolean }>; ctl: string; go: (i: ChInsp) => void }) {
  return (
    <div className="ch-pw-dates">
      {items.map((d) =>
        d.here ? (
          <span key={d.id + d.date} className="ch-pw-date ch-br-chosen" aria-current="true">
            <small>{d.top}</small>
            <b className="ch-num">{dayNum(d.date)}</b>
            <span className="ch-sr-only">{d.label}, this one</span>
          </span>
        ) : (
          <button key={d.id + d.date} data-ctl={ctl} type="button" className={'ch-pw-date' + (d.off ? ' is-off' : '')} aria-label={`${d.top} ${dayNum(d.date)}, ${d.label}`} onClick={() => go({ kind: 'event', id: d.id, date: d.date })}>
            <small>{d.top}</small>
            <b className="ch-num">{dayNum(d.date)}</b>
          </button>
        ),
      )}
    </div>
  );
}

export function Rounds({ e, ctx }: { e: ChCalEvent; ctx: InspCtx }) {
  const clock = useChClock();
  const rounds = roundsOf(ctx.events, e);
  if (!rounds.length) return null;
  return (
    <Part icon={Trophy} title="The rounds" meta={`Round ${e.round!.roundNo} of ${e.round!.roundsCount}`}>
      <Dates
        ctl="CTL-P006-262"
        go={ctx.go}
        items={rounds.map((r) => ({ id: r.id, date: r.date, top: `R${r.round!.roundNo} ${dowOf(r.date)}`, here: r.id === e.id, off: r.cancelled, label: [monthName(r.date), r.cancelled ? 'cancelled' : rangeLabel(r, clock)].join(', ') }))}
      />
    </Part>
  );
}

export function Series({ e, ctx }: { e: ChCalEvent; ctx: InspCtx }) {
  const clock = useChClock();
  const next = seriesNext(ctx.events, e, ctx.now.date);
  if (!next.length) return null;
  return (
    <Part icon={Repeat} title="Coming up again">
      <Dates ctl="CTL-P006-263" go={ctx.go} items={[e, ...next].map((x) => ({ id: x.id, date: x.date, top: dowOf(x.date), here: x === e, off: x.cancelled, label: [monthName(x.date), x.cancelled ? 'cancelled' : rangeLabel(x, clock)].join(', ') }))} />
    </Part>
  );
}

/** Coach: what else Recruiting has dated in the two weeks from this step. */
export function OtherSteps({ e, events, range, go }: { e: ChCalEvent; events: ChCalEvent[]; range: { from: string; to: string }; go: (i: ChInsp) => void }) {
  const rows = otherSteps(events, e);
  // Days past what was read: "no other" would be a guess.
  if (!rows.length && addDays(e.date, 14) > range.to) return null;
  return (
    <Part icon={CalendarDays} title="Other next steps" meta="Two weeks">
      {rows.length ? (
        <div className="ch-pw-rows">
          {rows.map((x) => (
            <button key={x.id} data-ctl="CTL-P006-264" type="button" className="ch-pw-row" onClick={() => go({ kind: 'event', id: x.id, date: x.date })}>
              <span className="ch-pw-row__k ch-num">
                {dowOf(x.date)} {dayNum(x.date)}
              </span>
              <span className="ch-pw-row__m">
                <b>{x.prospect!.name}</b>
                <span>{x.prospect!.step}</span>
              </span>
              <Icon icon={ChevronRight} size={14} />
            </button>
          ))}
        </div>
      ) : (
        <p className="ch-in__quiet">No other prospect has a dated step then.</p>
      )}
    </Part>
  );
}

/**
 * Seven days and what each already holds: a mark for each event, one shape a kind of day, the chosen day in brass. With
 * `onPick` a day is a key (the forms' date); without, it is read (Copy a week). `landing` adds what is about to land there.
 */
export function WeekLoad({ days, chosen, onPick, landing, label }: { days: LoadDay[]; chosen?: string | null; onPick?: (date: string) => void; landing?: ReadonlyMap<string, number>; label: string }) {
  const clock = useChClock();
  const cell = (d: LoadDay) => {
    const more = landing?.get(d.date) ?? 0;
    // Three marks, or two and how many more: as wide as the narrowest column.
    const shown = d.events.length > 3 ? 2 : d.events.length;
    return (
      <>
        <small>{dowOf(d.date)}</small>
        <b className="ch-num">{dayNum(d.date)}</b>
        <span className="ch-pw-load__m" aria-hidden="true">
          {d.events.slice(0, shown).map((x) => (
            <i key={x.id + x.date} className={x.type === 'busy' ? 'is-busy' : undefined} />
          ))}
          {d.events.length > 3 && <em className="ch-num">+{d.events.length - 2}</em>}
          {Array.from({ length: Math.min(3, more) }, (_, i) => (
            <i key={`l${i}`} className="is-landing" />
          ))}
        </span>
      </>
    );
  };
  const said = (d: LoadDay) => {
    const more = landing?.get(d.date) ?? 0;
    return [`${dowOf(d.date)} ${dayNum(d.date)}`, loadWords(d), ...(onPick ? d.events.slice(0, 3).map((x) => `${x.title} ${x.allDay || x.start == null ? 'all day' : fmtHour(x.start, true, clock)}`) : []), ...(more ? [`${plural(more, 'copy', 'copies')} landing`] : [])].join(', ');
  };
  return (
    <div className="ch-pw-load" role="group" aria-label={label}>
      {days.map((d) =>
        onPick ? (
          <button key={d.date} data-ctl="CTL-P006-265" type="button" className={'ch-pw-load__d' + (d.date === chosen ? ' ch-br-chosen' : '')} aria-pressed={d.date === chosen} aria-label={said(d)} onClick={() => onPick(d.date)}>
            {cell(d)}
          </button>
        ) : (
          <span key={d.date} className="ch-pw-load__d" role="img" aria-label={said(d)}>
            {cell(d)}
          </span>
        ),
      )}
    </div>
  );
}

/** Times as keys, the chosen one in brass: New event's open times and the overlap's. */
export function TimeKeys({ times, chosen, onPick }: { times: ReadonlyArray<[number, number]>; chosen: [number, number] | null; onPick: (t: [number, number], i: number) => void }) {
  const clock = useChClock();
  return (
    <div className="ch-pw-open__t" role="group" aria-label="Open times">
      {times.map((t, i) => {
        const on = !!chosen && t[0] === chosen[0] && t[1] === chosen[1];
        return (
          <button key={t[0]} type="button" data-ctl="CTL-P006-266" className={'ch-pw-open__b ch-num' + (on ? ' ch-br-chosen' : '')} aria-pressed={on} onClick={() => (haptic('select'), onPick(t, i))}>
            {rangeLabel({ allDay: false, start: t[0], end: t[1] }, clock)}
          </button>
        );
      })}
    </div>
  );
}
