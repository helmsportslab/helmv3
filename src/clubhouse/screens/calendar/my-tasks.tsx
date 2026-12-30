'use client';

// A player's own list: what is next, what overlaps, what to accept. Used by CalendarPhone.tsx and summary.tsx.
import { useState } from 'react';
import { Check, ChevronRight, Clock, MapPin, TriangleAlert } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { DigitRoll } from '../../ui/DigitRoll';
import { InlineNotice } from '../../ui/Notices';
import { haptic } from '../../lib/haptics';
import { useChClock } from '../../lib/use-clock';
import { playerOverlapWith } from './inspector';
import type { ChNow } from './views';
import { addDays, dayNum, dowOf, fmtHour, isPastEvent, monthName, playerReplyNeeded, rangeLabel, type ChCalEvent, type ChCalOverlap } from './model';

type Open = (id: string, date: string) => void;
const mine = (e: ChCalEvent) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited;
const at = (e: ChCalEvent) => e.date + String(Math.round((e.start ?? 0) * 100)).padStart(5, '0');
const byWhen = (a: ChCalEvent, b: ChCalEvent) => at(a).localeCompare(at(b));

/** The team event that is on now, or the next one ahead. */
export function nextFor(events: ChCalEvent[], now: ChNow): { e: ChCalEvent; live: boolean } | null {
  const team = events.filter(mine).sort(byWhen);
  const live = team.find((e) => e.date === now.date && !e.allDay && e.start != null && e.start <= now.hour && (e.end ?? e.start) > now.hour);
  if (live) return { e: live, live: true };
  const e = team.find((x) => (x.date === now.date ? !x.allDay && (x.start ?? 0) > now.hour : x.date > now.date));
  return e ? { e, live: false } : null;
}

/** "in 50 min", "in 2 h 10 min", "tomorrow" or "Fri, Oct 16". */
export function whenFor(e: ChCalEvent, now: ChNow): string {
  if (e.date === now.date) {
    const m = Math.max(1, Math.round(((e.start ?? 0) - now.hour) * 60));
    return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  }
  return e.date === addDays(now.date, 1) ? 'tomorrow' : `${dowOf(e.date)}, ${monthName(e.date).slice(0, 3)} ${dayNum(e.date)}`;
}

/** iPhone: the player's line in the green head. */
export function NextLine({ events, now, onOpen }: { events: ChCalEvent[]; now: ChNow; onOpen: Open }) {
  const clock = useChClock();
  const n = nextFor(events, now);
  if (!n) return <span className="ch-calm-needs__ok ch-calm-next is-none">Nothing coming up</span>;
  const { e, live } = n;
  const when = live
    ? `until ${fmtHour(e.end ?? e.start!, true, clock)}`
    : e.date === now.date
      ? whenFor(e, now)
      : `${whenFor(e, now)}${e.allDay ? '' : `, ${fmtHour(e.start!, true, clock)}`}`;
  return (
    <button type="button" className="ch-calm-attn ch-calm-next ch-num" aria-label={`${live ? 'Now' : 'Next'}: ${e.title}, ${when}`} onClick={() => onOpen(e.id, e.date)}>
      <span className="ch-calm-attn__ic"><Icon icon={Clock} size={15} /></span>
      <span className="ch-calm-next__t">
        <b>{e.title}</b>
        <span>{live ? 'Now, ' : 'Next, '}{when}</span>
      </span>
      <Icon icon={ChevronRight} size={16} />
    </button>
  );
}

function OwedRow({ e, onOpen }: { e: ChCalEvent; onOpen: Open }) {
  const clock = useChClock();
  return (
    <li className="ch-mt__li">
      <div>
        <div className="ch-mt__row">
          <button type="button" className="ch-mt__open" data-ctl="CTL-P006-175" onClick={() => onOpen(e.id, e.date)}>
            <b data-ch-sheet-title={e.id}>{e.title}</b>
            <span className="ch-num">
              {dowOf(e.date)}, {monthName(e.date).slice(0, 3)} {dayNum(e.date)}, {e.allDay ? 'all day' : fmtHour(e.start!, true, clock)}
            </span>
          </button>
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
  /** Words for the desktop panel when there is nothing. The iPhone shows no card then. */
  quiet?: string;
}) {
  const clock = useChClock();
  const [all, setAll] = useState(false);
  const until = days === Infinity ? '9999' : addDays(now.date, days);
  const inside = (e?: ChCalEvent): e is ChCalEvent => !!e && e.date >= now.date && e.date < until && !isPastEvent(e, now);
  const seen = new Set<string>();
  const owed = events
    .filter((e) => e.type !== 'class' && e.type !== 'busy' && inside(e) && playerReplyNeeded(e, viewerId, now))
    .sort(byWhen)
    .filter((e) => !seen.has(e.id) && !!seen.add(e.id));
  const clash = (overlaps ?? []).map((o) => ({ o, e: events.find((x) => x.id === o.eventId) })).filter((x): x is { o: ChCalOverlap; e: ChCalEvent } => inside(x.e));
  const room = Math.max(1, 3 - clash.length);
  const more = all ? 0 : Math.max(0, owed.length - room);

  if (failed) {
    if (covered) return null;
    return (
      <div className="ch-mt ch-mt--note">
        <InlineNotice code="CH-6204" title="Replies didn’t load." body="Events to accept show here once they do." onRetry={onRefresh} covered={covered} />
      </div>
    );
  }
  if (!owed.length && !clash.length) return quiet ? <section className="ch-mt is-quiet"><p>{quiet}</p></section> : null;
  const heading = clash.length ? 'Needs you' : 'To accept';
  return (
    <section className="ch-mt" aria-label={clash.length ? 'Needs your attention' : 'To accept'}>
      <div className="ch-mt__h">
        <h3>{heading}</h3>
        <span className="ch-num">{owed.length ? (<><DigitRoll value={String(owed.length)} /> to accept</>) : ''}</span>
      </div>
      <ul>
        {clash.map(({ o, e }) => (
          <li key={o.id} className="ch-mt__li">
            <div>
              <button type="button" className="ch-mt__row ch-mt__clash" onClick={() => onOpen(e.id, e.date)}>
                <span className="ch-mt__open">
                  <b>{e.title}</b>
                  <span className="ch-num"><Icon icon={TriangleAlert} size={14} />{playerOverlapWith(events, o)}, {dowOf(e.date)} {fmtHour(o.from, true, clock)}</span>
                </span>
                <Icon icon={ChevronRight} size={17} />
              </button>
            </div>
          </li>
        ))}
        {(more ? owed.slice(0, room) : owed).map((e) => (
          <OwedRow key={e.id} e={e} onOpen={onOpen} />
        ))}
      </ul>
      {more > 0 && (
        <button type="button" className="ch-mt__more" onClick={() => (haptic('select'), setAll(true))}>
          Show {more} more to accept
        </button>
      )}
    </section>
  );
}

/** Desktop: the green card at the top of the player's side panel is their next event. `onRefresh` is for an accept from the card, which isn't here yet. */
export function MyNext({ events, now, viewerId, onOpen }: { events: ChCalEvent[]; now: ChNow; viewerId: string | null; onOpen: Open; onRefresh: () => void }) {
  const n = nextFor(events, now);
  if (!n) {
    return (
      <div className="ch-in__today ch-mynext">
        <h2 className="ch-in__title" data-ch-code="CH-6302">Nothing coming up</h2>
        <p className="ch-mynext__m">Events your coach invites you to show here.</p>
      </div>
    );
  }
  return <NextCard key={n.e.id} {...n} now={now} viewerId={viewerId} onOpen={onOpen} />;
}

function NextCard({ e, live, now, viewerId, onOpen }: { e: ChCalEvent; live: boolean; now: ChNow; viewerId: string | null; onOpen: Open }) {
  const clock = useChClock();
  const yes = !!viewerId && e.rsvp[viewerId] === 'accepted';
  return (
    <div className="ch-in__today ch-mynext">
      <div className="ch-in__kick">
        <span>{live ? 'Now' : 'Next'}</span>
        <span className="ch-num">{live ? `until ${fmtHour(e.end ?? e.start!, true, clock)}` : whenFor(e, now)}</span>
      </div>
      <button type="button" className="ch-mynext__open" onClick={() => onOpen(e.id, e.date)}>
        <h2 className="ch-in__title">{e.title}</h2>
        <span className="ch-num"><Icon icon={Clock} size={16} />{rangeLabel(e, clock)}</span>
        {e.location && <span><Icon icon={MapPin} size={16} />{e.location}</span>}
      </button>
      {yes ? <span className="ch-mynext__yes"><Icon icon={Check} size={16} />Accepted</span> : null}
    </div>
  );
}
