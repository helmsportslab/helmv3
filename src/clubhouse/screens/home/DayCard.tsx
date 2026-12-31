'use client';

import type { ChYearKey } from '../../lib/class-year';
import { Flag, MessageSquare, Navigation, Sunset, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ChAgendaRow, ChHomeEvent, ChLatestRound } from '../../data/home';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { formatToPar } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { chTrail } from '../../lib/track';
import type { ChClock } from '../../lib/clock-cookie';
import { useChClock, useChClockText } from '../../lib/use-clock';
import { restyleClock } from '../../lib/clock-format';
import { useMarkReader } from '../../lib/use-change-marks';
import { WasValue } from '../../ui/WasValue';
import type { ChHomeChange } from './change-rows';
import { rebuiltHref } from '../../shell/nav';
import { LinkPending } from '../../shell/LinkPending';
import { TYPE_LABEL } from '../calendar/model';
import { TYPE_ICON } from '../calendar/views';
import { messagesPrefillHref } from '../messages/prefill';
import { sunTimes, type LatLng } from '../../lib/sun';
import { agendaDetail } from './agenda-clock';
import { CALENDAR, eventHref, whenLabel } from './event-links';
import { nudgeDraft } from './nudge-draft';
import { firstName } from '../../lib/names';
import { pluralWord } from '../../lib/plural';

/**
 * The coach's phone Home as one living card (owner-approved phone concept, board 1 "The day, not a dashboard"): the
 * next thing that matters, which changes as the day moves. An event under way or next; once today's events are over
 * and rounds came in today, the day's recap. Desktop keeps its dashboard.
 */
export type ChDayPhase = { kind: 'event'; e: ChHomeEvent; live: boolean } | { kind: 'recap'; rounds: ChLatestRound[] } | null;

const timedLive = (e: ChHomeEvent, t: number) => !e.allDay && Date.parse(e.startIso) <= t && (e.endIso ? Date.parse(e.endIso) : Date.parse(e.startIso)) > t;
const over = (e: ChHomeEvent, t: number) => !e.allDay && (e.endIso ? Date.parse(e.endIso) : Date.parse(e.startIso)) <= t;

/**
 * What the card holds. `today` is the team-local date. Before the clock is known (`now` null), the loader's next event.
 * The recap needs both: nothing left today, and a round played today among the latest rounds.
 */
export function dayPhase(next: ChHomeEvent | null, todays: ChHomeEvent[], rounds: ChLatestRound[], now: Date | null, today: string | null): ChDayPhase {
  const t = now?.getTime();
  if (t != null) {
    const live = todays.find((e) => timedLive(e, t));
    if (live) return { kind: 'event', e: live, live: true };
    const leftToday = todays.some((e) => !e.allDay && !over(e, t));
    const posted = today ? rounds.filter((r) => r.date === today) : [];
    if (!leftToday && posted.length && (!next || next.date !== today)) return { kind: 'recap', rounds: posted };
  }
  return next ? { kind: 'event', e: next, live: t != null && timedLive(next, t) } : null;
}

const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });

/** Off-site events only: "Practice green" is not a place a maps app can find. A plain link, no maps API (D1-2). */
const DIRECTIONS = new Set<ChHomeEvent['type']>(['qualifier', 'tournament', 'travel']);
export const directionsHref = (e: ChHomeEvent) => (e.location && DIRECTIONS.has(e.type) ? `https://maps.apple.com/?q=${encodeURIComponent(e.location)}` : null);

export function DayCard({ phase, now, today, onOpenRound, years }: { years?: Record<string, ChYearKey>; phase: Exclude<ChDayPhase, null>; now: Date | null; today: string | null; onOpenRound: (r: ChLatestRound) => void }) {
  return phase.kind === 'recap' ? <Recap rounds={phase.rounds} onOpen={onOpenRound} /> : <EventCard years={years} e={phase.e} live={phase.live} now={now} today={today} />;
}

function EventCard({ e, live, now, today, years }: { e: ChHomeEvent; live: boolean; now: Date | null; today: string | null; years?: Record<string, ChYearKey> }) {
  const t = useChClockText();
  const when = whenLabel(e, now);
  const people = e.invitees ?? [];
  const awaiting = e.awaiting ?? [];
  const end = e.rangeLabel.split(' – ')[1];
  const kicker = e.allDay ? `${e.date === today ? 'Today' : WEEKDAY.format(new Date(`${e.date}T12:00:00Z`))} · all day` : live ? `Now${end ? ` · until ${t(end)}` : ''}` : `Next up · ${t(e.startLabel)}`;
  const open = (h: string | null) => (h ? rebuiltHref(h) : null);
  const nudge = awaiting.length ? open(messagesPrefillHref({ players: awaiting.map((p) => p.id), draft: nudgeDraft(e, today), title: e.title })) : null;
  const message = !nudge && e.inviteeIds?.length ? open(messagesPrefillHref({ players: e.inviteeIds, draft: '', title: e.title })) : null;
  const directions = directionsHref(e);
  return (
    <section className={'ch-hm-next ch-hm-day' + (live ? ' is-live' : '')} aria-labelledby="ch-hm-day-t">
      <span className="ch-hm-next__k">
        <span className="ch-hm-next__type">
          <Icon icon={TYPE_ICON[e.type]} size={13} />
          {/* The lane names the type and leaves the time to the line under the title (06 §11.1). A trip spans days: its
              when-label carries leaving or "On the road" (F-0001), so the kicker names the type, never "Friday · all day". */}
          {e.trip || (!live && !e.allDay) ? TYPE_LABEL[e.type] : kicker}
        </span>
        <span className={'ch-hm-next__when ch-num' + (when.soon ? ' is-soon' : '')}>{t(when.text)}</span>
      </span>
      <h2 id="ch-hm-day-t">
        {/* The title opens the event; its press area covers the card, under the actions. */}
        <Link data-ctl="CTL-P002-009" href={eventHref(e)} className="ch-hm-day__open" onClick={() => chTrail('home open next event')}>
          {e.title}
        </Link>
      </h2>
      <p className="ch-num">{[e.trip ? e.rangeLabel : live || e.allDay ? null : t(e.rangeLabel), e.location ?? TYPE_LABEL[e.type]].filter(Boolean).join(' · ')}</p>
      {e.invitees && people.length > 0 && (
        <span className="ch-hm-next__f ch-hm-day__people">
          <span className="ch-hm-stack ch-hm-day__stack" aria-hidden="true">
            {people.slice(0, 4).map((n, i) => {
              // Ids and names line up only when every invitee has a name (`going`'s own test); otherwise name-only coins.
              const id = e.inviteeIds && e.inviteeIds.length === people.length ? e.inviteeIds[i] : undefined;
              return <Avatar key={n} name={n} id={id} size="sm" year={id ? (years?.[id] ?? null) : null} />;
            })}
          </span>
          <span className="ch-hm-next__rsvp ch-num">
            {e.going != null ? (
              <>
                <b>{e.going}</b> of {people.length} accepted
              </>
            ) : (
              `${people.length} invited`
            )}
            {awaiting.length === 1 && ` · ${awaiting[0]!.label ?? firstName(awaiting[0]!.name)} hasn’t accepted`}
            {awaiting.length > 1 && ` · ${awaiting.length} not accepted`}
          </span>
        </span>
      )}
      {(nudge || message || directions) && (
        <span className="ch-hm-day__acts">
          {nudge && (
            <Link data-ctl="CTL-P002-010" href={nudge} className="ch-hm-day__act is-primary" data-ch-press="" onClick={() => chTrail('home nudge')}>
              <Icon icon={MessageSquare} size={16} />
              {awaiting.length === 1 ? `Nudge ${firstName(awaiting[0]!.name)}` : `Nudge ${awaiting.length}`}
            </Link>
          )}
          {message && (
            <Link data-ctl="CTL-P002-011" href={message} className="ch-hm-day__act is-primary" data-ch-press="" onClick={() => chTrail('home message invitees')}>
              <Icon icon={MessageSquare} size={16} />
              Message
            </Link>
          )}
          {directions && (
            <a data-ctl="CTL-P002-012" href={directions} className="ch-hm-day__act" target="_blank" rel="noopener noreferrer" data-ch-press="">
              <Icon icon={Navigation} size={16} />
              Directions
            </a>
          )}
        </span>
      )}
      <LinkPending />
    </section>
  );
}

function Recap({ rounds, onOpen }: { rounds: ChLatestRound[]; onOpen: (r: ChLatestRound) => void }) {
  return (
    <section className="ch-hm-next ch-hm-day is-recap" aria-labelledby="ch-hm-day-t">
      <span className="ch-hm-next__k">
        <span className="ch-hm-next__type">
          <Icon icon={Flag} size={13} />
          Today · the day’s rounds
        </span>
        <span className="ch-hm-next__when ch-num">{rounds.length} posted</span>
      </span>
      <h2 id="ch-hm-day-t">{rounds.length === 1 ? `${firstName(rounds[0]!.playerName)} posted a round` : `${rounds.length} rounds came in today`}</h2>
      <ul className="ch-hm-day__rounds">
        {rounds.map((r) => (
          <li key={r.id}>
            <button data-ctl="CTL-P002-013" type="button" onClick={() => (chTrail('home open round'), onOpen(r))}>
              <span>{r.playerName}</span>
              <b className="ch-num">
                {r.score} <em>{formatToPar(r.toPar)}</em>
              </b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One row of the time rail that isn't a team event today: the sunset, a competition later in the week. */
export interface ChRailExtra {
  key: string;
  /** Sort position: minutes after today's midnight; later days sort after today. */
  at: number;
  time: string;
  title: string;
  sub?: string | null;
  mark: 'sun' | 'competition';
  href?: string;
}

/**
 * "Later today": the day after the card, on Today's rail. Events under way or ahead (the card's own is left out), then
 * `extras` in time order (the sunset from the global light once it lands; a competition later this week).
 */
export function LaterToday({ todays, cardId, now, extras }: { todays: ChHomeEvent[]; cardId: string | null; now: Date | null; extras: ChRailExtra[] }) {
  const t12 = useChClockText();
  const t = now?.getTime();
  const rows: Array<{ key: string; at: number; node: ReactNode }> = todays
    .filter((e) => e.id !== cardId && (t == null || !over(e, t)))
    .map((e) => ({
      key: e.id,
      at: e.allDay ? -1 : minutesOf(e.startIso, e.timezone),
      node: (
        <Link data-ctl="CTL-P002-014" href={eventHref(e)} className="ch-hm-tl__a">
          <span className="ch-hm-tl__t ch-num">{e.allDay ? 'All day' : t12(e.startLabel).replace(/\s?[AP]M$/, '')}</span>
          <span className="ch-hm-tl__rail" aria-hidden="true">
            <i className={`is-${e.type}`} />
          </span>
          <span className="ch-hm-tl__b">
            <b>{e.title}</b>
            {e.location && <span>{e.location}</span>}
          </span>
          {e.conflict && (
            <span className="ch-hm-tl__w" title="Overlaps another event">
              <Icon icon={TriangleAlert} size={13} />
              <span className="ch-sr-only">Overlaps another event</span>
            </span>
          )}
        </Link>
      ),
    }));
  for (const x of extras) {
    const body = (
      <>
        <span className="ch-hm-tl__t ch-num">{x.time}</span>
        <span className="ch-hm-tl__rail" aria-hidden="true">
          <i className={x.mark === 'sun' ? 'is-sun' : 'is-qualifier'} />
        </span>
        <span className="ch-hm-tl__b">
          <b>{x.title}</b>
          {x.sub && <span>{x.sub}</span>}
        </span>
        {x.mark === 'sun' && (
          <span className="ch-hm-tl__w is-sun" aria-hidden="true">
            <Icon icon={Sunset} size={14} />
          </span>
        )}
      </>
    );
    rows.push({
      key: x.key,
      at: x.at,
      node: x.href ? (
        <Link data-ctl="CTL-P002-015" href={x.href} className="ch-hm-tl__a">
          {body}
        </Link>
      ) : (
        <span className="ch-hm-tl__a">{body}</span>
      ),
    });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a.at - b.at);
  const todayRows = rows.some((r) => r.at < 24 * 60);
  return (
    <section className="ch-hm-sec ch-hm-later" aria-labelledby="ch-hm-later">
      <div className="ch-hm-sec__h">
        <h2 id="ch-hm-later">{todayRows ? 'Later today' : 'Coming up'}</h2>
        <Link data-ctl="CTL-P002-016" href={CALENDAR} className="ch-hm-link">
          Calendar
        </Link>
      </div>
      <ol className="ch-hm-tl">
        {rows.map((r) => (
          <li key={r.key} className="ch-hm-tl__r">
            {r.node}
          </li>
        ))}
      </ol>
    </section>
  );
}

function minutesOf(iso: string, timeZone?: string): number {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso))) p[x.type] = x.value;
  return Number(p.hour) * 60 + Number(p.minute);
}

/**
 * The sunset row (concept board 1): today's sunset at the team's place (the global light's sun, lib/sun.ts sunTimes),
 * while it is still ahead; its line says when the light turns golden. Nothing after sunset, or where the sun doesn't set.
 */
export function sunsetExtra(today: string | null, now: Date | null, place: { place: LatLng; timeZone: string }, clock: ChClock = '12'): ChRailExtra[] {
  if (!today || !now) return [];
  const { sunset, goldenStart } = sunTimes(today, place.place, place.timeZone);
  if (sunset === null || sunset <= now.getTime()) return [];
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: place.timeZone, hour: clock === '24' ? '2-digit' : 'numeric', minute: '2-digit', ...(clock === '24' ? { hourCycle: 'h23' as const } : {}) });
  const short = (ms: number) => fmt.format(ms).replace(/\s?[AP]M$/, '');
  return [
    {
      key: 'sunset',
      at: minutesOf(new Date(sunset).toISOString(), place.timeZone),
      time: short(sunset),
      title: 'Sunset',
      sub: goldenStart && goldenStart > now.getTime() ? `Golden hour from ${short(goldenStart)}` : 'Last light on the range',
      mark: 'sun',
    },
  ];
}

/** A competition later this week, for the rail: after today, so it sorts below today's rows. */
export function competitionExtra(row: Pick<ChAgendaRow, 'id' | 'timeLabel' | 'title' | 'detail' | 'hm' | 'when'> | undefined, clock: ChClock = '12'): ChRailExtra[] {
  if (!row) return [];
  return [{ key: `comp-${row.id}`, at: 24 * 60 + 1, time: row.timeLabel, title: row.title, sub: agendaDetail(row, clock), mark: 'competition', href: `${CALENDAR}?event=${row.id}` }];
}

/**
 * "Since you last looked": what changed in data Home already loads, since this device last showed Home. Rounds posted
 * that weren't among the latest last time, and replies to the card's event. Kept on this device only (a convenience,
 * not a record). Nothing on the first visit, nothing on the server, and nothing when nothing changed.
 */
const SEEN_KEY = 'ch.home.seen.v1';
export interface Seen {
  rounds: string[];
  event: { id: string; going: number } | null;
  /** P-14: the change sessions this device has shown (older stored values have none). */
  changes?: string[];
}
export interface ChSinceChip {
  key: string;
  big: string;
  /** A schedule change's lead as a 24-hour clock reads it ("16:00"). */
  hm?: string;
  /** A cancelled event's old start, struck. */
  struck?: boolean;
  /** The edit session this row tells of, for its strike. */
  changeId?: string;
  /** The row's second line (a schedule change: what it was, when, who). */
  meta?: string;
  /** The figure's under-par part, shown in the under-par gain (MOTION-AND-VISUAL 4.7). */
  toPar?: { text: string; under: boolean };
  label: string;
  round?: ChLatestRound;
  href?: string;
}

/** The most schedule changes the section lists before one row says how many more. */
const MAX_CHANGE_ROWS = 3;

/**
 * Pure: the chips between what was seen and what is here now. A schedule change (P-14) leads, since a change to the plan
 * outranks a posted round: other people's live changes this device has not shown yet and the player has not cleared with
 * Got it, newest first, three at most and then one row for the rest.
 */
export function sinceChips(prev: Seen | null, rounds: ChLatestRound[], event: ChHomeEvent | null, changes: ChHomeChange[] = [], cleared: (changeId: string) => boolean = () => false): ChSinceChip[] {
  if (!prev) return [];
  const fresh = changes.filter((c) => !(prev.changes ?? []).includes(c.changeId) && !cleared(c.changeId));
  const changeChips: ChSinceChip[] = fresh.slice(0, MAX_CHANGE_ROWS).map((c) => ({
    key: `c-${c.changeId}`,
    big: c.lead.text,
    ...(c.lead.hm ? { hm: c.lead.hm } : {}),
    ...(c.lead.struck ? { struck: true } : {}),
    changeId: c.changeId,
    label: c.title,
    meta: c.meta,
    href: `${CALENDAR}?date=${c.date}&event=${c.eventId}`,
  }));
  if (fresh.length > MAX_CHANGE_ROWS) {
    const more = fresh.length - MAX_CHANGE_ROWS;
    changeChips.push({ key: 'c-more', big: `+${more}`, label: `${more} more ${pluralWord(more, 'change')} · Calendar`, href: CALENDAR });
  }
  const chips: ChSinceChip[] = changeChips;
  chips.push(...rounds
    .filter((r) => !prev.rounds.includes(r.id))
    .map((r) => ({ key: `r-${r.id}`, big: String(r.score), toPar: r.toPar != null ? { text: formatToPar(r.toPar), under: r.toPar < 0 } : undefined, label: `${r.shortName ?? firstName(r.playerName)} posted`, round: r })));
  if (event && event.going != null && prev.event?.id === event.id && event.going > prev.event.going) {
    const more = event.going - prev.event.going;
    chips.push({ key: `e-${event.id}`, big: `+${more}`, label: `Accepted · ${event.title}`, href: eventHref(event) });
  }
  return chips;
}

function readSeen(): Seen | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && Array.isArray((v as Seen).rounds) ? ({ ...(v as Seen), changes: Array.isArray((v as Seen).changes) ? (v as Seen).changes : [] }) : null;
  } catch {
    // Storage blocked or an old value that no longer parses: no chips this visit.
    return null;
  }
}

/** Out of Home this long, the next opening is a new visit; sooner, it is the same one (a reload, or a tab away and back). */
const VISIT_GAP_MS = 30 * 60_000;
const VISIT_KEY = 'ch.home.visit.v1';

/**
 * The last look this visit compares with. The stored look moves on each time Home draws, so a second opening within one visit
 * would find nothing new and the list would be gone; the look the visit began with is kept beside it, for this visit only.
 */
export function visitSeen(now: number = Date.now()): Seen | null {
  try {
    const raw = sessionStorage.getItem(VISIT_KEY);
    const visit = raw ? (JSON.parse(raw) as { at?: unknown; seen?: Seen | null }) : null;
    const same = typeof visit?.at === 'number' && now - visit.at < VISIT_GAP_MS;
    const seen = same ? (visit!.seen ?? null) : readSeen();
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ at: now, seen }));
    return seen;
  } catch {
    // Storage blocked or a value that no longer parses: compare with the last look, as before.
    return readSeen();
  }
}

/**
 * What this device stores as its last look, or null to leave the stored one as it is. A part whose read failed keeps its
 * last look (its ids from `prev`): storing the empty list a failed read gives would show every one of its items as new on
 * the next visit. With no last look stored yet, nothing is stored while a part has failed, so the first look that counts
 * is one where every part answered.
 */
export function nextSeen(
  prev: Seen | null,
  rounds: ChLatestRound[],
  event: ChHomeEvent | null,
  changes: ChHomeChange[],
  failed: { rounds?: boolean; changes?: boolean },
): Seen | null {
  if (!prev && (failed.rounds || failed.changes)) return null;
  return {
    rounds: failed.rounds && prev ? prev.rounds : rounds.map((r) => r.id),
    event: event && event.going != null ? { id: event.id, going: event.going } : null,
    changes: failed.changes && prev ? (prev.changes ?? []) : changes.map((c) => c.changeId),
  };
}

/** A stable empty list: a fresh `[]` default would re-run the effect below on every render. */
const NO_CHANGES: ChHomeChange[] = [];

/**
 * P-14, "Since you last looked": what changed since this device last looked. `roundsError` and `changesError`: that part's
 * read failed, so its last look is kept (nextSeen). The changes failing also says so here (CH-2224), with Try again, or
 * only its title under the page's notice (`covered`, CH-1209); a section that hid would read as nothing having changed.
 */
export function SinceYouLooked({
  rounds,
  event,
  changes = NO_CHANGES,
  roundsError = false,
  changesError = false,
  covered = false,
  onOpenRound,
}: {
  rounds: ChLatestRound[];
  event: ChHomeEvent | null;
  changes?: ChHomeChange[];
  roundsError?: boolean;
  changesError?: boolean;
  covered?: boolean;
  onOpenRound: (r: ChLatestRound) => void;
}) {
  // Read once, after mount; the snapshot survives StrictMode's second effect, which would otherwise read the write.
  const prev = useRef<Seen | null | undefined>(undefined);
  const [chips, setChips] = useState<ChSinceChip[]>([]);
  const read = useMarkReader();
  const clock = useChClock();
  // Before paint: on a page reached inside the app the section is there from the first frame and never pushes Up next down.
  useLayoutEffect(() => {
    if (prev.current === undefined) prev.current = visitSeen();
    setChips(sinceChips(prev.current, rounds, event, changes, (id) => read(id).got));
    const seen = nextSeen(prev.current, rounds, event, changes, { rounds: roundsError, changes: changesError });
    if (!seen) return;
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Private mode or full storage: the chips just don't appear next time.
    }
  }, [rounds, event, changes, read, roundsError, changesError]);
  if (!chips.length && !changesError) return null;
  return (
    <section className="ch-hm-sec ch-hm-since" aria-labelledby="ch-hm-since">
      <div className="ch-hm-sec__h">
        <h2 id="ch-hm-since">Since you last looked</h2>
      </div>
      {changesError && <RefreshNotice code="CH-2224" title="Recent schedule changes didn’t load" body="Your events are safe. Try again." covered={covered} />}
      {/* The cardless pass (owner, 2026-10-08): Ledger rows on the canvas, the figure where Later today keeps its time, so
          the titles of the two lists stand on one line; not a sideways rail of filled tiles. */}
      {chips.length > 0 && (
        <LedgerList className="ch-hm-since__l">
          {chips.map((c) => {
            const figure = clock === '24' && c.hm ? c.hm : c.big;
            const lead = (
              <b className="ch-hm-since__fig ch-num">
                {c.struck && c.changeId ? <WasValue changeId={c.changeId}>{figure}</WasValue> : figure}
                {c.toPar && <em className={c.toPar.under ? 'is-under' : undefined}> {c.toPar.text}</em>}
              </b>
            );
            return c.round ? (
              <LedgerRow data-ctl="CTL-P002-017" key={c.key} className="ch-hm-since__c" lead={lead} title={c.label} meta={c.round.meta.split(' · ').slice(0, 2).join(' · ') || undefined} onClick={() => (haptic('select'), onOpenRound(c.round!))} />
            ) : (
              <LedgerRow data-ctl="CTL-P002-018" key={c.key} className="ch-hm-since__c" lead={lead} title={c.label} meta={c.meta ? restyleClock(c.meta, clock) : undefined} href={c.href ?? CALENDAR} />
            );
          })}
        </LedgerList>
      )}
    </section>
  );
}
