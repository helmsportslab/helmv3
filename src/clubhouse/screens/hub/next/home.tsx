'use client';

/**
 * Team Hub "Next up", Home (docs/clubhouse/team-hub SPEC 3): the focal card (the next trip, else the next event), Waiting
 * on (coach) or Your queue (player), the next 7 days, and the latest post. Desktop: two columns; phone: one, in that order.
 */
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, Megaphone, Pencil, Plane, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ChHubAnnouncement, ChHubDay, ChHubLedgerRow, ChHubRsvp, ChHubTask, ChHubTrip, ChRsvp } from '../../../data/hub';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';
import { EMPTY_COPY } from '../../../ui/Notices';
import { Icon } from '../../../ui/Icon';
import { RefreshNotice } from '../../../ui/RefreshNotice';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { weekdayMonthDay } from '../../../lib/dates';
import { haptic } from '../../../lib/haptics';
import { plural, pluralWord } from '../../../lib/plural';
import { countdownWords, owedWords } from '../../../lib/hub-tab-logic';
import { lateBy, ledgerSorted, owedBy, tripStay } from '../hub-summary';
import { Acknowledgement, ReplyChoices, useTaskSave } from '../parts';
import { HubCard, HubCoin, HubFaces, HubFailed, HubQuiet, HubSquare, HubStep, hubLoadFailed, keepTokens } from './cards';
import { HubFigure } from './HubFigure';
import type { HubNextProps } from './types';

const WAITING_ROWS = 5;

/** The rail's three words for where the trip stands: what is still to come, and what has already happened. */
const RAIL_WORDS = { before: ['Leaves', 'Stays', 'Home'], away: ['Left', 'Stays', 'Home'], past: ['Left', 'Stayed', 'Back'] } as const;

/** The focal card's name for the trip: the next one, the one the team is on, or one that is over. */
function tripKicker(t: ChHubTrip, notMine: boolean): string {
  if (t.phase === 'past') return 'Past trip';
  if (notMine) return 'Team trip';
  if (t.phase !== 'away') return 'Next trip';
  return t.dayOf ? `On the road · Day ${t.dayOf[0]} of ${t.dayOf[1]}` : 'On the road';
}

/** The focal card's rail: Leaves, Stays, Home (SPEC 3.1). */
function Rail({ t }: { t: ChHubTrip }) {
  const [leaves, stays, home] = RAIL_WORDS[t.phase ?? 'before'];
  const stops: Array<[string, string | null, string | null]> = [
    // A date or a time keeps its spaces whole (A24); a stop's place breaks only after its " · ".
    [leaves, t.depart ? keepTokens(t.depart) : null, t.from],
    [stays, tripStay(t), t.hotel && t.destination ? t.destination.replace(/ · /g, '\u00a0· ') : null],
    [home, t.back ? keepTokens(t.back) : null, null],
  ];
  return (
    <dl className="ch-hn-rail">
      {stops.map(([k, b, em]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            <b>{b ?? 'Not set'}</b>
            {em ? <em>{em}</em> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The next trip, in forest, with its countdown, rail and travelers; a pager when more than one is coming. */
export function TripFocal({
  trips,
  coach,
  onItinerary,
  onEdit,
  onDelete,
}: {
  trips: ChHubTrip[];
  coach: boolean;
  onItinerary?: (t: ChHubTrip) => void;
  onEdit?: (t: ChHubTrip) => void;
  /** Travel's shown trip carries its own Delete, so a lone trip can be deleted too. */
  onDelete?: (t: ChHubTrip) => void;
}) {
  const [at, setAt] = useState(0);
  // What a page turn says, once, to a screen reader (GAP-H-20): empty until the first turn, so nothing is read on arrival.
  const [said, setSaid] = useState('');
  const i = Math.min(at, trips.length - 1);
  const t = trips[i]!;
  // A player who isn't on the trip gets no countdown and no rail: it isn't theirs to leave on (GAP-H-02, team-hub-12).
  const away = !coach && t.mine === false;
  const cd = away ? null : countdownWords(t.toGo ?? t.inDays);
  const page = (d: 1 | -1) => {
    haptic('select');
    const to = Math.max(0, Math.min(trips.length - 1, i + d));
    setAt(to);
    const next = trips[to];
    if (next) setSaid(`Trip ${to + 1} of ${trips.length}: ${next.name}, ${next.dates}`);
  };
  return (
    <section className="ch-hn-focal" aria-labelledby={`ch-hn-trip-${t.id}`}>
      <div className="ch-hn-focal__top">
        <span className="ch-hn-kick">{tripKicker(t, away)}</span>
        {trips.length > 1 && (
          <span className="ch-hn-pager ch-num">
            <button data-ctl="CTL-P010-079" type="button" aria-label="Previous trip" disabled={i === 0} onClick={() => page(-1)}>
              <Icon icon={ChevronLeft} size={16} />
            </button>
            {/* Not a live region: the turn is said once, below (GAP-H-20). */}
            <span>
              {i + 1} of {trips.length}
            </span>
            <button data-ctl="CTL-P010-080" type="button" aria-label="Next trip" disabled={i >= trips.length - 1} onClick={() => page(1)}>
              <Icon icon={ChevronRight} size={16} />
            </button>
          </span>
        )}
        {trips.length > 1 && (
          <span className="ch-sr-only" aria-live="polite">
            {said}
          </span>
        )}
      </div>
      <div className="ch-hn-focal__main">
        {cd && (
          <span className="ch-hn-count">
            {cd.figure != null ? <HubFigure value={cd.figure} className="ch-hn-count__n" /> : <b className="ch-hn-count__w">{cd.word}</b>}
            {cd.figure != null ? <small>{cd.word}</small> : null}
          </span>
        )}
        <span className="ch-hn-focal__name">
          <b id={`ch-hn-trip-${t.id}`}>{t.name}</b>
          <span>{[t.destination, t.dates ? keepTokens(t.dates) : null].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
      {away ? null : <Rail t={t} />}
      <div className="ch-hn-focal__foot">
        {coach ? (
          t.travelers && t.travelers.length ? (
            <span className="ch-hn-focal__who">
              <HubFaces names={t.travelers} max={3} onForest />
              <span>
                {t.phase === 'past' ? `${plural(t.travelerCount ?? t.travelers.length, 'player')} traveled` : plural(t.travelerCount ?? t.travelers.length, 'player traveling', 'players traveling')}
                {t.cantGo?.length ? ` · ${t.cantGo.length} ${t.phase === 'past' ? 'couldn’t go' : 'can’t go'}` : ''}
              </span>
            </span>
          ) : t.cantGo?.length ? (
            <span className="ch-hn-focal__who">{plural(t.cantGo.length, 'player')} {t.phase === 'past' ? 'couldn’t go' : 'can’t go'}</span>
          ) : null
        ) : t.mine ? (
          <span className="ch-hn-focal__who">
            <Icon icon={Check} size={15} />
            <span>{t.phase === 'past' ? 'You traveled' : 'You’re traveling'}</span>
          </span>
        ) : away ? (
          <span className="ch-hn-focal__who">{t.phase === 'past' ? 'You weren’t on this trip.' : 'Team away. You’re not on this trip.'}</span>
        ) : null}
        <span className="ch-hn-focal__sp" />
        {onItinerary && (
          <button data-ctl="CTL-P010-081" type="button" className="ch-hn-fbtn" onClick={() => onItinerary(t)}>
            Itinerary
          </button>
        )}
        {coach && onEdit && (
          <button data-ctl="CTL-P010-082" type="button" className="ch-hn-fbtn is-solid" onClick={() => onEdit(t)}>
            <Icon icon={Pencil} size={15} />
            Edit trip
          </button>
        )}
        {coach && onDelete && (
          <button data-ctl="CTL-P010-101" type="button" className="ch-hn-fbtn" aria-label={`Delete ${t.name}`} onClick={() => onDelete(t)}>
            <Icon icon={Trash2} size={15} />
            Delete
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * No trip coming (for a player, none of their own, GAP-H-02): the next event on the calendar (SPEC 3.1), with no
 * countdown, and under it the team-away line when the team travels without them; else nothing.
 */
function UpNextFocal({ days, away }: { days: ChHubDay[]; away: ChHubTrip | null }) {
  // The first one that hasn't finished: a practice that ended at 9 is not next at noon.
  const day = days.find((d) => d.events.some((e) => e.phase !== 'over'));
  const ev = day?.events.find((e) => e.phase !== 'over');
  if (!day || !ev) return null;
  const now = ev.phase === 'now';
  return (
    <section className="ch-hn-focal" aria-labelledby="ch-hn-upnext">
      <div className="ch-hn-focal__top">
        <span className="ch-hn-kick">{now ? 'Now' : 'Up next'}</span>
      </div>
      <div className="ch-hn-focal__main">
        <span className="ch-hn-focal__name">
          <b id="ch-hn-upnext">{ev.title}</b>
          <span>{[now ? null : `${day.weekday} ${day.day}`, now ? `Started ${ev.time}` : ev.time, ev.place].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
      <div className="ch-hn-focal__foot">
        {away ? <span className="ch-hn-focal__who">{`Team away · ${away.name} · ${away.dates}`}</span> : null}
        <span className="ch-hn-focal__sp" />
        <Button data-ctl="CTL-P010-083" size="sm" variant="secondary" href={`/golf/dashboard/calendar?date=${day.date}&event=${ev.id}`}>
          Open event
        </Button>
      </div>
    </section>
  );
}

/** A coach's Waiting on (SPEC 3.2): today's figures, then one row per player who owes something. */
function WaitingOn({ p }: { p: HubNextProps }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows: ChHubLedgerRow[] = p.data.ledger ?? [];
  const owing = ledgerSorted(
    rows.filter((r) => owedBy(r) > 0),
    'owed',
  );
  const square = rows.length - owing.length;
  const notAccepted = p.data.rsvps.error ? null : p.data.rsvps.rows.reduce((n, r) => n + (r.counts?.none ?? 0), 0);
  const unacked = p.data.announcements.error ? null : p.anns.filter((a) => a.needAck && a.recipients > 0 && a.ackCount < a.recipients).length;
  const overdue = p.data.tasks.error ? null : p.tasks.rows.filter((t) => !p.taskDone(t) && t.status === 'overdue').length;
  const lateRows = owing.filter((r) => lateBy(r) > 0).length;
  const shown = all ? owing : owing.slice(0, WAITING_ROWS);
  if (p.data.playersError && !rows.length) return <HubFailed title="Waiting on" id="ch-hn-waiting" code="CH-10208" what="the team list" covered={p.covered} />;
  // A ledger group that didn't load (null in loadTeamHub) is unknown, not zero: it says so under its own number and the
  // card never says "Everyone is square" over it (SPEC 3.2: a read that failed is never "nothing waiting").
  const unknown = (
    [
      [rows.some((r) => r.replies === null), 'CH-10201', 'replies'],
      [rows.some((r) => r.posts === null), 'CH-10206', 'acknowledgements'],
      [rows.some((r) => r.tasks === null), 'CH-10203', 'task progress'],
    ] as const
  ).filter(([f]) => f);
  const figures = [
    notAccepted ? { n: notAccepted, after: ' not accepted', warn: false } : null,
    unacked
      ? {
          n: unacked,
          after: ` ${pluralWord(unacked, 'post', 'posts')} awaiting acknowledgement`,
          warn: false,
        }
      : null,
    overdue
      ? {
          n: overdue,
          after: ` ${pluralWord(overdue, 'task', 'tasks')} overdue`,
          warn: true,
        }
      : null,
  ].filter((f): f is { n: number; after: string; warn: boolean } => !!f);
  return (
    <HubCard
      title="Waiting on"
      id="ch-hw-week"
      aside={lateRows ? <span className="ch-hn-aside">{plural(lateRows, 'player with a late task', 'players with a late task')}</span> : null}
    >
      {figures.length > 0 && (
        <p className="ch-hn-sumline">
          {figures.map((f, i) => (
            <span key={f.after} className={f.warn ? 'is-warn' : undefined}>
              {i > 0 ? ' · ' : ''}
              <HubFigure value={f.n} />
              {f.after}
            </span>
          ))}
        </p>
      )}
      {unknown.map(([, code, what]) => (
        <RefreshNotice key={code} code={code} title={`${what.charAt(0).toUpperCase()}${what.slice(1)} didn’t load.`} body="Who owes them isn’t shown until they load." covered={p.covered} />
      ))}
      {!owing.length ? (
        unknown.length ? null : <HubQuiet icon={CircleCheck}>Everyone is square. No replies, posts or tasks are waiting.</HubQuiet>
      ) : (
        <ul className="ch-hn-rows">
          {shown.map((r) => {
            const late = lateBy(r) > 0;
            const isOpen = open === r.id;
            return (
              <li key={r.id} className={'ch-hn-owe' + (isOpen ? ' is-open' : '')}>
                <button data-ctl="CTL-P010-084" type="button" className="ch-hn-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <HubCoin name={r.name} />
                  <span className="ch-hn-row__b">
                    <b>{r.name}</b>
                    <span className={late ? 'is-warn' : undefined}>{owedWords(r)}</span>
                    {r.rounds ? <span>{r.rounds.n ? plural(r.rounds.n, 'round') + ' in 30 days' : 'None in 30 days'}</span> : null}
                  </span>
                  <Icon icon={ChevronRight} size={16} className="ch-hn-cv" />
                </button>
                <div className="ch-hn-more" data-open={isOpen || undefined}>
                  <div>
                    {isOpen && (
                      <ul className="ch-hn-owed">
                        {(r.replies ?? []).map((x) => (
                          <li key={`r${x.id}`}>To accept: {x.title}</li>
                        ))}
                        {(r.posts ?? []).map((x) => (
                          <li key={`p${x.id}`}>Post: {x.title}</li>
                        ))}
                        {(r.tasks ?? []).map((x) => (
                          <li key={`t${x.id}`} className={x.late ? 'is-warn' : undefined}>
                            Task: {x.title}
                            {x.late ? ' · late' : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {owing.length > WAITING_ROWS && (
        <button data-ctl="CTL-P010-085" type="button" className="ch-hn-link" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show all ${owing.length}`}
        </button>
      )}
      {owing.length > 0 && square > 0 && !unknown.length && <p className="ch-hn-sq-line">{square === 1 ? '1 player all square' : 'Everyone else is square'}</p>}
    </HubCard>
  );
}

/** A task row a player ticks (Your queue and the Tasks tab share it). */
export function TaskTick({ t, done, pending, onToggle }: { t: ChHubTask; done: boolean; pending: boolean; onToggle: HubNextProps['onToggle'] }) {
  const save = useTaskSave(done, onToggle);
  return (
    <button
      data-ctl="CTL-P010-086"

      type="button"
      // The hub's one task tick (hub.css .ch-hb-check): its fill draws from aria-pressed.
      className="ch-hb-check"
      aria-pressed={done}
      aria-label={`${t.title}${done ? ', done' : ''}`}
      disabled={pending}
      aria-busy={pending}
      onClick={() => {
        haptic('select');
        void save.run(t, !done);
      }}
    >
      <Icon icon={Check} size={15} />
    </button>
  );
}

/** A tick in flight (CH-10410): the row says it is saving, by name, until the server answers. */
export function TaskSaving({ t, className }: { t: ChHubTask; className?: string }) {
  return (
    <span className={className} role="status" data-ch-code="CH-10410" aria-label={`Saving ${t.title}`}>
      Saving…
    </span>
  );
}

/** "Wed, Dec 23": which day a reply is for, since two practices share a title and a time. */
function replyDay(r: ChHubRsvp): string | null {
  return Number.isNaN(Date.parse(`${r.date}T12:00:00Z`)) ? null : weekdayMonthDay(r.date);
}

/** A task's own words in one line: what the coach wrote, else its category. */
export const taskLine = (t: ChHubTask): string | null => t.description?.split('\n').find((l) => l.trim())?.trim() ?? t.category;

/** A player's queue (SPEC 3.2): replies, posts and tasks still asked of them. */
function YourQueue({ p }: { p: HubNextProps }) {
  const q = p.queue;
  if (!q) return null;
  const mine = (r: ChHubRsvp): ChRsvp => p.replies.get(r.eventId) ?? r.mine ?? 'pending';
  // A read that failed is never "nothing asked" (SPEC 3.2): each says it didn't load, under its own number (catalog/hub.md),
  // and the card says "Nothing is asked of you" only when every read answered.
  const failed = (
    [
      [p.data.rsvps.error, 'CH-10201', 'your events'],
      [p.data.announcements.error, 'CH-10206', 'posts'],
      [p.data.tasks.error, 'CH-10203', 'your tasks'],
    ] as const
  ).filter(([f]) => f);
  return (
    <HubCard title="Your queue" id="ch-hw-queue" aside={q.left ? <span className="ch-hn-aside ch-num">{q.left} to do</span> : null}>
      {failed.map(([, code, what]) => (
        <RefreshNotice key={code} code={code} title={hubLoadFailed(what)} body="Everything else on this page is up to date." covered={p.covered} />
      ))}
      {!q.items.length ? (
        failed.length ? null : (
          <HubQuiet icon={CircleCheck} code="CH-10303">
            {q.postAbove ? 'Only the post above is waiting for you' : 'Nothing is asked of you'}
          </HubQuiet>
        )
      ) : (
        <ul className="ch-hn-rows">
          {q.items.map((it) =>
            it.kind === 'reply' ? (
              <li key={it.key} className="ch-hn-qi">
                <HubSquare icon={CalendarDays} soft />
                <span className="ch-hn-row__b">
                  <b>
                    {it.r.title}
                    {it.r.mandatory ? <em className="ch-hn-req">Required</em> : null}
                  </b>
                  <span>{[replyDay(it.r), it.r.meta].filter(Boolean).join(' · ')}</span>
                </span>
                <ReplyChoices r={it.r} mine={mine(it.r)} pending={p.replyPending(it.r)} onReply={p.onReply} />
              </li>
            ) : it.kind === 'post' ? (
              <li key={it.key} className="ch-hn-qi">
                <HubSquare icon={Megaphone} soft />
                <span className="ch-hn-row__b">
                  <b>{it.a.title}</b>
                  <span>Post · {it.a.when}</span>
                </span>
                <Acknowledgement a={it.a} acked={p.isAcked(it.a)} pending={p.ackPending(it.a)} onAck={p.onAck} />
              </li>
            ) : (
              <li key={it.key} className={'ch-hn-qi' + (p.taskDone(it.t) ? ' is-done' : '')}>
                <TaskTick t={it.t} done={p.taskDone(it.t)} pending={p.taskPending(it.t)} onToggle={p.onToggle} />
                <button data-ctl="CTL-P010-102" type="button" className="ch-hn-row__b ch-hn-qi__open" aria-label={`Open ${it.t.title}`} onClick={() => p.openTask(it.t.id)}>
                  <b>{it.t.title}</b>
                  {taskLine(it.t) ? <span className="ch-hn-1line">{taskLine(it.t)}</span> : null}
                  {p.taskPending(it.t) ? (
                    <TaskSaving t={it.t} />
                  ) : (
                    <span className={it.t.status === 'overdue' && !p.taskDone(it.t) ? 'is-warn' : undefined}>
                      {it.t.status === 'overdue' ? `Overdue · ${it.t.due ?? ''}` : it.t.due ? `Due ${it.t.due}` : 'No date'}
                    </span>
                  )}
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </HubCard>
  );
}

/** One event's reply: the coach's "N not accepted" meter, a player's own answer. */
function ReplyMeter({ r, coach, mine }: { r: ChHubRsvp | null; coach: boolean; mine: ChRsvp | null }) {
  if (!r) return null;
  if (coach) {
    if (!r.counts) return null;
    const asked = r.counts.going + r.counts.maybe + r.counts.no + r.counts.none;
    if (!asked) return null;
    const pct = r.counts.going / asked;
    return (
      <span className={'ch-hn-meter ch-num' + (r.counts.none ? ' is-warn' : '')}>
        <span className="ch-hn-meter__bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${pct})` }} />
        </span>
        {r.counts.none ? `${r.counts.none} not accepted` : 'All accepted'}
      </span>
    );
  }
  const m = mine ?? 'pending';
  return (
    <span className={'ch-hn-st' + (m === 'accepted' ? ' is-ok' : m === 'pending' ? ' is-warn' : '')}>
      {m === 'accepted' ? 'Accepted' : m === 'pending' ? 'Not accepted yet' : 'Answered'}
    </span>
  );
}

/** The next 7 days (SPEC 3.3): one block per day with something on it. */
function NextDays({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  if (p.data.week.error) return <HubFailed title="Next 7 days" id="ch-hn-week" code="CH-10201" what="the next 7 days" covered={p.covered} />;
  const days = p.data.week.days.filter((d) => d.events.length || d.trip);
  const rsvp = (id: string) => (p.data.rsvps.error ? null : (p.data.rsvps.rows.find((r) => r.eventId === id) ?? null));
  return (
    <HubCard
      title="Next 7 days"
      id="ch-hn-week"
      aside={
        <Button data-ctl="CTL-P010-087" size="sm" variant="ghost" rightIcon={ChevronRight} href="/golf/dashboard/calendar">
          Calendar
        </Button>
      }
    >
      {!days.length ? (
        <HubQuiet icon={CalendarDays} code="CH-10301">{EMPTY_COPY.noEvents('in the next 7 days')}.</HubQuiet>
      ) : (
        <ul className="ch-hn-rows">
          {days.map((d, i) => (
            <li key={d.date} className={'ch-hn-day' + (i === 0 && d.date === p.data.week.days[0]?.date ? ' is-today' : '')}>
              <span className="ch-hn-day__n ch-num">
                <b>{d.day}</b>
                <span>{i === 0 && d.date === p.data.week.days[0]?.date ? 'Today' : d.weekday}</span>
              </span>
              <span className="ch-hn-day__ev">
                {d.trip ? (
                  <span className="ch-hn-tripline">
                    <Icon icon={Plane} size={13} />
                    {d.trip}
                  </span>
                ) : null}
                {d.events.map((e) => {
                  const r = rsvp(e.id);
                  return (
                    <span key={e.id} className="ch-hn-ev">
                      <span className="ch-hn-ev__t ch-num">{e.time}</span>
                      <span className="ch-hn-ev__b">
                        <b>
                          {e.title}
                          {r?.mandatory ? <em className="ch-hn-req">Required</em> : null}
                        </b>
                        {e.place ? <span>{e.place}</span> : null}
                      </span>
                      <ReplyMeter r={r} coach={coach} mine={r ? (p.replies.get(r.eventId) ?? r.mine) : null} />
                    </span>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </HubCard>
  );
}

/** The newest three updates (SPEC 3.4); a failed read says so (SPEC 8). An update with a safe link opens where it points. */
function HubUpdates({ p }: { p: HubNextProps }) {
  if (p.data.updates.error) {
    return <RefreshNotice code="CH-10202" title="Updates didn’t load." body="Everything else on this page is up to date." covered={p.covered} />;
  }
  const updates = p.data.updates.rows.slice(0, 3);
  if (!updates.length) return null;
  return (
    <ul className="ch-hn-upd">
      {updates.map((n) => {
        const unread = n.unread && !p.readUpdates.has(n.id);
        const body = (
          <>
            <i className={unread ? 'is-unread' : undefined} aria-hidden="true" />
            <span>
              {unread ? <span className="ch-sr-only">New: </span> : null}
              {n.title}
            </span>
            <em className="ch-num">{n.when}</em>
          </>
        );
        return (
          <li key={n.id}>
            {n.href ? (
              <Link data-ctl="CTL-P010-089" href={n.href} onClick={() => p.onOpenUpdate(n)}>
                {body}
              </Link>
            ) : (
              <div>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The newest post, its byline and two lines, the newest three updates, and a player's newest file (SPEC 3.4). */
function LatestPost({ p }: { p: HubNextProps }) {
  const failed = p.data.announcements.error;
  const a: ChHubAnnouncement | null = failed ? null : p.featured;
  const coach = p.data.role === 'coach';
  // The updates draw inside their own boundary (CH-10205): only whether there is anything is read here.
  const updates = p.data.updates.error || p.data.updates.rows?.length !== 0;
  const file = coach ? null : (p.docs.folders.flatMap((f) => f.files).sort((x, y) => (y.at ?? '').localeCompare(x.at ?? ''))[0] ?? null);
  if (!failed && !a && !updates && !file) return null;
  // The card is named for what leads it: with no post, that is the updates, or a player's newest file.
  const title = failed || a ? 'Latest post' : updates ? 'Latest updates' : 'Latest file';
  return (
    <HubCard title={title} id="ch-hn-post" aside={a ? <span className="ch-hn-aside ch-num">{a.when}</span> : null}>
      {failed ? <RefreshNotice code="CH-10206" title="Announcements didn’t load." body="Everything else on this page is up to date." covered={p.covered} /> : null}
      {a ? (
        <div className="ch-hn-lp">
          {(a.urgency === 'high' || a.urgency === 'urgent') && <span className="ch-hn-urg">{a.urgency === 'urgent' ? 'Urgent' : 'High priority'}</span>}
          <button data-ctl="CTL-P010-104" type="button" className="ch-hn-lp__open" aria-label={`Open ${a.title}`} onClick={() => p.openPost(a.id)}>
            <b className="ch-hn-lp__t">{a.title}</b>
            <span className="ch-hn-lp__b">{a.body}</span>
          </button>
          <div className="ch-hn-lp__foot">
            {coach ? (
              a.needAck ? (
                <span className="ch-hn-acks ch-num">
                  {a.notAcked && a.notAcked.length ? <HubFaces names={a.notAcked} /> : null}
                  {a.ackCount} of {a.recipients} acknowledged
                </span>
              ) : null
            ) : a.needAck ? (
              <Acknowledgement a={a} acked={p.isAcked(a)} pending={p.ackPending(a)} onAck={p.onAck} />
            ) : null}
            <button data-ctl="CTL-P010-088" type="button" className="ch-hn-link" onClick={() => p.go('ann')}>
              All posts
            </button>
          </div>
        </div>
      ) : null}
      {updates && (
        <SectionBoundary surface="hub.updates" label="The latest updates" code="CH-10205">
          <HubUpdates p={p} />
        </SectionBoundary>
      )}
      {file && (
        <button data-ctl="CTL-P010-090" type="button" className="ch-hn-filerow" onClick={() => p.onOpen(file)} disabled={p.opening === file.id}>
          <span className="ch-hn-k">Files</span>
          <b>{file.title}</b>
          <em className="ch-num">{file.date}</em>
        </button>
      )}
    </HubCard>
  );
}

export function HubHome({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  if (p.nothing && !p.data.week.error && p.data.week.days.every((d) => !d.events.length)) {
    return (
      <EmptyState
        size="page"
        {...(coach && p.onCompose
          ? {
              // The sentence asks for an announcement first, so that is the button (EAR-C16).
              action: (
                <Button data-ctl="CTL-P010-114" variant="primary" leftIcon={Megaphone} onClick={p.onCompose}>
                  Post an announcement
                </Button>
              ),
            }
          : { next: 'none' as const })} // a player's coaches post
        code={coach ? 'CH-10305' : 'CH-10306'}
        shape="rows"
        icon={Megaphone}
        title={coach ? 'Nothing posted yet' : 'No team updates yet'}
        body={
          coach
            ? 'Post an announcement, plan a trip or share a document. Everything you post shows up in your players’ Team Hub.'
            : 'Announcements, trips and documents from your coaches will show up here.'
        }
        secondaryAction={
          coach && p.onPlanTrip ? (
            <Button data-ctl="CTL-P010-091" leftIcon={Plane} onClick={p.onPlanTrip}>
              Plan a trip
            </Button>
          ) : undefined
        }
      />
    );
  }
  // A player's countdown is their own trip (GAP-H-02): a team trip they aren't on, or aren't known to be on, is never a
  // page of the focal card; it is the plain team-away line under the week's next event instead.
  const trips = coach ? p.upcoming : p.upcoming.filter((t) => t.mine === true);
  const focal = p.data.trips.error ? (
    <HubFailed title="Next trip" id="ch-hn-trip" code="CH-10207" what="travel" covered={p.covered} />
  ) : trips.length ? (
    <TripFocal trips={trips} coach={coach} onItinerary={(t) => p.openTrip(t.id)} onEdit={p.onEditTrip} />
  ) : (
    <UpNextFocal days={p.data.week.error ? [] : p.data.week.days} away={coach ? null : (p.upcoming[0] ?? null)} />
  );
  // Each card crashes inside itself (CH-10205), reported under its own surface, as the hub's sections always were.
  const cards = {
    focal: (
      <SectionBoundary surface="hub.trip" label="The next trip" code="CH-10205">
        {focal}
      </SectionBoundary>
    ),
    owed: coach ? (
      <SectionBoundary surface="hub.waiting" label="Waiting on" code="CH-10205">
        <WaitingOn p={p} />
      </SectionBoundary>
    ) : (
      <SectionBoundary surface="hub.queue" label="Your queue" code="CH-10205">
        <YourQueue p={p} />
      </SectionBoundary>
    ),
    week: (
      <SectionBoundary surface="hub.week" label="Next 7 days" code="CH-10205">
        <NextDays p={p} />
      </SectionBoundary>
    ),
    post: (
      <SectionBoundary surface="hub.announcement" label="The latest announcement" code="CH-10205">
        <LatestPost p={p} />
      </SectionBoundary>
    ),
  };
  // A post waiting for this player's Got it stands above their queue: it is the one thing asked that the queue doesn't
  // draw. Read from what loaded, so the card stays where it is when Got it is pressed.
  const postLeads = !coach && !p.data.announcements.error && !!p.featured?.needAck && !p.featured.acked;
  if (p.phone) {
    const order = postLeads ? (['post', 'focal', 'owed', 'week'] as const) : (['focal', 'owed', 'week', 'post'] as const);
    return (
      <div className="ch-hn-stack">
        {order.map((k, i) => (
          <HubStep key={k} order={i}>
            {cards[k]}
          </HubStep>
        ))}
      </div>
    );
  }
  return (
    <div className="ch-hn-cols">
      <div className="ch-hn-stack">
        <HubStep order={0}>{cards.focal}</HubStep>
        <HubStep order={2}>{cards.week}</HubStep>
      </div>
      <div className="ch-hn-stack">
        <HubStep key={postLeads ? 'post' : 'owed'} order={1}>
          {postLeads ? cards.post : cards.owed}
        </HubStep>
        <HubStep key={postLeads ? 'owed' : 'post'} order={3}>
          {postLeads ? cards.owed : cards.post}
        </HubStep>
      </div>
    </div>
  );
}
