'use client';

import { CalendarCheck, ChevronRight, ListTodo, Megaphone, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import { acknowledgeAnnouncement } from '@/app/golf/actions/communication';
import type { ChHomeEvent } from '../../data/home';
import type { ChAskItem, ChPlayerAsks } from '../../data/player-home';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { rebuiltHref } from '../../shell/nav';
import { LinkPending } from '../../shell/LinkPending';
import { useChClockText } from '../../lib/use-clock';
import { normalise, useAction, type ActionCopy, type ActionResult, type ServerResult } from '../../lib/use-action';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { asksParts, taskLine } from './asks-parts';

import { AcceptEvent, type ChAcceptWrite } from './UpNextAccept';


/**
 * The player's "From your coach" row under Home's hero: what the coach is waiting on, as Team Hub lists it, and the way
 * there. Nothing waiting or a Hub not rebuilt for players: no row. A read that failed (`error`, `ChPlayerHome.asksError`)
 * says so in the row's place with Try again (CH-2225), never no row, which would read as nothing waiting. `covered`: the
 * page's notice (CH-1209) carries the one Try again.
 */
export function CoachAsks({
  asks,
  error = false,
  covered = false,
  upNext = null,
  today = null,
  writes,
  sheet = false,
}: {
  asks: ChPlayerAsks | null | undefined;
  error?: boolean;
  covered?: boolean;
  /** HOME-6: the event Up next already asks the player to accept (NA-7): not listed twice. */
  upNext?: string | null;
  /** The team's date (YYYY-MM-DD), so a task due before it reads overdue. */
  today?: string | null;
  /** Tests and preview pass their own writes; live, Team Hub's (respondToEvent, acknowledgeAnnouncement). */
  writes?: ChAskWrites;
  /** Inside the From your coach sheet (QueueTile): the sheet has the title, and with nothing left the list says so instead of leaving a blank sheet. */
  sheet?: boolean;
}) {
  const parts = asksParts(asks);
  const hub = rebuiltHref('/golf/dashboard/team-hub', 'player');
  if (!hub) return null;
  if (error) return <RefreshNotice code="CH-2225" title="What your coach is waiting on didn’t load" body="Your events, posts and tasks are safe. Try again." covered={covered} />;
  // HOME-6: with the asks themselves loaded, the player answers them here.
  if (asks?.items && (parts.length || sheet)) return <AskList asks={asks} items={asks.items} hub={hub} upNext={upNext} today={today} writes={writes} sheet={sheet} />;
  if (!parts.length) return sheet ? <AllAnswered /> : null;
  return (
    <Link data-ctl="CTL-P002-002" href={hub} className="ch-ph-asks">
      <span className="ch-ph-asks__k">From your coach</span>
      {/* Each part keeps to one line, so a wrap never strands its figure ("· 2" / "tasks due"); its dot leads it, so a line
          never ends in a stranded "·" either (F-0074). */}
      <span className="ch-ph-asks__v ch-num">
        {parts.map((p, i) => (
          <Fragment key={p}>
            {i > 0 && ' '}
            <span className="ch-ph-asks__p">
              {/* The dot is in the words for a reader; on a phone the stylesheet draws it between parts on a line instead. */}
              {i > 0 && <span className="ch-ph-asks__dot">· </span>}
              {p}
            </span>
          </Fragment>
        ))}
      </span>
      <Icon icon={ChevronRight} size={16} />
      <LinkPending />
    </Link>
  );
}

/** The sheet once everything in it is answered: said, not left blank. */
function AllAnswered() {
  return (
    <p className="ch-h-qsheet__done" role="status">
      <b>Nothing left to answer</b>
      <span>The next thing your coach asks lands here.</span>
    </p>
  );
}

export { taskLine };

/** The player's own answer on Up next (`ChHomeEvent.mine`): a positive "Accepted", a warning "To accept" (owner, 3 Dec 2026). */
export function MineBadge({ mine }: { mine: 'going' | 'needed' | null | undefined }) {
  if (mine === 'going') return <Badge tone="positive">Accepted</Badge>;
  if (mine === 'needed') return <Badge tone="warning">To accept</Badge>;
  return null;
}

/** HOME-6: Home's writes for the asks, the ones Team Hub makes (one write path per behaviour). */
export interface ChAskWrites {
  accept?: ChAcceptWrite;
  acknowledge?: (announcementId: string) => Promise<ServerResult>;
}

/** Each kind of ask by its sign: an event to accept, a post to acknowledge, a task to do. */
export const ASK_ICON: Record<ChAskItem['kind'], LucideIcon> = { event: CalendarCheck, ack: Megaphone, task: ListTodo };

/** The list draws at most this many asks; the rest are a "See all in Team Hub" away. */
export const ASKS_SHOWN = 3;

const LIVE_ACK = (id: string) => acknowledgeAnnouncement(id) as Promise<ServerResult>;

/** A second tap while a write is out is refused by the gate, quietly (the Hub's quietBusy). */
function quietBusy(result: ActionResult, copy: ActionCopy): ActionCopy {
  return !result.success && result.error === 'busy' ? { ...copy, quiet: true } : copy;
}

const keyOf = (x: ChAskItem) => `${x.kind}:${x.id}`;

/** What NA-7's Accept key reads of an event: its id and title. */
const asEvent = (x: Extract<ChAskItem, { kind: 'event' }>): ChHomeEvent => ({
  id: x.id,
  title: x.title,
  type: 'other',
  date: '',
  startIso: '',
  endIso: null,
  allDay: false,
  startLabel: '',
  rangeLabel: '',
  location: null,
  invitees: null,
  going: null,
  conflict: false,
});

/**
 * HOME-6 (owner pick A, 3 Dec 2026; the owner approved Home's first writes on the permanent Player Home): "From your coach"
 * lists up to three of the asks, each with its one action, in the row's place and look (owner, the same day: "just put
 * accept or acknowledge"). An event takes NA-7's Accept key (AcceptEvent: the existing `accepted` status through
 * respondToEvent), which reads Accepted at once and the row leaves once the page has read the answer back; a post takes
 * Got it (acknowledgeAnnouncement), whose row leaves at once; a task takes Open (its row on Team Hub). A refused write
 * puts it back, with the failure toast (CH-10001, CH-10002); offline the write is refused before it starts (useAction,
 * 10703). Rows leave through ListPresence. The event Up next already asks about is not listed twice. More than three:
 * "See all in Team Hub".
 */
function AskList({ asks, items, hub, upNext, today, writes, sheet }: { asks: ChPlayerAsks; items: ChAskItem[]; hub: string; upNext: string | null; today: string | null; writes?: ChAskWrites; sheet: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const finish = (k: string, on: boolean) =>
    setDone((was) => {
      const next = new Set(was);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
  const ack = useAction(
    'home.acknowledge',
    async (x: Extract<ChAskItem, { kind: 'ack' }>) => {
      finish(keyOf(x), true);
      let res: ServerResult;
      try {
        res = await (writes?.acknowledge ?? LIVE_ACK)(x.id);
      } catch (err) {
        // A write that never answered (offline mid-flight, a server crash) brings the row back too; useAction says so.
        finish(keyOf(x), false);
        throw err;
      }
      if (normalise(res).success) router.refresh();
      else finish(keyOf(x), false);
      return res;
    },
    (x) => ({ done: '', failed: `Couldn’t acknowledge “${x.title}”`, code: 'CH-10002', about: `acknowledge ${x.id}` }),
    quietBusy,
  );
  const listed = items.filter((x) => !(x.kind === 'event' && x.id === upNext));
  const shown = listed.filter((x) => !done.has(keyOf(x))).slice(0, ASKS_SHOWN);
  // Every ask the counts hold, less the one Up next carries and the ones answered here (until the page reads again, when
  // the counts already leave them out and so do the items).
  const answered = items.filter((x) => done.has(keyOf(x))).length;
  const total = asks.rsvps + asks.acks + asks.tasksDue - (items.length !== listed.length ? 1 : 0) - answered;
  const none = !shown.length && total <= 0;
  if (none && !sheet) return null;
  return (
    <section className={'ch-ph-asklist' + (sheet ? ' is-sheet' : '')} aria-labelledby={sheet ? undefined : 'ch-ph-asklist-k'}>
      {!sheet && (
        <h2 id="ch-ph-asklist-k" className="ch-ph-asklist__k">
          From your coach
        </h2>
      )}
      <ul className="ch-ph-asklist__list">
        <ListPresence>
          {shown.map((x) => (
            <AskRow key={keyOf(x)} x={x} today={today} writes={writes} onAck={() => void ack.run(x as Extract<ChAskItem, { kind: 'ack' }>)} />
          ))}
        </ListPresence>
      </ul>
      {none && <AllAnswered />}
      {total > shown.length && (
        <Link data-ctl="CTL-P002-085" href={hub} className="ch-ph-asklist__all">
          See all in Team Hub
          <Icon icon={ChevronRight} size={16} />
          <LinkPending />
        </Link>
      )}
    </section>
  );
}

function AskRow({ x, today, writes, onAck }: { x: ChAskItem; today: string | null; writes?: ChAskWrites; onAck: () => void }) {
  const t = useChClockText();
  const task = x.kind === 'task' ? rebuiltHref(`/golf/dashboard/team-hub?tab=tasks&task=${encodeURIComponent(x.id)}`, 'player') : null;
  return (
    <PresenceRow as="li" className={`ch-ph-ask is-${x.kind}`}>
      <span className="ch-h-seat is-lit" aria-hidden="true">
        <Icon icon={ASK_ICON[x.kind]} size={18} />
      </span>
      <span className="ch-ph-ask__tx">
        <b>{x.title}</b>
        <span className="ch-num">{x.kind === 'event' ? t(x.when) : x.kind === 'ack' ? (x.body ?? 'Asks you to acknowledge it') : taskLine(x.due, today)}</span>
      </span>
      {x.kind === 'event' ? (
        <span className="ch-ph-ask__accept">
          {/* Accepted stays on the row until the page reads the answer back and the row leaves (ListPresence). */}
          <AcceptEvent e={asEvent(x)} write={writes?.accept} />
        </span>
      ) : x.kind === 'ack' ? (
        <Button data-ctl="CTL-P002-086" size="sm" variant="secondary" onClick={onAck} className="ch-ph-ask__go">
          Got it
        </Button>
      ) : task ? (
        <Button data-ctl="CTL-P002-087" size="sm" variant="secondary" href={task} className="ch-ph-ask__go" aria={{ label: `Open ${x.title}` }}>
          Open
        </Button>
      ) : null}
    </PresenceRow>
  );
}
