'use client';

// A player's own list: what is next, what overlaps, what to accept. Used by CalendarPhone.tsx and summary.tsx.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Clock, MapPin, TriangleAlert } from 'lucide-react';
import { respondToEvent } from '@/app/golf/actions/calendar-events';
import { readRsvpLockCode } from '@/hooks/useRSVP';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/Button';
import { DigitRoll } from '../../ui/DigitRoll';
import { InlineNotice } from '../../ui/Notices';
import { normalise, useAction } from '../../lib/use-action';
import { haptic } from '../../lib/haptics';
import { useChClock } from '../../lib/use-clock';
import { useChMotionMode } from '../../lib/reduced-motion';
import { CH_DUR_MS } from '../../lib/motion';
import { LEAVE, RowFlow } from './flight';
import { ACCEPT_LOCKED, playerOverlapWith } from './inspector';
import type { ChNow } from './views';
import { addDays, dayNum, dowOf, fmtHour, isPastEvent, monthName, playerReplyNeeded, rangeLabel, runDay, type ChCalEvent, type ChCalOverlap } from './model';

type Open = (id: string, date: string) => void;
const mine = (e: ChCalEvent) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited;
const at = (e: ChCalEvent) => e.date + String(Math.round((e.start ?? 0) * 100)).padStart(5, '0');
const byWhen = (a: ChCalEvent, b: ChCalEvent) => at(a).localeCompare(at(b));

/** The team event that is on now, then the next one today, then today's all-day event, then the next one ahead. */
export function nextFor(events: ChCalEvent[], now: ChNow): { e: ChCalEvent; live: boolean } | null {
  const team = events.filter(mine).sort(byWhen);
  const today = team.filter((e) => e.date === now.date);
  const live = today.find((e) => !e.allDay && e.start != null && e.start <= now.hour && (e.end ?? e.start) > now.hour);
  if (live) return { e: live, live: true };
  const soon = today.find((e) => !e.allDay && (e.start ?? 0) > now.hour);
  if (soon) return { e: soon, live: false };
  const allDay = today.find((e) => e.allDay);
  if (allDay) return { e: allDay, live: true };
  // A later day of a run already under way isn't what comes next.
  const e = team.find((x) => x.date > now.date && !(x.span && x.span.from <= now.date));
  return e ? { e, live: false } : null;
}

/** An event that is on: "until 4:30 PM", "until Sat, Dec 12", "all day", "day 1 of 3", or null when its end isn't known. */
function onUntil(e: ChCalEvent, clock: ReturnType<typeof useChClock>): string | null {
  if (e.allDay) {
    const d = runDay(e);
    return d ? `day ${d.n} of ${d.of}` : 'all day';
  }
  if (e.span && e.span.to > e.date) return `until ${dowOf(e.span.to)}, ${monthName(e.span.to).slice(0, 3)} ${dayNum(e.span.to)}`;
  return e.noEnd || e.end == null ? null : `until ${fmtHour(e.end, true, clock)}`;
}

/** The entry an overlap happens on: a run of days has one each, and its first may be over. */
export function clashDay(o: ChCalOverlap, events: ChCalEvent[], now: ChNow): ChCalEvent | undefined {
  const other = events.filter((x) => x.id === o.withId);
  return events.find(
    (e) => e.id === o.eventId && !isPastEvent(e, now) && (!other.length || other.some((x) => x.date === e.date && (x.start ?? 0) < (e.end ?? 24) && (x.end ?? 24) > (e.start ?? 0))),
  );
}

const dayWords = (d: string) => `${dowOf(d)}, ${monthName(d).slice(0, 3)} ${dayNum(d)}`;

/** "in 50 min", "in 2 h 10 min", "tomorrow" or "Fri, Oct 16". */
export function whenFor(e: ChCalEvent, now: ChNow): string {
  if (e.date === now.date) {
    const m = Math.max(1, Math.round(((e.start ?? 0) - now.hour) * 60));
    return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  }
  return e.date === addDays(now.date, 1) ? 'tomorrow' : `${dowOf(e.date)}, ${monthName(e.date).slice(0, 3)} ${dayNum(e.date)}`;
}

/** iPhone: the player's line in the green head. */
export function NextLine({ events, now, onOpen, sure = true }: { events: ChCalEvent[]; now: ChNow; onOpen: Open; /** The weeks ahead were read, so nothing found means nothing coming up. */ sure?: boolean }) {
  const clock = useChClock();
  const n = nextFor(events, now);
  if (!n && !sure) return null;
  if (!n) return <span className="ch-calm-needs__ok ch-calm-next is-none">Nothing coming up</span>;
  const { e, live } = n;
  const when = live
    ? onUntil(e, clock)
    : e.date === now.date
      ? whenFor(e, now)
      : `${whenFor(e, now)}${e.allDay ? '' : `, ${fmtHour(e.start!, true, clock)}`}`;
  return (
    <button data-ctl="CTL-P006-198" type="button" className="ch-calm-attn ch-calm-next ch-num" onClick={() => onOpen(e.id, e.date)}>
      <span className="ch-calm-attn__ic"><Icon icon={Clock} size={15} /></span>
      <span className="ch-calm-next__t">
        <b>{e.title}</b>{' '}
        <span>{[live ? (e.allDay ? 'Today' : 'Now') : 'Next', when].filter(Boolean).join(', ')}</span>
      </span>
      <Icon icon={ChevronRight} size={16} />
    </button>
  );
}

/** Accept from a row or the next card: the same action, words and rules as the event's own Accept (`PlayerReply`). */
export function useAccept(e: ChCalEvent, on: { sent: () => unknown; back: () => void; landed: () => void }) {
  return useAction(
    'calendar.rsvp',
    async () => {
      on.sent();
      let r: Awaited<ReturnType<typeof respondToEvent>>;
      try {
        r = await respondToEvent(e.id, 'accepted');
      } catch (err) {
        on.back();
        throw err;
      }
      const res = r.success ? r : { success: false, error: ACCEPT_LOCKED[readRsvpLockCode(r) ?? ''] ?? r.error };
      if (normalise(res).success) on.landed();
      else on.back();
      return res;
    },
    () => ({ done: `Accepted, ${e.title}`, failed: `Couldn’t accept ${e.title}`, hint: 'It can’t be accepted once it has started.', code: 'CH-6010', about: `accept ${e.id}` }),
  );
}

/** "Accepted" stays this long, then the row leaves (RowFlow) and the page reads again. */
const HOLD = 900;

/** 'sent': no answer yet; 'said': the server took it; 'gone': its row has left, until the page's next read. */
type Step = 'sent' | 'said' | 'gone';

/** The keyboard and VoiceOver were on this row's key: the next row's takes them, or the page's date. */
function passFocus(li: HTMLElement | null) {
  if (!li?.contains(document.activeElement)) return;
  const next = [li.nextElementSibling, li.previousElementSibling].map((x) => x?.querySelector<HTMLElement>('.ch-mt__do .ch-btn, .ch-mt__clash')).find(Boolean);
  // The iPhone's date; on a desk the card above this one, or the page's own title.
  const on = ['.ch-calm-mast h2', '.ch-mynext__open', '.ch-cal-title'].map((s) => document.querySelector<HTMLElement>(s)).find(Boolean);
  (next ?? on)?.focus({ preventScroll: true });
}

function OwedRow({ e, step, onOpen, onStep, onLanded }: { e: ChCalEvent; step?: Step; onOpen: Open; onStep: (e: ChCalEvent, step: Step | null) => void; onLanded: () => void }) {
  const clock = useChClock();
  const li = useRef<HTMLLIElement>(null);
  // An accept the server took, whose row is still here: leaving the page first still reads it again.
  const landing = useRef<{ timer: number; finish: () => void } | null>(null);
  useEffect(
    () => () => {
      const l = landing.current;
      landing.current = null;
      if (!l) return;
      window.clearTimeout(l.timer);
      l.finish();
    },
    [],
  );
  const accept = useAccept(e, {
    sent: () => onStep(e, 'sent'),
    back: () => onStep(e, null),
    landed: () => {
      onStep(e, 'said');
      const end = () => ((landing.current = null), passFocus(li.current), onLanded());
      landing.current = { finish: onLanded, timer: window.setTimeout(end, HOLD) };
    },
  });
  const said = !!step;
  // Stopped waiting: not accepted as far as anyone knows, so the key comes back. A late yes still lands above.
  const run = async () => {
    const r = await accept.run();
    if (!r.success && r.error === 'cancelled') onStep(e, null);
  };
  return (
    <li ref={li} className="ch-mt__li">
      <div>
        <div className="ch-mt__row">
          <button type="button" className="ch-mt__open" data-ctl="CTL-P006-175" onClick={() => onOpen(e.id, e.date)}>
            <b data-ch-sheet-title={e.id}>{e.title}</b>
            <span className="ch-num">
              {dayWords(e.date)}, {e.allDay ? 'all day' : fmtHour(e.start!, true, clock)}
            </span>
          </button>
          <span className="ch-mt__do" data-said={said ? '' : undefined}>
            {/* Never `disabled`: that would drop the keyboard's place, and paint the dead key over "Accepted". */}
            <Button data-ctl="CTL-P006-199" variant="primary" size="sm" aria={{ label: `${said ? 'Accepted' : 'Accept'} ${e.title}` }} onClick={() => !said && void run()}>
              Accept
            </Button>
            <span className="ch-mt__ok" aria-hidden={!said} role="status">
              {said && (<><Icon icon={Check} size={16} />Accepted</>)}
            </span>
          </span>
        </div>
      </div>
    </li>
  );
}

/** The player's card: overlaps first, then events to accept, soonest first, three rows at a time. */
export function MyTasks({ events, overlaps, now, viewerId, onOpen, onRefresh, failed, covered, days = Infinity, quiet }: {
  events: ChCalEvent[];
  overlaps?: ChCalOverlap[];
  now: ChNow;
  viewerId: string | null;
  onOpen: Open;
  onRefresh: () => void;
  /** The replies didn't load. */
  failed?: boolean;
  /** Another notice on the page already says so. */
  covered?: boolean;
  /** How far ahead to look. List looks at everything. */
  days?: number;
  /** Words for when there is nothing (the desktop's panel, the iPhone's List). Without them there is no card. */
  quiet?: string;
}) {
  const clock = useChClock();
  const motion = useChMotionMode();
  const [all, setAll] = useState(false);
  // Accepted here, until the page's next read confirms it.
  const [done, setDone] = useState<Record<string, { e: ChCalEvent; at: Step; /** One read has come in since the row left. */ read?: boolean }>>({});
  const [read, setRead] = useState(events);
  if (read !== events) {
    setRead(events);
    // A read that began before the accept can land after it and still say pending: the row stays gone for that one.
    const owes = (id: string) => events.some((e) => e.id === id && playerReplyNeeded(e, viewerId, now));
    setDone((d) => Object.fromEntries(Object.entries(d).flatMap(([id, v]) => (v.at !== 'gone' ? [[id, v]] : v.read || !owes(id) ? [] : [[id, { ...v, read: true }]]))));
  }
  // The last one accepted: its card leaves as a row does, and the quiet line comes in where it stood.
  const card = useRef<HTMLElement>(null);
  const emptied = useRef(false);
  const leaving = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    if (!emptied.current) return;
    emptied.current = false;
    // Another one was asked meanwhile, so the card stayed: it must not keep the fade's end.
    leaving.current?.cancel();
    leaving.current = null;
    if (motion !== 'off') card.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.fade, easing: 'linear' });
  });
  const until = days === Infinity ? '9999' : addDays(now.date, days);
  const ahead = (e: ChCalEvent) => e.date >= now.date && !isPastEvent(e, now);
  const seen = new Set<string>();
  const asked = events
    .filter((e) => e.type !== 'class' && e.type !== 'busy' && ahead(e) && playerReplyNeeded(e, viewerId, now))
    .sort(byWhen)
    .filter((e) => !seen.has(e.id) && !!seen.add(e.id));
  const owed = asked.filter((e) => e.date < until);
  // Overlaps look a week ahead in every view: a weekly class would otherwise fill the list with one row a week.
  const clash = (overlaps ?? []).map((o) => ({ o, e: clashDay(o, events, now) })).filter((x): x is { o: ChCalOverlap; e: ChCalEvent } => !!x.e && x.e.date < addDays(now.date, 7));
  const room = Math.max(1, 3 - clash.length);
  const rows = [...owed.filter((e) => done[e.id]?.at !== 'gone'), ...Object.values(done).filter((v) => v.at !== 'gone' && !seen.has(v.e.id)).map((v) => v.e)].sort(byWhen);
  const count = useRef(0);
  useLayoutEffect(() => void (count.current = rows.length));
  const more = all ? 0 : Math.max(0, rows.length - room);
  const shown = more ? rows.slice(0, room) : rows;
  const left = owed.filter((e) => !done[e.id]).length;
  // Said only once every accept has landed, and only of the days this card covers.
  const allIn = Object.values(done).some((v) => v.at === 'sent') ? '' : asked.some((e) => e.date >= until && !done[e.id]) ? 'All accepted this week' : 'All accepted';

  const clashRows = clash.map(({ o, e }) => (
    <li key={o.id} className="ch-mt__li">
      <div>
        <button data-ctl="CTL-P006-200" type="button" className="ch-mt__row ch-mt__clash" onClick={() => onOpen(e.id, e.date)}>
          <span className="ch-mt__open">
            <b>{e.title}</b>
            <span className="ch-num"><Icon icon={TriangleAlert} size={14} />{playerOverlapWith(events, o)}, {dowOf(e.date)} {fmtHour(o.from, true, clock)}</span>
          </span>
          <Icon icon={ChevronRight} size={17} />
        </button>
      </div>
    </li>
  ));
  if (failed) {
    // Overlaps come from the events, which did load, so they still show.
    return (
      <>
        {!covered && (
          <div className="ch-mt ch-mt--note">
            <InlineNotice code="CH-6204" title="Replies didn’t load." body="Events to accept show here once they do." onRetry={onRefresh} />
          </div>
        )}
        {clash.length > 0 && (
          <section className="ch-mt" aria-label="Needs your attention">
            <div className="ch-mt__h">
              <h3>Needs you</h3>
            </div>
            <ul>{clashRows}</ul>
          </section>
        )}
      </>
    );
  }
  if (!rows.length && !clash.length) return quiet ? <section ref={card} className="ch-mt is-quiet"><p><i aria-hidden="true"><Icon icon={Check} size={16} /></i>{quiet}</p></section> : null;
  const heading = clash.length ? 'Needs you' : 'To accept';
  return (
    <section ref={card} className="ch-mt" aria-label={clash.length ? 'Needs your attention' : 'To accept'}>
      <div className="ch-mt__h">
        <h3>{heading}</h3>
        <span className="ch-num">{left ? (<><DigitRoll value={String(left)} /> to accept</>) : clash.length ? '' : allIn}</span>
      </div>
      <ul>
        {clashRows}
        {shown.map((e) => (
          <OwedRow
            key={e.id}
            e={e}
            onOpen={onOpen}
            step={done[e.id]?.at}
            onStep={(x, step) => setDone(({ [x.id]: _was, ...rest }) => (step ? { ...rest, [x.id]: { e: x, at: step } } : rest))}
            onLanded={() => {
              // Counted as it lands: the page may have read again since the tap.
              const last = count.current === 1 && !clash.length;
              const end = () => {
                emptied.current = last;
                setDone((d) => ({ ...d, [e.id]: { e, at: 'gone' } }));
                onRefresh();
              };
              const out = (leaving.current = last && !quiet && motion !== 'off' ? card.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE, easing: 'linear', fill: 'forwards' }) ?? null : null);
              if (out) out.onfinish = end;
              else end();
            }}
          />
        ))}
        <RowFlow of=".ch-mt__li" as="li" reduced={motion !== 'full'} />
      </ul>
      {more > 0 && (
        <button data-ctl="CTL-P006-201" type="button" className="ch-mt__more" onClick={() => (haptic('select'), setAll(true))}>
          Show {more} more to accept
        </button>
      )}
    </section>
  );
}

/** Desktop: the green card at the top of the player's side panel is their next event. */
export function MyNext({ events, now, viewerId, onOpen, onRefresh, sure = true }: { /** The weeks ahead were read, so nothing found means nothing coming up. */ sure?: boolean; events: ChCalEvent[]; now: ChNow; viewerId: string | null; onOpen: Open; onRefresh: () => void }) {
  const n = nextFor(events, now);
  if (!n && !sure) return null;
  if (!n) {
    return (
      <div className="ch-in__today ch-mynext">
        <h2 className="ch-in__title" data-ch-code="CH-6302">No events coming up</h2>
        <p className="ch-mynext__m">Events your coach invites you to show here.</p>
      </div>
    );
  }
  return <NextCard key={n.e.id} {...n} now={now} viewerId={viewerId} onOpen={onOpen} onRefresh={onRefresh} />;
}

function NextCard({ e, live, now, viewerId, onOpen, onRefresh }: { e: ChCalEvent; live: boolean; now: ChNow; viewerId: string | null; onOpen: Open; onRefresh: () => void }) {
  const clock = useChClock();
  const [sent, setSent] = useState(false);
  // The server's own answer always wins: asked again while this card is up, it asks again.
  const current = viewerId ? e.rsvp[viewerId] : undefined;
  useEffect(() => setSent(false), [current]);
  // Accept becomes a word, so a focus that was on it goes with it, as in the open event.
  const card = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  useLayoutEffect(() => {
    if (!sent || !held.current || document.activeElement !== document.body) return;
    card.current?.querySelector<HTMLElement>('.ch-mynext__yes')?.focus({ preventScroll: true });
  }, [sent]);
  const accept = useAccept(e, {
    sent: () => (held.current = !!card.current?.contains(document.activeElement)),
    back: () => {},
    landed: () => (setSent(true), onRefresh()),
  });
  const owed = !sent && playerReplyNeeded(e, viewerId, now);
  const yes = sent || (!!viewerId && e.rsvp[viewerId] === 'accepted');
  return (
    <div ref={card} className="ch-in__today ch-mynext">
      <div className="ch-in__kick">
        <span>{live ? (e.allDay ? 'Today' : 'Now') : 'Next'}</span>
        <span className="ch-num">{live ? onUntil(e, clock) : whenFor(e, now)}</span>
      </div>
      <button data-ctl="CTL-P006-202" type="button" className="ch-mynext__open" onClick={() => onOpen(e.id, e.date)}>
        <h2 className="ch-in__title">{e.title}</h2>
        <span className="ch-num"><Icon icon={Clock} size={16} />{rangeLabel(e, clock)}</span>
        {e.location && <span><Icon icon={MapPin} size={16} />{e.location}</span>}
      </button>
      {owed ? (
        <Button data-ctl="CTL-P006-203" variant="secondary" leftIcon={Check} busy={accept.pending} onClick={() => void accept.run()}>
          Accept
        </Button>
      ) : yes ? (
        <span className="ch-mynext__yes" tabIndex={-1}><Icon icon={Check} size={16} />Accepted</span>
      ) : null}
    </div>
  );
}
