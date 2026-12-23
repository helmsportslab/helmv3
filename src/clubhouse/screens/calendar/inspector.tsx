'use client';

import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Flag,
  CalendarCheck,
  Check,
  ChevronRight,
  CircleX,
  ClipboardCheck,
  Clock,
  Copy,
  Ellipsis,
  Link2,
  Lock,
  MailQuestion,
  MapPin,
  MessageSquare,
  Pencil,
  Repeat,
  RotateCcw,
  Text,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
  BookOpen,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAttendanceReport, markAttendance, type AttendanceMark } from '@/app/golf/actions/attendance';
import { respondToEvent } from '@/app/golf/actions/calendar-events';
import { updateGolfTravelItinerary } from '@/app/golf/actions/travel';
import { readRsvpLockCode } from '@/hooks/useRSVP';
import { Avatar } from '../../ui/Avatar';
import { AVAILABILITY_WORD } from '../roster/format';
import { PlayerPeek } from '../../ui/PlayerPeek';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { PillGroup, Segmented, type SegOption } from '../../ui/Segmented';
import { Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { normalise, useAction } from '../../lib/use-action';
import { chReport, chTrail } from '../../lib/track';
import { haptic } from '../../lib/haptics';
import { useChClock } from '../../lib/use-clock';
import { ChangeNote } from './change-note';
import type { ChClock } from '../../lib/clock-cookie';
import {
  TYPE_LABEL,
  dayLabel,
  addDays,
  dayNum,
  dowOf,
  fmtHour,
  isMajor,
  openTimes,
  attendanceOpen,
  dayWindow,
  isPastEvent,
  COACH_WHO,
  rangeLabel,
  startLabel,
  replyLock,
  yourTimeLine,
  playerReplyNeeded,
  rsvpCounts,
  type ChCalEvent,
  type ChCalOverlap,
  type ChCalPerson,
  type ChCalType,
  type ChRsvp,
} from './model';
import { freeCheck, type ChClassTerms } from './free-check';
import type { ChNow } from './views';
import { messageCoachHref } from '../home/player-links';
import { BusyDetail, ProspectDetail, EventFiles, LinkedTrip, TripLink } from './extras';
import { courseParts } from './class-group';
import { BackLink } from '../../ui/Section';
import { plural, pluralWord } from '../../lib/plural';
import { chipNames } from '../../lib/names';
import { roundLabel } from './round-label';
import { EventLiveRow } from './live-events';
import { FORMER_MEMBER } from '../../lib/person-fallback';
import { nudgeLink, nudgeTargets, directionsHref } from './peek';
import { useDeviceZone } from './device-zone';
import { reportTally, tallyKey } from './attendance-tally';

export type ChInsp =
  | { kind: 'event'; id: string; date: string }
  | { kind: 'attendance'; id: string; date: string }
  /** `from`: the list it was opened from, which Back returns to. */
  | { kind: 'overlap'; id: string; from?: { kind: 'overlaps'; event?: string } }
  /** Every overlap, or one event's (CAL-C47). */
  | { kind: 'overlaps'; event?: string }
  | null;

export interface InspCtx {
  role: 'coach' | 'player';
  viewerPlayerId: string | null;
  zoneLabel: string;
  /** The team's IANA zone (CAL-4: when replies close is written in it). */
  timezone: string;
  now: ChNow;
  /** The team-zone hour the server read this data: "Checked 2:40 PM". */
  loadedHour: number;
  people: Map<string, ChCalPerson>;
  events: ChCalEvent[];
  overlaps: ChCalOverlap[];
  /** Coach: the terms each player has classes saved for; null when the classes didn't load (CAL-C48). */
  classTerms?: ChClassTerms | null;
  rsvpError: boolean;
  /** The page's notice carries the one Try again (CH-1209): a failed part keeps only its title here. */
  covered?: boolean;
  /** Dev preview: no session, so attendance starts unmarked instead of calling the server. */
  preview?: boolean;
  teamId: string;
  go: (next: ChInsp) => void;
  onEdit: (e: ChCalEvent, proposal?: [number, number]) => void;
  /** The coach's own busy time, in the sheet that added it (CAL-C52). */
  onEditBusy?: (e: ChCalEvent) => void;
  onCancel: (e: ChCalEvent) => void;
  /** A cancelled event, coach: Restore event (back to confirmed) and Delete permanently, as Fairway's event menu offers. */
  onRestore?: (e: ChCalEvent) => void;
  onDelete?: (e: ChCalEvent) => void;
  /** Duplicate: New event seeded from this one (coach). Absent where the editor isn't offered. */
  onDuplicate?: (e: ChCalEvent) => void;
  /** New event (coach): the Today plate's action when nothing is scheduled at all (#2855). */
  onNew?: () => void;
  /** Compare schedules (a class, coach): New event on that day with the class's player invited, so Find a time shows them side by side. */
  onFind?: (date: string, invite: string[]) => void;
  /** P-5: the tournament tables answered for this page. */
  tournamentsEnabled?: boolean;
  /** P-5 E4: an untracked tournament event's Set up (coach): the editor with Track on. */
  onSetUp?: (e: ChCalEvent) => void;
  /** P-5 4.10: Cancel round and Restore round, through the tournament (absent until they are wired). */
  onCancelRound?: (e: ChCalEvent) => void;
  onRestoreRound?: (e: ChCalEvent) => void;
  onRestoreTournament?: (e: ChCalEvent) => void;
  refresh: () => void;
}

/** P-5 4.9: a round's lineup in a word. A player sees only whether it is published (4.33's revealed-only rule). */
function lineupWord(lineup: NonNullable<ChCalEvent['round']>['lineup'], coach: boolean): string {
  // A lock is not a publish: only `published` reads as Published to a player (the loader never sends a player `locked`).
  if (!coach) return lineup === 'published' ? 'Published' : 'Not published yet';
  return lineup === 'none' ? 'Not set' : lineup === 'draft' ? 'Draft' : lineup === 'locked' ? 'Locked' : 'Published';
}

/** P-5 4.9: how a round starts: "Tee times", "Shotgun at 8:00 AM" or "1 and 10". */
function startWord(e: ChCalEvent, clock: ChClock): string {
  const t = e.round!.startType;
  if (t === 'two_tees') return '1 and 10';
  if (t === 'shotgun') return e.allDay || e.start == null ? 'Shotgun' : `Shotgun at ${fmtHour(e.start, true, clock)}`;
  return 'Tee times';
}

const first = (name: string | undefined) => (name ?? '').split(' ')[0] ?? '';

function Fact({ icon, tone, children }: { icon: LucideIcon; tone?: 'team' | 'class' | 'own'; children: ReactNode }) {
  return (
    <div className={'ch-in__fact' + (tone ? ` is-${tone}` : '')}>
      <Icon icon={icon} size={15} />
      <div>{children}</div>
    </div>
  );
}

/** Where it is: off campus a link to Maps, on campus text (CAL-C70). `address` is what Maps is asked for. */
function Place({ type, name, address = name }: { type: ChCalType; name: string; address?: string }) {
  const href = directionsHref(type, address);
  return (
    <Fact icon={MapPin}>
      {href ? (
        <a data-ctl="CTL-P006-197" className="ch-in__place" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name}, directions in Maps`}>
          {name}
        </a>
      ) : (
        name
      )}
    </Fact>
  );
}

/** The panel plate's tone for an event type: the colour its block has on the grid, deepened for ivory ink. */
const plateTone = (t: ChCalType) => (t === 'practice' ? 'green' : isMajor(t) ? 'forest' : t === 'travel' || t === 'class' ? 'slate' : t === 'busy' ? 'champagne' : 'ink');

/** `closes`: it leaves the panel, which a sheet's own Close does, so the phone doesn't draw it (CAL-C66). */
function Back({ label, onClick, closes = false, 'data-ctl': ctl }: { label: string; onClick: () => void; closes?: boolean; 'data-ctl'?: string }) {
  return (
    <BackLink data-ctl={ctl ?? 'CTL-P006-116'} className={closes ? 'ch-in__up is-close' : 'ch-in__up'} onClick={onClick}>
      {label}
    </BackLink>
  );
}

function Warn({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="ch-cal-warn" role="status">
      <Icon icon={TriangleAlert} size={15} />
      <div>
        <b>{title}</b>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}

const find = (events: ChCalEvent[], id: string, date?: string) => events.find((e) => e.id === id && (!date || e.date === date)) ?? events.find((e) => e.id === id);

/** A player's own clash, in their words: "Overlaps your ECON 101 class" (or another event they're on). */
function playerOverlapWith(events: ChCalEvent[], o: ChCalOverlap, on = o.eventId): string {
  const w = find(events, on === o.withId ? o.eventId : o.withId);
  return `Overlaps ${!w ? 'another of your events' : w.type === 'class' ? `your ${w.title} class` : w.title}`;
}
/** And when: "Overlaps your ECON 101 class 3:00–4:00 PM", as the event's own warning says it. */
function playerOverlapLine(events: ChCalEvent[], o: ChCalOverlap, on: string, clock: ChClock): string {
  return `${playerOverlapWith(events, o, on)} ${fmtHour(o.from, false, clock)}–${fmtHour(o.to, true, clock)}`;
}

/** The team's players by the name that tells them apart: a first name, with an initial where two share it (CAL-C46, CAL-C47). */
function useNames(people: Map<string, ChCalPerson>): (id: string) => string {
  const names = useMemo(() => {
    const ids = [...people.keys()];
    const short = chipNames(ids.map((id) => people.get(id)!.name));
    return new Map(ids.map((id, i) => [id, short[i]!]));
  }, [people]);
  return (id) => names.get(id) ?? FORMER_MEMBER;
}
const listOf = (names: string[]) => new Intl.ListFormat('en-US').format(names);

/** Everyone an event's time is wrong for, one sentence per time (CAL-C47): "Ava and Cole B. are busy 3:30–4:30 PM." */
function busyLines(overlaps: ChCalOverlap[], nameOf: (id: string) => string, clock: ChClock): string[] {
  const at = new Map<string, string[]>();
  for (const o of overlaps) {
    const when = `${fmtHour(o.from, false, clock)}–${fmtHour(o.to, true, clock)}`;
    const key = o.who === COACH_WHO ? `It overlaps your blocked time, ${when}.` : when;
    const who = at.get(key) ?? [];
    const name = nameOf(o.who);
    if (o.who !== COACH_WHO && !who.includes(name)) who.push(name);
    at.set(key, who);
  }
  return [...at].map(([when, who]) => (who.length ? `${listOf(who)} ${who.length === 1 ? 'is' : 'are'} busy ${when}.` : when));
}

/**
 * What needs attention in the next seven days: the overlaps, and the events still waiting on replies (for a player,
 * the replies they owe). The panel's list draws these; the week's toolbar counts them (Calendar.tsx), since on the
 * desktop week the list lies under the grid.
 */
export function attentionOf(ctx: Pick<InspCtx, 'now' | 'events' | 'overlaps' | 'role' | 'viewerPlayerId'>) {
  const { now, events, overlaps, role } = ctx;
  const weekEnd = dayAfter(now.date, 7);
  const upcoming = events.filter((e) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && e.date >= now.date && e.date < weekEnd && !isPastEvent(e, now));
  const seen = new Set<string>();
  const pendingRows = upcoming
    .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
    // Only events that ask for replies have replies waiting (owner, 2026-10-08).
    .filter((e) => e.rsvpRequired)
    // An event open to the team (the coach invited no one) waits on a player who hasn't replied yet, as one they are invited to does.
    .map((e) => ({ e, pending: [...e.people, ...(role === 'player' && e.openReply && ctx.viewerPlayerId && !e.people.includes(ctx.viewerPlayerId) ? [ctx.viewerPlayerId] : [])].filter((p) => (e.rsvp[p] ?? 'pending') === 'pending') }))
    // A player is asked only for a reply the server would still take (`replyLock`, as on the event itself).
    .filter((r) => (role === 'coach' ? r.pending.length > 0 : ctx.viewerPlayerId != null && r.pending.includes(ctx.viewerPlayerId) && !replyLock(r.e, now)))
    .sort((a, b) => (a.e.date + String(a.e.start ?? 0).padStart(5, '0')).localeCompare(b.e.date + String(b.e.start ?? 0).padStart(5, '0')));
  const weekOverlaps = overlaps.filter((o) => {
    const e = find(events, o.eventId);
    return e && e.date >= now.date && e.date < weekEnd && !isPastEvent(e, now);
  });
  return { pendingRows, weekOverlaps, count: weekOverlaps.length + pendingRows.length, heading: attentionHeading(role, weekOverlaps.length) };
}

/** The list's heading, which the week's toolbar button repeats so it names the list it goes to. */
export const attentionHeading = (role: InspCtx['role'], overlaps: number) => (role === 'coach' ? 'Needs attention' : overlaps ? 'Needs your attention' : 'To accept');

/* Nothing selected: today, what needs attention, where the data comes from. */
export function Summary({ ctx }: { ctx: InspCtx }) {
  const { now, events, role } = ctx;
  const clock = useChClock();
  // A player's day is the events they are part of: one whose list leaves them out is on the grid, not on their plate.
  const team = events.filter((e) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited);
  const byStart = (a: ChCalEvent, b: ChCalEvent) => (a.start ?? -1) - (b.start ?? -1);
  const today = team.filter((e) => e.date === now.date).sort(byStart);
  // #2855: the next event is looked for across the loaded range, not only today, so an empty or finished day still
  // says what is next.
  const next = team
    .filter((e) => (e.date === now.date ? !e.allDay && (e.start ?? 0) > now.hour : e.date > now.date))
    .sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b))[0];
  const nextToday = next?.date === now.date;
  // Today is not done while an event is still running or the day holds an all-day event: only once every timed event
  // has ended does the plate say "Done for today".
  const todayOn = nextToday || today.some((e) => e.allDay || (e.end ?? e.start ?? 0) > now.hour);
  const mins = next && nextToday ? Math.round(((next.start ?? 0) - now.hour) * 60) : 0;
  const until = mins < 60 ? `in ${mins} min` : `in ${Math.floor(mins / 60)} h ${mins % 60 ? `${mins % 60} min` : ''}`.trim();
  const nextDay = next && !nextToday ? (next.date === addDays(now.date, 1) ? 'Tomorrow' : `${dowOf(next.date)} ${dayNum(next.date)}`) : '';
  const nextAt = next ? (next.allDay ? 'All day' : fmtHour(next.start!, false, clock)) : '';
  const title =
    today.length === 0 ? (
      <span data-ch-code="CH-6302">{next ? 'Nothing today' : 'Nothing scheduled'}</span>
    ) : todayOn ? (
      `${today.length} team ${pluralWord(today.length, 'event')} today`
    ) : (
      `Done for today · ${today.length} team ${pluralWord(today.length, 'event')}`
    );
  // Who has classes saved is the roster's to say; the days loaded only say whether any fall in them (CAL-C48).
  const shownOwners = new Set(events.filter((e) => e.type === 'class' && e.owner).map((e) => e.owner!));
  const classOwners = new Set([...Object.keys(ctx.classTerms ?? {}), ...shownOwners]).size;

  return (
    <div className="ch-in">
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
              {next.location ? `${next.location} · ` : ''}
              {nextToday ? until : nextAt}
            </span>
          </span>
          <Icon icon={ArrowRight} size={15} />
        </button>
      )}
      {!next && today.length === 0 && role === 'coach' && ctx.onNew && (
        <Button data-ctl="CTL-P006-181" variant="secondary" size="sm" leftIcon={Plus} onClick={ctx.onNew}>
          New event
        </Button>
      )}
      </div>

      <NeedsAttention ctx={ctx} />

      <div className="ch-in__sec">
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
              const e = find(events, o.eventId)!;
              return (
                <button data-ctl="CTL-P006-118" key={o.id} type="button" className="ch-in__need" onClick={() => ctx.go({ kind: 'overlap', id: o.id })}>
                  <span className="ch-in__ic">
                    <Icon icon={TriangleAlert} size={14} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <b>{e.title}</b>
                    <span>
                      {o.who === COACH_WHO ? 'Your blocked time' : nameOf(o.who)} overlaps · {dowOf(e.date)} {fmtHour(o.from, false, clock)}–{fmtHour(o.to, true, clock)}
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
              const e = find(events, o.eventId)!;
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
              <span className="ch-in__ic is-ok">
                <Icon icon={MailQuestion} size={14} />
              </span>
              {/* Beside a clash the player's row says what it asks in words, as the coach's does ("1 reply pending"):
                  the event and its time alone left the ask to the glyph. The event follows with its day and its start,
                  on one line as the coach's is (the full range is in the event it opens). Under "Needs your reply"
                  the heading has already said it, and the row stays the event. */}
              <span style={{ minWidth: 0 }}>
                <b>{role === 'coach' ? `${pending.length} not accepted` : weekOverlaps.length ? 'To accept' : e.title}</b>
                <span>
                  {role === 'coach'
                    ? `${e.title} · ${pending.length <= 2 ? pending.map(nameOf).join(', ') : `${dowOf(e.date)} ${dayNum(e.date)}`}`
                    : weekOverlaps.length
                      ? `${e.title} · ${dowOf(e.date)} ${dayNum(e.date)} · ${startLabel(e, true, clock)}`
                      : `${dowOf(e.date)} ${dayNum(e.date)} · ${rangeLabel(e, clock)}`}
                </span>
              </span>
              <Icon icon={ChevronRight} size={14} />
            </button>
          ))}
          {pendingRows.length > limit && (
            <p className="ch-in__quiet ch-in__more">
              {pendingRows.length - limit} more {pendingRows.length - limit === 1 ? 'event is' : 'events are'} waiting to be accepted this week.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * CAL-1: the phone's one line under the title, from the same source as the Summary: "2 overlaps · 9 not accepted this
 * week" for a coach, "2 events to accept" for a player (owner, 2026-12-03: accept, not RSVP). Null when nothing needs attention. A failed replies read
 * never claims "caught up": it says the replies didn't load (CH-6205), beside any overlaps.
 */
export function attentionLine(ctx: Pick<InspCtx, 'now' | 'events' | 'overlaps' | 'role' | 'viewerPlayerId' | 'rsvpError'>): string | null {
  const { pendingRows, weekOverlaps } = attentionOf(ctx);
  const overlaps = weekOverlaps.length ? plural(weekOverlaps.length, 'overlap') : null;
  if (ctx.rsvpError) return overlaps ? `${overlaps} · replies didn’t load` : 'Replies didn’t load';
  if (ctx.role === 'coach') {
    const replies = pendingRows.reduce((n, r) => n + r.pending.length, 0);
    const parts = [overlaps, replies ? `${replies} not accepted` : null].filter(Boolean);
    return parts.length ? `${parts.join(' · ')} this week` : null;
  }
  const owed = pendingRows.length ? `${plural(pendingRows.length, 'event')} to accept` : null;
  const parts = [overlaps, owed].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function dayAfter(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Owner, 2026-12-03: "RSVP for an event isn't important, just put accept or acknowledge." A player accepts; the coach
 * reads accepted or not. An older Maybe or Can't make it (written before the change) is still shown to the coach,
 * plainly, and counts as not accepted. The server's statuses are unchanged.
 */
const RSVP_LABEL: Record<ChRsvp, [string, BadgeTone]> = {
  accepted: ['Accepted', 'accent'],
  maybe: ['Maybe', 'neutral'],
  declined: ['Can’t make it', 'neutral'],
  pending: ['Not accepted', 'neutral'],
};

function Responses({ e }: { e: ChCalEvent }) {
  const c = rsvpCounts(e);
  // Not accepted is who hasn't answered (the players Nudge reaches); an older Maybe or Can't make it is counted apart,
  // plainly, and only when there is one, never as a going / maybe / can't breakdown.
  const before = c.maybe + c.declined;
  const cells: Array<[string, number]> = [
    ['Accepted', c.accepted],
    ['Not accepted', c.pending],
    ...(before ? ([['Answered before', before]] as Array<[string, number]>) : []),
  ];
  return (
    <dl className="ch-in__resp">
      {cells.map(([l, v], i) => (
        <div key={l} className={i === 0 && v > 0 ? 'is-lead' : ''}>
          <dt>{l}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * CAL-7, kept light (owner, 2026-12-03): who hasn't accepted, with Nudge, then who has; an older Maybe or Can't make it
 * (written before the change) is listed last, plainly, with its word on the row.
 */
const REPLY_GROUPS: Array<[(r: ChRsvp) => boolean, 'open' | 'accepted' | 'before', string]> = [
  [(r) => r === 'pending', 'open', 'Not accepted'],
  [(r) => r === 'accepted', 'accepted', 'Accepted'],
  [(r) => r === 'maybe' || r === 'declined', 'before', 'Answered before'],
];

/**
 * The invite list under Responses. An event that asks players to accept groups it as a coach acts on it (CAL-7, kept
 * light by the owner's accept, 2026-12-03): Not accepted with Nudge at its head, then Accepted, each with a small heading
 * and its count, names alphabetical inside each; an older Maybe or Can't make it is listed last, plainly, its word on
 * its row. An invite list without replies stays one alphabetical list. A player who has left reads "Former member" and
 * isn't nudged; a player on the roster still peeks (P003-C1).
 */
function InviteList({ e, ctx, coach }: { e: ChCalEvent; ctx: InspCtx; coach: boolean }) {
  const name = (pid: string) => ctx.people.get(pid)?.name ?? FORMER_MEMBER;
  // Alphabetical, with a player who has left after the team's names.
  const sorted = [...e.people].sort((a, b) => Number(!ctx.people.has(a)) - Number(!ctx.people.has(b)) || (ctx.people.get(a)?.name ?? '').localeCompare(ctx.people.get(b)?.name ?? ''));
  const row = (pid: string) => {
    const [l, t] = RSVP_LABEL[e.rsvp[pid] ?? 'pending'];
    const person = ctx.people.get(pid);
    const who = name(pid);
    const el = (
      <div key={pid} className="ch-in__person">
        <Avatar name={who} size={26} />
        <span>
          {who}
          {person?.availability && person.availability !== 'available' && <span className="ch-in__out"> &middot; {AVAILABILITY_WORD[person.availability]}</span>}
        </span>
        {e.rsvpRequired && (e.rsvp[pid] === 'maybe' || e.rsvp[pid] === 'declined') && (
          <Badge tone={t} dot>
            {l}
          </Badge>
        )}
      </div>
    );
    // P003-C1: for the coach, a player on the roster peeks (a hold on the phone, a rest of the pointer on desktop).
    return coach && person ? (
      <PlayerPeek key={pid} player={{ id: pid, name: who, sub: person.year }}>
        {el}
      </PlayerPeek>
    ) : (
      el
    );
  };
  if (!e.rsvpRequired) return <div>{sorted.map(row)}</div>;
  const nudge = coach ? nudgeLink(e, nudgeTargets(e, ctx.people), ctx.people) : null;
  return (
    <div>
      {REPLY_GROUPS.map(([is, key, label]) => {
        const ids = sorted.filter((pid) => is(e.rsvp[pid] ?? 'pending'));
        if (!ids.length) return null;
        return (
          <section key={key} className="ch-in__grp" aria-label={`${label}, ${ids.length}`}>
            <div className="ch-in__grphead">
              <h3 className="ch-num">
                {label} · {ids.length}
              </h3>
              {key === 'open' && nudge && (
                <Button data-ctl="CTL-P006-171" size="sm" variant="ghost" leftIcon={MessageSquare} href={nudge.href}>
                  {nudge.label}
                </Button>
              )}
            </div>
            {ids.map(row)}
          </section>
        );
      })}
    </div>
  );
}

/** Why the server refused an accept, from its lock codes (lib/calendar/rsvp.ts), said as an accept rather than an RSVP. */
const ACCEPT_LOCKED: Record<string, string> = {
  rsvp_deadline_passed: 'It can’t be accepted now. The deadline has passed.',
  event_started: 'It can’t be accepted now. It has already started.',
  event_cancelled: 'This event has been cancelled.',
  rsvp_locked: 'It can’t be accepted now.',
};

function PlayerReply({ e, playerId, now, onDone }: { e: ChCalEvent; playerId: string; now: ChNow; onDone: () => void }) {
  const current = e.rsvp[playerId] ?? 'pending';
  const [accepted, setAccepted] = useState(current === 'accepted');
  // Owner, 2026-12-03: "RSVP for an event isn't important, just put accept or acknowledge." One action, Accept, which
  // writes the server's own 'accepted'; once accepted it reads Accepted. No Going, Maybe or Can't make it, and no deadline
  // line. The tap shows Accepted at once and goes back if the server refuses; the page re-reads when it lands. All of it
  // lives in the action, so the toast's Retry that lands does the same.
  const accept = useAction(
    'calendar.rsvp',
    async () => {
      setAccepted(true);
      let r: Awaited<ReturnType<typeof respondToEvent>>;
      try {
        r = await respondToEvent(e.id, 'accepted');
      } catch (err) {
        // An accept that never reached the server (a dropped connection) goes back too, never left showing as sent.
        setAccepted(false);
        throw err;
      }
      // Lock reasons (deadline, started, cancelled) come back as codes; say which one, in the accept's own words.
      const res = r.success ? r : { success: false, error: ACCEPT_LOCKED[readRsvpLockCode(r) ?? ''] ?? r.error };
      if (normalise(res).success) onDone();
      else setAccepted(false);
      return res;
    },
    () => ({ done: `Accepted · ${e.title}`, failed: `Couldn’t accept ${e.title}`, hint: 'It can’t be accepted once it has started.', code: 'CH-6010' }),
  );
  if (e.cancelled) return null;
  // Locked when the server locks it (`replyLock`): at the start, a day after an all-day event's, or past a deadline.
  const lock = replyLock(e, now);
  const open = !accepted && e.openReply && !e.people.includes(playerId);
  // Owed, the button is the whole section (a heading saying "Accept" over it would say it twice); once answered or closed
  // it is one plain word.
  return (
    <div className="ch-in__sec ch-in__reply">
      {accepted || lock ? (
        <div className="ch-in__sechead">
          <b>{accepted ? 'Accepted' : 'Not accepted'}</b>
        </div>
      ) : (
        <>
          {open && <p className="ch-in__quiet">Open to the whole team</p>}
          <Button data-ctl="CTL-P006-178" variant="primary" leftIcon={Check} busy={accept.pending} onClick={() => void accept.run()}>
            Accept
          </Button>
        </>
      )}
    </div>
  );
}

const PLAN_WORD = { none: 'No plan yet', draft: 'Draft', published: 'Published', edited: 'Edits not published' } as const;

export function EventDetail({ ctx, id, date }: { ctx: InspCtx; id: string; date: string }) {
  const e = find(ctx.events, id, date);
  const toast = useToast();
  const clock = useChClock();
  // CAL-4: a reply still owed when the sheet opens is its first section; decided once, so the re-read after a tap
  // never moves it out from under the player's finger. Answered, it sits under the facts.
  const [replyFirst] = useState(() => !!e && ctx.role === 'player' && playerReplyNeeded(e, ctx.viewerPlayerId, ctx.now));
  const deviceTz = useDeviceZone();
  const nameOf = useNames(ctx.people);
  if (!e) {
    return (
      <div className="ch-in">
        <Back data-ctl="CTL-P006-121" closes label="Today" onClick={() => ctx.go(null)} />
        <p className="ch-in__quiet" data-ch-code="CH-6305">
          This event isn’t in the loaded range anymore. It may have moved or been cancelled.
        </p>
      </div>
    );
  }
  if (e.type === 'class') return <ClassDetail ctx={ctx} e={e} />;
  if (e.prospect) return <ProspectDetail e={e} prospect={e.prospect} now={ctx.now} onBack={() => ctx.go(null)} />;
  if (e.type === 'busy') return <BusyDetail e={e} now={ctx.now} zoneLabel={ctx.zoneLabel} onBack={() => ctx.go(null)} onEdit={ctx.onEditBusy} onDeleted={() => (ctx.go(null), ctx.refresh())} />;
  if (e.trip) return <TripDetail ctx={ctx} e={e} trip={e.trip} />;
  // Both events of a pair say so, not only the one to move (EAR-C32).
  const mine = ctx.overlaps.filter((o) => o.eventId === e.id || o.withId === e.id);
  const overlap = mine[0];
  const coach = ctx.role === 'coach';
  // CAL-11: the start on the device's clock when it is in another zone; a later day of a run reads its first day's.
  const yours = yourTimeLine(e.span && e.date !== e.span.from ? { ...e, date: e.span.from } : e, ctx.timezone, deviceTz, clock);
  // P-5 4.9: a tracked round reads as its tournament's; it is cancelled, restored and deleted through Tournaments.
  const round = e.round ?? null;
  // A round whose ref didn't load is still a round: it never gets the plain event's Duplicate, Cancel or Delete.
  const roundish = !!round || !!e.roundRefFailed;
  const rl = roundLabel(e, e.title);
  const place = round?.courseLabel ?? e.location;
  const roundOpen = !!round && round.status === 'upcoming' && !round.tournamentCancelled;
  const desk = round ? `/golf/dashboard/tournaments/${round.tournamentId}` : null;
  const untracked = coach && !!ctx.tournamentsEnabled && !!ctx.onSetUp && e.type === 'tournament' && !round && !e.roundRefFailed && e.canEdit && !e.cancelled && !e.recurring;
  // Owner, 2026-10-08: a player answers only an event that asks for replies; any other shows no reply control.
  const reply =
    !coach && e.rsvpRequired && ctx.viewerPlayerId && (e.people.includes(ctx.viewerPlayerId) || e.openReply) ? (
      <PlayerReply e={e} playerId={ctx.viewerPlayerId} now={ctx.now} onDone={ctx.refresh} />
    ) : null;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/golf/dashboard/calendar?event=${e.id}&date=${e.date}`);
      toast({ title: 'Link copied' });
    } catch (err) {
      chReport(err, { surface: 'calendar.detail', severity: 'low' });
      haptic('error');
      toast({ tone: 'error', title: "Couldn’t copy the link", body: 'Your browser blocked the clipboard.', code: 'CH-6012' });
    }
  };

  return (
    <div className="ch-in">
      <Back data-ctl="CTL-P006-122" closes label="Today" onClick={() => ctx.go(null)} />
      <div className="ch-in__plate" data-tone={plateTone(e.type)}>
<div className="ch-in__kick">
        <Badge tone={isMajor(e.type) ? 'info' : 'accent'}>{round ? `${TYPE_LABEL[e.type]} · ${rl.caption}` : TYPE_LABEL[e.type]}</Badge>
        {e.cancelled && <Badge tone="warning">Cancelled</Badge>}
        <Menu
          label="Event actions"
          items={[
            { label: 'Copy link', icon: Link2, onSelect: () => void copyLink() },
            ...(coach && ctx.onDuplicate && !roundish ? [{ label: 'Duplicate', icon: Copy, onSelect: () => ctx.onDuplicate!(e) }] : []),
            ...(coach && e.canEdit && !e.cancelled && !roundish
              ? ([{ kind: 'separator' }, { label: 'Cancel event', icon: CircleX, danger: true, onSelect: () => ctx.onCancel(e) }] as const)
              : []),
            ...(coach && e.canEdit && e.cancelled && ctx.onRestore && !roundish ? [{ label: 'Restore event', icon: RotateCcw, onSelect: () => ctx.onRestore!(e) }] : []),
            ...(coach && e.canEdit && e.cancelled && ctx.onDelete && !roundish
              ? ([{ kind: 'separator' }, { label: 'Delete permanently', icon: Trash2, danger: true, onSelect: () => ctx.onDelete!(e) }] as const)
              : []),
            ...(coach && e.canEdit && roundOpen && !e.cancelled && ctx.onCancelRound
              ? ([{ kind: 'separator' }, { label: 'Cancel round', icon: CircleX, danger: true, onSelect: () => ctx.onCancelRound!(e) }] as const)
              : []),
            ...(coach && e.canEdit && round && e.cancelled && !round.tournamentCancelled && ctx.onRestoreRound ? [{ label: 'Restore round', icon: RotateCcw, onSelect: () => ctx.onRestoreRound!(e) }] : []),
            ...(coach && e.canEdit && round?.tournamentCancelled && ctx.onRestoreTournament ? [{ label: 'Restore tournament', icon: RotateCcw, onSelect: () => ctx.onRestoreTournament!(e) }] : []),
          ]}
          trigger={(p) => <IconButton data-ctl="CTL-P006-123" icon={Ellipsis} size="sm" label="More actions" menu={p} />}
        />
      </div>
      <h2 className="ch-in__title" tabIndex={-1} style={e.cancelled ? { textDecoration: 'line-through' } : undefined}>
        {rl.name}
      </h2>
      {/* CAL-C65: when and where are read with the name, on the plate; the rest are facts under it. */}
      <div className="ch-in__when">
        <Fact icon={Clock}>
          {e.span ? `${dowOf(e.span.from)} ${dayNum(e.span.from)} – ${dowOf(e.span.to)} ${dayNum(e.span.to)}` : dayLabel(e.date, ctx.now.date)}
          <br />
          {/* A timed run over several days: when it starts on its first day and ends on its last, not this day's part of it. */}
          <span className="ch-num">{!e.allDay && e.span?.start != null && e.span.end != null ? `Starts ${fmtHour(e.span.start, true, clock)} · ends ${fmtHour(e.span.end, true, clock)}` : rangeLabel(e, clock)}</span>
          {!e.allDay && ` · ${ctx.zoneLabel}`}
          {/* CAL-11: the device is in another zone: its reading of the start too. Nothing moved. */}
          {yours && (
            <>
              <br />
              <span className="ch-num ch-in__yours">{yours}</span>
            </>
          )}
        </Fact>
        {place && <Place type={e.type} name={place} address={e.location ?? place} />}
      </div>
      </div>
      {/* CAL-4: the reply the player owes leads, above what changed and the facts. */}
      {replyFirst && reply}
      {/* P-14: what changed, who and when, between the title and the facts. */}
      <ChangeNote e={e} coach={coach && e.canEdit} />
      <div className="ch-in__facts">
        {round && (
          <>
            <Fact icon={Flag}>{startWord(e, clock)}</Fact>
            <Fact icon={Users}>
              Lineup: {lineupWord(round.lineup, coach)}
            </Fact>
          </>
        )}
        {e.notInvited && <Fact icon={Users}>Not on your list</Fact>}
        <LinkedTrip eventId={e.id} preview={ctx.preview} />
        {e.recurring && <Fact icon={Repeat}>{e.recurring}</Fact>}
        {e.notes && <Fact icon={Text}>{e.notes}</Fact>}
      </div>
      {e.planFailed && (
        <div className="ch-in__sec">
          <InlineNotice code="CH-6290" title="The practice plan didn’t load" body={FAILURE_COPY.page} onRetry={ctx.refresh} covered={ctx.covered} />
        </div>
      )}
      {e.plan && (coach || e.plan.state !== 'none') && (
        <div className="ch-in__sec ch-in__plan">
          <span className="ch-in__plan-s">
            {PLAN_WORD[e.plan.state]}
            {e.plan.state !== 'none' && e.plan.runs && <span className="ch-num">The plan runs {e.plan.runs}</span>}
          </span>
          {e.plan.state === 'none' ? (
            <Button data-ctl="CTL-P006-124" variant="primary" href={`/golf/dashboard/practice?new=1&event=${e.id}`}>
              Build plan
            </Button>
          ) : (
            <Button data-ctl="CTL-P006-125" href={`/golf/dashboard/practice/plan/${e.plan.id}`}>Open plan</Button>
          )}
        </div>
      )}
      {coach && <EventLiveRow e={e} />}
      {coach && overlap && (
        <Warn
          title="Schedule overlap"
          action={
            <Button data-ctl="CTL-P006-126" size="sm" variant="ghost" onClick={() => ctx.go(mine.length === 1 ? { kind: 'overlap', id: overlap.id } : { kind: 'overlaps', event: e.id })}>
              Review
            </Button>
          }
        >
          {busyLines(mine, nameOf, clock).join(' ')}
        </Warn>
      )}
      {/* A player's own clash: told plainly, with the way to raise it. Moving or keeping the event is the coach's. */}
      {!coach && overlap && (
        <Warn
          title="Schedule overlap"
          action={
            <Button data-ctl="CTL-P006-127" size="sm" variant="ghost" href={messageCoachHref(null)}>
              Message coach
            </Button>
          }
        >
          {playerOverlapLine(ctx.events, overlap, e.id, clock)}.
        </Warn>
      )}
      {!replyFirst && reply}
      {coach && e.people.length > 0 && (
        <div className="ch-in__sec">
          <div className="ch-in__sechead">
            {/* Replies are counted only when the coach asked for them; otherwise this is the invite list (owner, 2026-10-08). */}
            <b>{e.rsvpRequired ? 'Responses' : 'Invited'}</b>
            <span>{e.rsvpRequired ? `${e.people.length} invited` : `${plural(e.people.length, 'player')}`}</span>
          </div>
          {ctx.rsvpError ? (
            <InlineNotice
              code="CH-6205"
              title={e.rsvpRequired ? 'Replies didn’t load.' : 'The invite list didn’t load.'}
              body={e.rsvpRequired ? 'Try again to see who’s going.' : 'Try again to see who’s invited.'}
              onRetry={ctx.refresh}
              covered={ctx.covered}
            />
          ) : (
            <>
              {e.rsvpRequired && <Responses e={e} />}
              <InviteList e={e} ctx={ctx} coach={coach} />
            </>
          )}
        </div>
      )}
      {/* The invite list comes from the replies read: when that failed, an empty list is unknown, not "no one" (CAL-09). */}
      {coach && e.people.length === 0 && (
        <div className="ch-in__sec">
          {ctx.rsvpError ? (
            <InlineNotice code="CH-6205" title="The invite list didn’t load." body="Try again to see who’s invited." onRetry={ctx.refresh} covered={ctx.covered} />
          ) : (
            <p className="ch-in__quiet">{e.rsvpRequired ? 'No players invited. Invite players to collect replies and take attendance.' : 'No players invited. Invite players to take attendance.'}</p>
          )}
        </div>
      )}
      <EventFiles eventId={e.id} teamId={ctx.teamId} canEdit={coach && e.canEdit && !e.cancelled} preview={ctx.preview} />
      {/* P-5 E4: an event of type Tournament that isn't tracked yet, for a coach with the flag on. */}
      {untracked && (
        <div className="ch-in__sec ch-in__setup">
          <span className="ch-in__quiet">Not in Tournaments</span>
          <Button data-ctl="CTL-P006-128" size="sm" variant="ghost" onClick={() => ctx.onSetUp!(e)}>
            Set up
          </Button>
        </div>
      )}
      {round && desk && (
        <div className="ch-in__sec ch-in__foot">
          <Button data-ctl="CTL-P006-129" variant="primary" rightIcon={ArrowUpRight} href={desk}>
            Open in Tournaments
          </Button>
          {coach && e.canEdit && roundOpen && !e.cancelled && (
            <Button data-ctl="CTL-P006-130" leftIcon={Pencil} onClick={() => ctx.onEdit(e)}>
              Edit round
            </Button>
          )}
          {coach && e.people.length > 0 && attendanceOpen(e, ctx.now) && (
            <Button data-ctl="CTL-P006-131" leftIcon={ClipboardCheck} onClick={() => ctx.go({ kind: 'attendance', id: e.id, date: e.date })}>
              Attendance
            </Button>
          )}
        </div>
      )}
      {coach && e.canEdit && !e.cancelled && !round && (
        <div className="ch-in__sec ch-in__foot">
          <Button data-ctl="CTL-P006-132" variant="primary" leftIcon={Pencil} onClick={() => ctx.onEdit(e)}>
            Edit event
          </Button>
          {e.people.length > 0 && attendanceOpen(e, ctx.now) && (
            <Button data-ctl="CTL-P006-133" leftIcon={ClipboardCheck} onClick={() => ctx.go({ kind: 'attendance', id: e.id, date: e.date })}>
              Attendance
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ClassDetail({ ctx, e }: { ctx: InspCtx; e: ChCalEvent }) {
  const clock = useChClock();
  const owner = e.owner ? ctx.people.get(e.owner) : undefined;
  const mine = ctx.role === 'player';
  const [code, course] = courseParts(e.title);
  return (
    <div className="ch-in">
      <Back data-ctl="CTL-P006-134" closes label="Today" onClick={() => ctx.go(null)} />
      {/* Owner, 2026-10-08: a class is a slate plate (who, the course code, the course), not ink on parchment. */}
      <div className="ch-in__plate ch-in__class" data-tone="slate">
        <div className="ch-in__kick">
          <span className="ch-in__chip">Class</span>
          <span>{mine ? 'Your class list' : owner ? `${first(owner.name)}’s class list` : 'Owner unknown'}</span>
        </div>
        <h2 className="ch-in__title" tabIndex={-1}>{course}</h2>
        <div className="ch-in__by">
          {owner && !mine && <Avatar name={owner.name} size={26} />}
          <span>
            {owner && !mine ? owner.name : null}
            {owner && !mine && owner.year ? ` · ${owner.year}` : ''}
            {code && (owner && !mine ? ' · ' : '')}
            {code && <b>{code}</b>}
          </span>
        </div>
        <div className="ch-in__when">
          <Fact icon={Clock}>
            {dayLabel(e.date, ctx.now.date)}
            <br />
            <span className="ch-num">{rangeLabel(e, clock)}</span> · {ctx.zoneLabel}
          </Fact>
          {e.location && <Fact icon={MapPin}>{e.location}</Fact>}
        </div>
      </div>
      <div className="ch-in__facts">
        {e.instructor && (
          <Fact icon={UserRound} tone="own">
            {e.instructor}
          </Fact>
        )}
        {e.pattern && (
          <Fact icon={Repeat} tone="class">
            Meets {e.pattern}
          </Fact>
        )}
      </div>
      <p className="ch-in__note">
        <Icon icon={Lock} size={14} />
        <span>{mine ? 'Teammates never see your classes. Coaches see them so practice avoids them.' : 'Only coaches see class details. Teammates never see another player’s classes.'}</span>
      </p>
      {!mine && owner && ctx.onFind && (
        <Button data-ctl="CTL-P006-135" leftIcon={Users} onClick={() => ctx.onFind!(e.date, [owner.id])}>
          Compare schedules
        </Button>
      )}
    </div>
  );
}

/**
 * A team trip with no calendar event (N13P-24): when it leaves and comes back, where, and the way to its itinerary. Nothing here
 * edits it (no replies, files or attendance: it is not an event); it is planned and changed in Team Hub's Travel.
 */
function TripDetail({ ctx, e, trip }: { ctx: InspCtx; e: ChCalEvent; trip: NonNullable<ChCalEvent['trip']> }) {
  const clock = useChClock();
  // The whole trip's days, also on an entry that is only its travel days outside the event.
  const { from, to } = trip.dates ?? { from: e.span?.from ?? e.date, to: e.span?.to ?? e.date };
  const times = [trip.leaves != null && `Leaves ${fmtHour(trip.leaves, true, clock)}`, trip.returns != null && `back ${fmtHour(trip.returns, true, clock)}`].filter(Boolean).join(' · ');
  return (
    <div className="ch-in">
      <Back data-ctl="CTL-P006-136" closes label="Today" onClick={() => ctx.go(null)} />
      <div className="ch-in__plate" data-tone={plateTone(e.type)}>
        <div className="ch-in__kick">
          <Badge tone="accent">{TYPE_LABEL[e.type]}</Badge>
        </div>
        <h2 className="ch-in__title" tabIndex={-1}>
          {e.title}
        </h2>
        <div className="ch-in__when">
          <Fact icon={Clock}>
            {from === to ? dayLabel(from, ctx.now.date) : `${dowOf(from)} ${dayNum(from)} – ${dowOf(to)} ${dayNum(to)}`}
            <br />
            <span className="ch-num">{times || 'All day'}</span>
            {times && ` · ${ctx.zoneLabel}`}
          </Fact>
          {e.location && <Place type={e.type} name={e.location} />}
        </div>
      </div>
      <div className="ch-in__facts">
        <TripLink data-ctl="CTL-P006-137" id={trip.id} place={e.location || e.title} />
      </div>
      {ctx.role === 'coach' && trip.fits && <TripFits ctx={ctx} tripId={trip.id} event={trip.fits} />}
      <p className="ch-in__quiet">Planned in Team Hub’s Travel, where the itinerary, rooms and changes are.</p>
    </div>
  );
}

/** The same weekend as a trip and as a tournament, with nothing joining them (CAL-C15): asked once here, joined on the coach's yes. */
function TripFits({ ctx, tripId, event }: { ctx: InspCtx; tripId: string; event: { id: string; title: string } }) {
  const link = useAction(
    'calendar.trip.link',
    async () => {
      const res = ctx.preview ? { success: true as const } : await updateGolfTravelItinerary({ id: tripId, event_id: event.id });
      if (res.success) {
        ctx.go(null);
        ctx.refresh();
      }
      return res;
    },
    () => ({ done: `Trip linked to ${event.title}`, failed: 'Couldn’t link the trip', hint: 'Nothing was changed. Try again.', code: 'CH-6062' }),
  );
  return (
    <div className="ch-in__fits">
      <p>
        <b>Is this the trip for {event.title}?</b> They’re on the same days. Linked, the calendar shows them as one event.
      </p>
      <Button data-ctl="CTL-P006-186" size="sm" variant="secondary" busy={link.pending} onClick={() => void link.run()}>
        Link them
      </Button>
    </div>
  );
}

const MARKS: Array<SegOption<AttendanceMark | 'none'>> = [
  { value: 'present', label: 'Present' },
  { value: 'late', label: 'Late', className: 'is-late' },
  { value: 'no_show', label: 'No-show', className: 'is-absent' },
];

/** A mark the coach has given, or `clear` for one taken back with Undo. */
type GivenMark = AttendanceMark | 'clear';
type GivenMarks = Record<string, GivenMark>;
/**
 * Marks that haven't reached the server yet (a save that failed, or no connection), by event, for as long as the app is
 * open: leaving the panel and coming back shows them again as Unsaved, with the button that sends them (calendar-09).
 */
const heldMarks = new Map<string, GivenMarks>();

export function Attendance({ ctx, id, date }: { ctx: InspCtx; id: string; date: string }) {
  const e = find(ctx.events, id, date);
  const clock = useChClock();
  const [saved, setSaved] = useState<Record<string, AttendanceMark | null> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const toast = useToast();
  const nameOf = useNames(ctx.people);
  const [marks, setMarks] = useState<GivenMarks>(() => heldMarks.get(id) ?? {});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLoadError(false);
    if (ctx.preview) {
      setSaved({});
      return;
    }
    getAttendanceReport(id)
      .then((res) => {
        if (!live) return;
        if (!res.success || !res.data) {
          chReport(new Error(res.error || 'attendance report failed'), { surface: 'calendar.attendance', severity: 'low' });
          setLoadError(true);
          return;
        }
        const s: Record<string, AttendanceMark | null> = {};
        for (const r of res.data.attendance) s[r.player_id] = r.attendance_status;
        onServer.current = s;
        setSaved(s);
      })
      .catch((err) => {
        if (!live) return;
        chReport(err, { surface: 'calendar.attendance' });
        setLoadError(true);
      });
    return () => {
      live = false;
    };
  }, [id, attempt, ctx.preview]);

  // calendar-09: a mark saves as it is tapped. What was given and what the server holds are refs, so the save below, the
  // toast's Retry (CAL-24) and a save still running after Back all read what is unsaved now, never an old render's.
  const given = useRef<GivenMarks>(marks);
  const onServer = useRef<Record<string, AttendanceMark | null>>({});
  const unsaved = () => Object.entries(given.current).filter(([p, m]) => (onServer.current[p] ?? null) !== (m === 'clear' ? null : m));
  const save = useAction(
    'calendar.attendance',
    async () => {
      // One call per player at a time: a mark changed while its last one is out goes in the next pass, so the newest wins.
      const refused = new Map<string, string | undefined>();
      let sent = 0;
      for (let batch = unsaved(); batch.length; batch = unsaved().filter(([p]) => !refused.has(p))) {
        sent += batch.length;
        const results = await Promise.all(
          batch.map(([p, m]) =>
            markAttendance(id, p, m).then(
              (r) => ({ p, m, ok: r.success, error: r.error }),
              (err: unknown) => {
                chReport(err, { surface: 'calendar.attendance' });
                return { p, m, ok: false, error: undefined };
              },
            ),
          ),
        );
        for (const r of results) {
          if (r.ok) onServer.current = { ...onServer.current, [r.p]: r.m === 'clear' ? null : r.m };
          else refused.set(r.p, r.error);
        }
        setSaved(onServer.current);
        if (!unsaved().length && heldMarks.get(id) === given.current) heldMarks.delete(id);
      }
      if (!refused.size) return { success: true };
      return { success: false, error: refused.size === sent ? [...refused.values()][0] : `${refused.size} of ${sent} marks didn’t save` };
    },
    // Saved is said by the player's own row, as a switch says it: a toast on every tap would bury the list.
    () => ({
      done: '',
      failed: "Couldn’t save attendance",
      hint: 'The marks that saved are kept. Try again for the rest.',
      code: 'CH-6011',
    }),
  );
  const give = (next: GivenMarks) => {
    given.current = { ...given.current, ...next };
    heldMarks.set(id, given.current);
    setMarks(given.current);
    const send = async (): Promise<void> => {
      const res = await save.run();
      // A tap in the moment between the last pass and the save settling is sent now.
      if (res.success && unsaved().length) await send();
    };
    void send();
  };
  const markAll = () => {
    if (!e) return;
    haptic('select');
    // Only players with no mark yet: a saved or chosen Late or No-show is the coach's call and stays (CAL-23).
    const open = e.people.filter((p) => !(given.current[p] && given.current[p] !== 'clear') && !onServer.current[p]);
    if (!open.length) return;
    give(Object.fromEntries(open.map((p) => [p, 'present' as const])));
    toast({
      title: `${open.length} ${pluralWord(open.length, 'player')} marked present`,
      // Undo takes back only what this press marked, and leaves a mark changed since.
      action: { label: 'Undo', run: () => give(Object.fromEntries(open.filter((p) => given.current[p] === 'present').map((p) => [p, 'clear' as const]))) },
    });
  };

  // CAL-5: what this read and each save hold, for the Day page's on-deck card (it makes no read of its own).
  const people = e?.people;
  useEffect(() => {
    if (!saved || !people) return;
    const marked = people.filter((p) => saved[p]).length;
    const here = people.filter((p) => saved[p] === 'present' || saved[p] === 'late').length;
    reportTally(tallyKey(id, date), { invited: people.length, marked, here });
  }, [saved, people, id, date]);

  if (!e) return null;
  const markOf = (p: string): AttendanceMark | null => (marks[p] === 'clear' ? null : (marks[p] ?? saved?.[p] ?? null));
  const waiting = saved ? e.people.filter((p) => marks[p] != null && markOf(p) !== (saved[p] ?? null)) : [];
  const present = e.people.filter((p) => markOf(p) === 'present' || markOf(p) === 'late').length;

  return (
    <div className="ch-in">
      <Back data-ctl="CTL-P006-138" label={e.title} onClick={() => ctx.go({ kind: 'event', id, date })} />
      <div>
        <h2 className="ch-in__title" tabIndex={-1}>Attendance</h2>
        <div className="ch-cal-sub">
          {dowOf(e.date)} {dayNum(e.date)} · {rangeLabel(e, clock)}
        </div>
      </div>
      {loadError ? (
        <InlineNotice code="CH-6209" title="Attendance didn’t load." body="Marks already saved are safe. Try again." onRetry={() => setAttempt((a) => a + 1)} />
      ) : !saved ? (
        <div className="ch-in__facts" aria-busy="true" data-ch-code="CH-6405">
          {e.people.slice(0, 5).map((p) => (
            <Skeleton key={p} height={30} />
          ))}
        </div>
      ) : (
        <>
          <div className="ch-in__sechead">
            <span className="ch-num">
              {e.people.length} invited · {present} here
            </span>
            <Button data-ctl="CTL-P006-139"
              size="sm"
              variant="ghost"
              onClick={markAll}
            >
              Mark all present
            </Button>
          </div>
          <div>
            {e.people.map((pid) => {
              const name = ctx.people.get(pid)?.name ?? FORMER_MEMBER;
              const dirty = waiting.includes(pid);
              return (
                <div key={pid} className="ch-in__att">
                  <span className="ch-in__who">
                    <Avatar name={name} size={26} />
                    <span>
                      {nameOf(pid)}
                      {/* Attendance stands on its own: the reply shows beside it only on an event that asked for replies. */}
                      <small>{dirty ? (save.pending ? 'Saving…' : 'Unsaved') : saved[pid] ? 'Saved' : e.rsvpRequired ? RSVP_LABEL[e.rsvp[pid] ?? 'pending'][0] : 'Not marked'}</small>
                    </span>
                  </span>
                  <AttendanceSeg name={name} value={markOf(pid)} onChange={(m) => give({ [pid]: m })} />
                </div>
              );
            })}
          </div>
          <div className="ch-in__sec ch-in__foot">
            {waiting.length && !save.pending ? (
              <Button
                data-ctl="CTL-P006-140"
                variant="primary"
                onClick={() => {
                  chTrail('calendar attendance save');
                  void save.run();
                }}
              >
                {`Save attendance · ${waiting.length}`}
              </Button>
            ) : (
              <p className="ch-in__quiet" role="status">{save.pending ? 'Saving…' : Object.values(saved).some(Boolean) ? 'All saved' : 'Each mark saves as you tap it.'}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function AttendanceSeg({ name, value, onChange }: { name: string; value: AttendanceMark | null; onChange: (m: GivenMark) => void }) {
  return (
    // The control itself ignores a press on what is chosen; here that press takes the mark back (CAL-C46).
    <div
      style={{ display: 'contents' }}
      onClickCapture={(ev) => {
        if (!value || !(ev.target as HTMLElement).closest('[role="radio"][aria-checked="true"]')) return;
        ev.stopPropagation();
        haptic('select');
        onChange('clear');
      }}
    >
      <Segmented<AttendanceMark | 'none'> size="sm" label={`Attendance for ${name}`} value={value ?? 'none'} options={MARKS} onChange={(m) => onChange(m as AttendanceMark)} />
    </div>
  );
}

/** What is on each row between two hours. A block too narrow for its name ends it in dots; a press says it whole, with its times (EAR-C57). */
export function Lanes({ rows, from, to, prop }: { rows: Array<{ who: string; blocks: Array<{ kind: string; s: number; e: number; label: string }> }>; from: number; to: number; prop?: [number, number] }) {
  const clock = useChClock();
  const [chosen, setChosen] = useState<string | null>(null);
  const pct = (h: number) => ((h - from) / (to - from)) * 100;
  const ticks: number[] = [];
  for (let h = Math.ceil(from); h <= to; h++) ticks.push(h);
  return (
    <>
    <div className="ch-lanes">
      <span />
      <div className="ch-lanes__axis" aria-hidden="true">
        {ticks.map((h) => (
          <span key={h} style={{ left: `${pct(h)}%` }}>
            {((h + 11) % 12) + 1}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.who} style={{ display: 'contents' }}>
          <span className="ch-lanes__who">{r.who}</span>
          <div className="ch-lane">
            {r.blocks.map((b, i) => {
              const place = { left: `${pct(Math.max(from, b.s))}%`, width: `${pct(Math.min(to, b.e)) - pct(Math.max(from, b.s))}%` };
              if (!b.label) return <span key={i} className={`ch-lane__b ${b.kind}`} style={{ ...place, pointerEvents: 'none' }} />;
              const whole = `${b.label}, ${fmtHour(b.s, true, clock)} to ${fmtHour(b.e, true, clock)}`;
              return (
                <button key={i} type="button" data-ctl="CTL-P006-190" className="ch-lane__hit" style={place} title={whole} aria-label={whole} aria-pressed={chosen === whole} onClick={() => setChosen((c) => (c === whole ? null : whole))}>
                  <span className={`ch-lane__b ${b.kind}`}>
                    <span className="ch-lane__t">{b.label}</span>
                  </span>
                </button>
              );
            })}
            {prop && <span className="ch-lane__b is-prop" style={{ left: `${pct(prop[0])}%`, width: `${pct(prop[1]) - pct(prop[0])}%`, pointerEvents: 'none' }} />}
          </div>
        </div>
      ))}
    </div>
    <p className="ch-in__quiet" role="status" aria-label="Chosen block">{chosen}</p>
    </>
  );
}

/** Every overlap under the event it is about, soonest first, with everyone it is about; a row opens its own (CAL-C47). */
export function OverlapList({ ctx, event }: { ctx: InspCtx; event?: string }) {
  const clock = useChClock();
  const nameOf = useNames(ctx.people);
  const groups = new Map<string, { e: ChCalEvent; rows: ChCalOverlap[] }>();
  for (const o of ctx.overlaps) {
    if (event && o.eventId !== event && o.withId !== event) continue;
    // One event's own list is all under that event, whichever of the pair is the one to move.
    const e = find(ctx.events, event ?? o.eventId);
    if (!e) continue;
    const g = groups.get(e.id) ?? { e, rows: [] };
    g.rows.push(o);
    groups.set(e.id, g);
  }
  const at = ({ e }: { e: ChCalEvent }) => `${e.date} ${String(e.start ?? 0).padStart(5, '0')}`;
  const back = event ? find(ctx.events, event) : undefined;
  return (
    <div className="ch-in" role="region" aria-label="Schedule overlaps">
      <Back data-ctl="CTL-P006-191" closes={!back} label={back?.title ?? 'Today'} onClick={() => ctx.go(back ? { kind: 'event', id: back.id, date: back.date } : null)} />
      <h2 className="ch-in__title" tabIndex={-1}>Schedule overlaps</h2>
      {!groups.size && <p className="ch-in__quiet">Every overlap is resolved.</p>}
      {[...groups.values()]
        .sort((a, b) => at(a).localeCompare(at(b)))
        .map(({ e, rows }) => (
          <section key={e.id} className="ch-in__sec">
            <div className="ch-in__sechead">
              <h3>{e.title}</h3>
              <span>
                {dowOf(e.date)} {dayNum(e.date)} · {rangeLabel(e, clock)}
              </span>
            </div>
            <div>
              {rows.map((o) => {
                const other = find(ctx.events, o.withId === e.id ? o.eventId : o.withId);
                return (
                  <button data-ctl="CTL-P006-192" key={o.id} type="button" className="ch-in__need" onClick={() => ctx.go({ kind: 'overlap', id: o.id, from: { kind: 'overlaps', event } })}>
                    <span className="ch-in__ic">
                      <Icon icon={TriangleAlert} size={14} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <b>{o.who === COACH_WHO ? 'Your blocked time' : nameOf(o.who)} overlaps</b>
                      <span>
                        {other?.title ? `${other.title} · ` : ''}
                        {fmtHour(o.from, false, clock)}–{fmtHour(o.to, true, clock)}
                      </span>
                    </span>
                    <Icon icon={ChevronRight} size={14} />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
    </div>
  );
}

export function Overlap({ ctx, id, from: list }: { ctx: InspCtx; id: string; from?: { kind: 'overlaps'; event?: string } }) {
  const nameOf = useNames(ctx.people);
  const toast = useToast();
  const clock = useChClock();
  const o = ctx.overlaps.find((x) => x.id === id);
  const e = o ? find(ctx.events, o.eventId) : undefined;
  const w = o ? find(ctx.events, o.withId) : undefined;
  const len = e && e.start != null && e.end != null ? e.end - e.start : 1;
  const sugg = useMemo(() => (e ? openTimes(ctx.events, e.people, e.date, len, e.id, e.start ?? 15) : []), [ctx.events, e, len]);
  // Open times look at timed events only: someone away for the day is away at every one of them (CAL-C07).
  const away = e ? freeCheck({ events: ctx.events, terms: null, invited: e.people, date: e.date, win: [0, 24], ignoreId: e.id }).away.length : 0;
  const [pick, setPick] = useState(0);
  if (!o || !e || !w) {
    return (
      <div className="ch-in">
        <Back data-ctl="CTL-P006-141" closes={!list} label={list ? 'Overlaps' : 'Today'} onClick={() => ctx.go(list ?? null)} />
        <p className="ch-in__quiet">This overlap is resolved.</p>
      </div>
    );
  }
  // The coach's own blocked time (audit F13): the panel speaks to the coach about their own day.
  const mine = o.who === COACH_WHO;
  const who = mine ? 'You' : nameOf(o.who);
  const prop = sugg[pick];
  const day = dayWindow(ctx.events);
  const from = Math.max(0, Math.floor(Math.min(e.start!, w.start!, prop?.[0] ?? 24)) - 1);
  const to = Math.min(24, Math.ceil(Math.max(e.end!, w.end!, prop?.[1] ?? 0)) + 1);
  const withLabel = w.type === 'class' ? 'Class' : mine ? 'Blocked' : w.title;
  return (
    <div className="ch-in">
      <Back data-ctl="CTL-P006-142" closes={!list} label={list ? 'Overlaps' : 'Today'} onClick={() => ctx.go(list ?? null)} />
      <div className="ch-in__plate" data-tone="amber">
        <div className="ch-in__kick">
          <Badge tone="warning" dot>
            Overlap
          </Badge>
        </div>
        <h2 className="ch-in__title" tabIndex={-1}>{e.title}</h2>
        <div className="ch-cal-sub">
          {dowOf(e.date)} {dayNum(e.date)} · {rangeLabel(e, clock)}
        </div>
      </div>
      <p className="ch-in__note">
        {mine
          ? `You blocked this time${w.title ? ` (${w.title})` : ''} until ${fmtHour(w.end!, true, clock)}. The event overlaps it by ${Math.round((o.to - o.from) * 60)} minutes.`
          : <>
              {who} {w.type === 'class' ? `has ${w.title} until ${fmtHour(w.end!, true, clock)}` : w.noEnd ? `is invited to ${w.title}, which starts at ${fmtHour(w.start!, true, clock)}` : `is invited to ${w.title}, which runs until ${fmtHour(w.end!, true, clock)}`}.{' '}
              {who} would miss {Math.round((o.to - o.from) * 60)} minutes.
            </>}
      </p>
      <div className="ch-in__sec">
        <div className="ch-in__sechead">
          <b>{mine ? 'Your day' : `${who}’s day`}</b>
          <span>Current time and proposal</span>
        </div>
        <Lanes
          from={from}
          to={to}
          prop={prop}
          rows={[
            { who: 'Current', blocks: [{ kind: 'is-ev', s: e.start!, e: e.end!, label: e.title }] },
            { who: withLabel, blocks: [{ kind: w.type === 'class' || mine ? 'is-busy' : 'is-ev', s: w.start!, e: w.end!, label: w.title }, { kind: 'is-overlap', s: o.from, e: o.to, label: '' }] },
          ]}
        />
      </div>
      <div className="ch-in__sec">
        <div className="ch-in__sechead">
          <b>Open times</b>
          <span>{away ? `${away} away all day` : 'No clash found'}</span>
        </div>
        {sugg.length ? (
          <PillGroup<string>
            label="Open times"
            value={String(pick)}
            onChange={(v) => setPick(Number(v))}
            options={sugg.map((s, i) => ({ value: String(i), label: rangeLabel({ allDay: false, start: s[0], end: s[1] }, clock) }))}
          />
        ) : (
          <p className="ch-in__quiet">No open window of the same length between {fmtHour(day[0], true, clock)} and {fmtHour(day[1], true, clock)}. Try another day in the editor.</p>
        )}
      </div>
      <div className="ch-in__sec ch-in__foot">
        <Button data-ctl="CTL-P006-143" variant="primary" disabled={!e.canEdit} onClick={() => ctx.onEdit(e, prop)}>
          Review new time
        </Button>
        <Button data-ctl="CTL-P006-144"
          variant="ghost"
          onClick={() => {
            haptic('select');
            chTrail('calendar overlap kept');
            toast({ title: 'Kept as is', body: `${mine ? 'It still overlaps your blocked time' : `${who} still overlaps`}. Nothing was changed or sent.` });
            ctx.go(null);
          }}
        >
          Keep as is
        </Button>
      </div>
    </div>
  );
}
