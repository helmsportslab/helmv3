'use client';

import { ArrowRight, BookOpen, CalendarCheck, ChevronRight, Lock, MailQuestion, TriangleAlert } from 'lucide-react';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { haptic } from '../../lib/haptics';
import { pluralWord } from '../../lib/plural';
import { useChClock } from '../../lib/use-clock';
import { useChMotionMode } from '../../lib/reduced-motion';
import { COACH_WHO, addDays, dayNum, dowOf, fmtHour, rangeLabel, startLabel, type ChCalEvent, type ChDaylight } from './model';
import { Fact, attentionOf, clashOn, find, playerOverlapWith, useNames, type InspCtx } from './inspector';
import { MyNext, MyTasks } from './my-tasks';
import { RowFlow } from './flight';
import { nextEvent, untilWords } from './week-figures';
import { Accepted, DayLine, OpenTimes, RoadTo, WeekHours } from './week-widgets';

export interface SummaryCtx extends InspCtx {
  /** A day's light at the team's course. */
  light?: (date: string) => ChDaylight;
  /** The day on show: its week is the one whose hours are drawn. */
  on?: string;
  onDay?: (date: string) => void;
  /** The green head already says today's light (Week). */
  brief?: boolean;
  /** Trips, busy time or the roster didn't load: no time can be called open for everyone. */
  freeUnknown?: boolean;
  /** Coach: New event, opened on this day and time. */
  onNew?: (date: string, win: [number, number]) => void;
}

/* Nothing selected: today, what needs attention, where the data comes from. */
export function Summary({ ctx }: { ctx: SummaryCtx }) {
  const { now, events, role } = ctx;
  const clock = useChClock();
  const onOpen = (id: string, date: string) => ctx.go({ kind: 'event', id, date });
  // A player's day is the events they are part of: one whose list leaves them out is on the grid, not on their plate.
  const team = events.filter((e) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited);
  const byStart = (a: ChCalEvent, b: ChCalEvent) => (a.start ?? -1) - (b.start ?? -1);
  const today = team.filter((e) => e.date === now.date).sort(byStart);
  // #2855: the next event is looked for across the loaded range, not only today, so an empty or finished day still
  // says what is next.
  const next = nextEvent(events, now);
  // What a player declined isn't time of theirs.
  const own = role === 'player' ? events.filter((e) => e.rsvp[ctx.viewerPlayerId ?? ''] !== 'declined') : events;
  // In Week the head already names the next event, so the plate goes on with the two after it.
  const then = ctx.brief && next ? team.filter((e) => e !== next && (!e.span || e.date === e.span.from) && (e.date > next.date || (e.date === next.date && (e.start ?? 0) >= (next.start ?? 0)))).sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b)).slice(0, 2) : [];
  const nextToday = next?.date === now.date;
  // Today is not done while an event is still running or the day holds an all-day event: only once every timed event
  // has ended does the plate say "Done for today".
  const todayOn = nextToday || today.some((e) => e.allDay || (e.end ?? e.start ?? 0) > now.hour);
  const until = untilWords(now.hour, next?.start ?? now.hour);
  const nextDay = next && !nextToday ? (next.date === addDays(now.date, 1) ? 'Tomorrow' : `${dowOf(next.date)} ${dayNum(next.date)}`) : '';
  const nextAt = next ? (next.allDay ? 'All day' : startLabel(next, true, clock)) : '';
  const light = !ctx.brief && ctx.range.from <= now.date && ctx.range.to >= now.date ? ctx.light?.(now.date) : undefined;
  const title =
    today.length === 0 ? (
      <span data-ch-code="CH-6302">{next ? 'Nothing today' : 'Nothing scheduled'}</span>
    ) : todayOn ? (
      `${today.length} team ${pluralWord(today.length, 'event')} today`
    ) : (
      <>
        Done for today
        <span className="ch-sr-only"> · </span>
        <span className="ch-cw-count">
          {today.length} team {pluralWord(today.length, 'event')}
        </span>
      </>
    );
  // Who has classes saved is the roster's to say; the days loaded only say whether any fall in them (CAL-C48).
  const shownOwners = new Set(events.filter((e) => e.type === 'class' && e.owner).map((e) => e.owner!));
  // A player's next event and "nothing to accept" are said only of days that were read, as the iPhone's head does.
  const readTo = (days: number) => ctx.range.from <= now.date && ctx.range.to >= addDays(now.date, days);
  const classOwners = new Set([...Object.keys(ctx.classTerms ?? {}), ...shownOwners]).size;

  return (
    <div className="ch-in ch-in--sum">
      {role === 'player' ? (
        <>
          {/* Approved design (Calendar, 2026-12-30): a player's panel is theirs. Their next event, then what needs them. */}
          {/* With the replies not loaded, whether they have accepted isn't known, so the card doesn't ask. */}
          {readTo(0) && <MyNext events={events} now={now} viewerId={ctx.rsvpError ? null : ctx.viewerPlayerId} onOpen={onOpen} onRefresh={ctx.refresh} sure={readTo(28)} />}
          {/* The replies that didn't load say so, over the overlaps, which are still known and still counted by the week's button. */}
          {ctx.rsvpError ? (
            <NeedsAttention ctx={ctx} />
          ) : (
            <div data-ch-attention="">
              <MyTasks events={events} overlaps={ctx.overlaps} now={now} viewerId={ctx.viewerPlayerId} onOpen={onOpen} onRefresh={ctx.refresh} covered={ctx.covered} days={7} quiet={readTo(6) ? 'Nothing to accept in the next 7 days.' : undefined} />
            </div>
          )}
        </>
      ) : (
        <>
          {/* Owner, 2026-10-08: the day is a lit green plate at the head of the panel, not ink on parchment. */}
          <div className="ch-in__today">
            <div className="ch-in__kick">
              <span>
                Today · {dowOf(now.date)} {dayNum(now.date)}
              </span>
              <span className="ch-num">{fmtHour(now.hour, true, clock)}</span>
            </div>
            <h2 className="ch-in__title">
            {title}
          </h2>
          {next && (
            <button data-ctl="CTL-P006-117"
              type="button"
              className="ch-in__next"
              onClick={() => {
                haptic('select');
                ctx.go({ kind: 'event', id: next.id, date: next.date });
              }}
            >
              <span className="ch-in__at">{nextToday ? nextAt : nextDay}</span>
              <span style={{ minWidth: 0 }}>
                <span className="ch-in__na">{next.title}</span>
                <span className="ch-in__nb">
                  {next.location && (
                    <>
                      <span>{next.location}</span>{' '}
                    </>
                  )}
                  <span className="ch-in__nw">
                    {next.location && <span className="ch-in__sep">· </span>}
                    {nextToday ? until : nextAt}
                  </span>
                </span>
              </span>
              <Icon icon={ArrowRight} size={15} />
            </button>
          )}
            {then.length > 0 && (
              <ul className="ch-cw-then" aria-label="After that">
                {then.map((e) => (
                  <li key={`${e.id}${e.date}`}>
                    <button data-ctl="CTL-P006-246" type="button" onClick={() => (haptic('select'), onOpen(e.id, e.date))}>
                      <span className="ch-num">
                        {dowOf(e.date)} {dayNum(e.date)}
                      </span>
                      <b>{e.title}</b>
                      <span className="ch-num">{e.allDay ? 'All day' : startLabel(e, true, clock)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {light && <DayLine light={light} events={today} now={now} />}
          </div>

          <NeedsAttention ctx={ctx} />
        </>
      )}

      <div className="ch-cw-row" data-of={role}>
        {ctx.on && ctx.onDay && <WeekHours events={own} date={ctx.on} chosen={!ctx.brief} now={now} range={ctx.range} mine={role === 'player'} onDay={ctx.onDay} />}
        <RoadTo events={own} now={now} range={ctx.range} onOpen={onOpen} />
        {role === 'coach' && ctx.onNew && !ctx.freeUnknown ? (
          <OpenTimes events={events} people={ctx.people} terms={ctx.classTerms === undefined ? {} : ctx.classTerms} now={now} range={ctx.range} light={ctx.light} onNew={ctx.onNew} />
        ) : (
          light && (
            <section className="ch-cw" aria-label="Today’s light">
              <div className="ch-cw__head">
                <h3>Today’s light</h3>
                <span>
                  {dowOf(now.date)} {dayNum(now.date)}
                </span>
              </div>
              <DayLine light={light} events={today} now={now} paper />
            </section>
          )
        )}
      </div>

      <div className="ch-in__sec ch-in__src">
        <div className="ch-in__sechead">
          <b>Sources</b>
          <span className="ch-num">Checked {fmtHour(ctx.loadedHour, true, clock)}</span>
        </div>
        <div className="ch-in__facts">
          <Fact icon={CalendarCheck} tone="team">Team events from Helm</Fact>
          {role === 'coach' ? (
            <>
              <Fact icon={BookOpen} tone="class">
                {/* W45: "for 0 players" read as broken; with none yet the line says so plainly. */}
                {ctx.classTerms === null ? 'Class schedules didn’t load' : !classOwners ? 'No class schedules added yet' : shownOwners.size ? `Class schedules for ${classOwners} ${pluralWord(classOwners, 'player')}` : 'No classes this week'}
              </Fact>
              <Fact icon={Lock} tone="own">Your busy time · only you see it</Fact>
            </>
          ) : (
            <Fact icon={Lock} tone="class">Your classes · only you and your coaches see them</Fact>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * What needs attention in the next 7 days (the Summary's list): a coach's overlaps and replies still pending, a player's
 * own clashes and owed replies. The desk's Summary shows the first three replies; CAL-1's phone sheet shows them all.
 */
export function NeedsAttention({ ctx, limit = 3 }: { ctx: InspCtx; limit?: number }) {
  const { events, people, role } = ctx;
  const clock = useChClock();
  const nameOf = useNames(people);
  const { pendingRows, weekOverlaps, heading } = attentionOf(ctx);
  const motion = useChMotionMode();
  // The day an overlap happens: a run of days has one entry a day, all with one id, and its first is often not it.
  const clashOf = (o: InspCtx['overlaps'][number]) => clashOn(events, o, ctx.now)?.e ?? find(events, o.eventId)!;
  return (
    <div className="ch-in__sec" data-ch-attention="">
      <div className="ch-in__sechead">
        <b>{heading}</b>
        <span>Next 7 days</span>
      </div>
      {ctx.rsvpError && (
        <InlineNotice code="CH-6204" title="Replies didn’t load." body="Pending replies aren’t counted until they do." onRetry={ctx.refresh} covered={ctx.covered} />
      )}
      {weekOverlaps.length + pendingRows.length === 0 && !ctx.rsvpError ? (
        <p className="ch-in__quiet" data-ch-code="CH-6306">
          {role === 'coach' ? 'No overlaps, and nothing waiting to be accepted.' : 'No overlaps, and nothing waiting for your reply.'}
        </p>
      ) : (
        <div>
          {role === 'coach' &&
            weekOverlaps.map((o) => {
              const e = clashOf(o);
              return (
                <button data-ctl="CTL-P006-118" key={o.id} type="button" className="ch-in__need" onClick={() => ctx.go({ kind: 'overlap', id: o.id })}>
                  <span className="ch-in__ic">
                    <Icon icon={TriangleAlert} size={14} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <b>{e.title}</b>
                    <span>
                      {o.who === COACH_WHO ? 'Your blocked time' : nameOf(o.who)} overlaps · <span className="ch-in__nw">{dowOf(e.date)} {fmtHour(o.from, false, clock)}–{fmtHour(o.to, true, clock)}</span>
                    </span>
                  </span>
                  <Icon icon={ChevronRight} size={14} />
                </button>
              );
            })}
          {/* A player's own clash opens the event, where it says what to do (message the coach); it has no Overlap panel.
              Its line is what it overlaps and the day, on one line in the 218px the panel gives it beside a view; with
              the hours it wrapped inside them ("4:45–" / "5:00 PM · Wed"). The hours are in the event it opens. */}
          {role === 'player' &&
            weekOverlaps.map((o) => {
              const e = clashOf(o);
              return (
                <button data-ctl="CTL-P006-119" key={o.id} type="button" className="ch-in__need" onClick={() => ctx.go({ kind: 'event', id: e.id, date: e.date })}>
                  <span className="ch-in__ic">
                    <Icon icon={TriangleAlert} size={14} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <b>{e.title}</b>
                    <span>
                      {playerOverlapWith(events, o)} · {dowOf(e.date)}
                    </span>
                  </span>
                  <Icon icon={ChevronRight} size={14} />
                </button>
              );
            })}
          {pendingRows.slice(0, limit).map(({ e, pending }) => (
            <button data-ctl="CTL-P006-120" key={`${e.id}-p`} type="button" className="ch-in__need" onClick={() => ctx.go({ kind: 'event', id: e.id, date: e.date })}>
              <BrassSeat icon={MailQuestion} size="sm" />
              {/* Beside a clash the player's row says what it asks in words, as the coach's does ("1 reply pending"):
                  the event and its time alone left the ask to the glyph. The event follows with its day and its start,
                  on one line as the coach's is (the full range is in the event it opens). Under "Needs your reply"
                  the heading has already said it, and the row stays the event. */}
              <span style={{ minWidth: 0 }}>
                <b>{role === 'coach' ? e.title : weekOverlaps.length ? 'To accept' : e.title}</b>
                <span>
                  {role === 'coach' ? (
                    <>
                      {dowOf(e.date)} {dayNum(e.date)}, {startLabel(e, true, clock)}
                      {pending.length <= 2 && <span className="ch-cw-who">. Waiting for {pending.map(nameOf).join(' and ')}</span>}
                    </>
                  ) : weekOverlaps.length ? (
                    `${e.title} · ${dowOf(e.date)} ${dayNum(e.date)} · ${startLabel(e, true, clock)}`
                  ) : (
                    `${dowOf(e.date)} ${dayNum(e.date)} · ${rangeLabel(e, clock)}`
                  )}
                </span>
              </span>
              {role === 'coach' && e.people.length > 0 && <Accepted e={e} people={people} />}
              <Icon icon={ChevronRight} size={14} />
            </button>
          ))}
          {pendingRows.length > limit && (
            <p className="ch-in__quiet ch-in__more">
              {pendingRows.length - limit} more {pendingRows.length - limit === 1 ? 'event is' : 'events are'} waiting to be accepted this week.
            </p>
          )}
          <RowFlow of=".ch-in__need" reduced={motion !== 'full'} />
        </div>
      )}
    </div>
  );
}
