'use client';

import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Plane, Plus } from 'lucide-react';
import Link from 'next/link';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useChangedValue } from '../../lib/changed-value';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { chMotionModeNow, useChReducedMotion } from '../../lib/reduced-motion';
import type { ChHubAnnouncement, ChHubFile, ChHubLedgerRow, ChHubRsvp, ChHubTask, ChHubTrip, ChRsvp, ChTeamHub } from '../../data/hub';
import type { ChHubTab } from '../../lib/hub-tabs';
import { initials } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import type { ServerResult } from '../../lib/use-action';
import { useChClockText } from '../../lib/use-clock';
import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { FAILURE_COPY } from '../../ui/Notices';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { WeekStrip } from '../../ui/WeekStrip';
import { EmptyState } from '../../ui/States';
import { dayHolds, firstBusyDay, lateBy, ledgerSorted, tripStay, type LedgerKey, type QueueItem, type TaskFigures } from './hub-summary';
import { Acknowledgement, ReplyChoices, repliesLine, useTaskSave } from './parts';
import { plural } from '../../lib/plural';

/*
 * Team Hub's Home, as widgets (owner, 2026-10-21: "don't center around RSVPs … more like widgets or cool interactive
 * components"). Each tile answers one question and does one thing in place: the next trip, this week, who owes what,
 * the latest post, the tasks. A player's asks are one queue, replies included (the week shows each reply's state). Every figure is
 * read from what the page already loaded, and a read that failed says so in its tile, never as a zero.
 */


function Tile({ id, title, aside, span, dark, className, focusable, children }: {
  id: string;
  title: string;
  aside?: ReactNode;
  /** Columns of the desktop's twelve. */
  span: number;
  dark?: boolean;
  className?: string;
  /** The heading takes focus when the strip's "replies due" sends you here (GAP-H-13). */
  focusable?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={['ch-hw', dark && 'ch-hw--dark', className].filter(Boolean).join(' ')}
      style={{ '--ch-hw-span': span } as CSSProperties}
      aria-labelledby={id}
    >
      <div className="ch-hw__h">
        <h2 id={id} tabIndex={focusable ? -1 : undefined}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A tile's way on: a quiet text button with an arrow, never a second primary. */
function More({ children, onClick, href, 'data-ctl': ctl }: { children: ReactNode; onClick?: () => void; href?: string; 'data-ctl'?: string }) {
  const body = (
    <>
      {children}
      <Icon icon={ArrowRight} size={13} />
    </>
  );
  return href ? (
    <Link data-ctl={ctl ?? 'CTL-P010-051'} className="ch-hw-more" href={href}>
      {body}
    </Link>
  ) : (
    <button data-ctl={ctl ?? 'CTL-P010-052'} type="button" className="ch-hw-more" onClick={onClick}>
      {body}
    </button>
  );
}

const countLabel = (days: number) => (days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : null);

// ── The trip ────────────────────────────────────────────────────────────────

/**
 * The page's one dark tile. The next trip counts down, with its plan as a rail (leaves, stays, home) and who is going;
 * a second trip is a page away. With no trip ahead it counts down to the week's next event instead, and with nothing at
 * all it says so and offers a coach the way to plan one.
 */
/**
 * A date or a time never breaks inside itself on a phone (A24): "Mon 3 Nov" and "12:00 PM" keep their spaces as
 * U+00A0, and a line may break only after the " · " or " – " between them (the space before a separator is U+00A0 too,
 * so a wrapped line never opens on one).
 */
export const keepTokens = (text: string) =>
  text
    .split(/( · | – )/)
    // A separator stays with the words before it, so a wrapped line never opens on "·" or "–".
    .map((part, i) => (i % 2 ? '\u00a0' + part.slice(1) : part.replace(/ /g, '\u00a0')))
    .join('');

export function TripTile({ trips: teamTrips, role, days, error, covered, onEdit, onPlan, onOpenTravel }: {
  /** The team's trips still to come, soonest first. */
  trips: ChHubTrip[];
  role: ChTeamHub['role'];
  days: ChTeamHub['week']['days'];
  error: boolean;
  covered: boolean;
  onEdit?: (t: ChHubTrip) => void;
  onPlan?: () => void;
  onOpenTravel: () => void;
}) {
  const [at, setAt] = useState(0);
  // What a page turn says, once, to a screen reader (GAP-H-20): empty until the first turn, so nothing is read twice on arrival.
  const [said, setSaid] = useState('');
  const clk = useChClockText();
  const coach = role === 'coach';
  // A player's countdown is their own trip (GAP-H-02): the next one they travel on. A team trip they aren't on, or aren't
  // known to be on, never takes the hero; it is a plain "Team away" line under the week's next event instead.
  const trips = coach ? teamTrips : teamTrips.filter((x) => x.mine === true);
  if (error) {
    return (
      <Tile id="ch-hw-trip" title="Next trip" span={7}>
        <RefreshNotice code="CH-10207" title="Travel didn’t load." body="Trips are safe. Try again." covered={covered} />
      </Tile>
    );
  }
  const i = Math.min(at, Math.max(0, trips.length - 1));
  const t = trips[i];
  const page = (to: number) => {
    haptic('select');
    setAt(to);
    const next = trips[to];
    if (next) setSaid(`Trip ${to + 1} of ${trips.length}: ${next.name}, ${next.dates}`);
  };
  if (t) {
    const word = t.inDays != null ? countLabel(t.inDays) : null;
    const stops = [
      { k: 'Leaves', v: keepTokens(clk(t.depart ?? t.dates)), s: t.from },
      { k: 'Stays', v: tripStay(t), s: t.destination ? t.destination.replace(/ · /g, '\u00a0· ') : null },
      { k: 'Home', v: keepTokens(clk(t.back ?? 'Not set')), s: null },
    ];
    const names = t.travelers ?? [];
    return (
      <Tile
        id="ch-hw-trip"
        title={i === 0 ? 'Next trip' : 'Later trip'}
        span={7}
        dark
        aside={
          trips.length > 1 ? (
            <span className="ch-hw-pager">
              <button data-ctl="CTL-P010-053" type="button" aria-label="Previous trip" disabled={i === 0} onClick={() => page(i - 1)}>
                <Icon icon={ChevronLeft} size={15} />
              </button>
              {/* Not a live region: the turn is said once, below (GAP-H-20). */}
              <span className="ch-num">
                {i + 1} of {trips.length}
              </span>
              <button data-ctl="CTL-P010-054" type="button" aria-label="Next trip" disabled={i === trips.length - 1} onClick={() => page(i + 1)}>
                <Icon icon={ChevronRight} size={15} />
              </button>
            </span>
          ) : undefined
        }
      >
        <span className="ch-sr-only" aria-live="polite">
          {said}
        </span>
        <div className="ch-hw-count">
          {t.inDays != null && (
            <span className={'ch-hw-count__n' + (word ? ' is-word' : '')}>
              {/* F-12: the number is Home's (whole days to the departure time); the words stay the calendar's. */}
              <b className={word ? undefined : 'ch-num'}>{word ?? t.toGo ?? t.inDays}</b>
              {!word && <small>{(t.toGo ?? t.inDays) === 1 ? 'day to go' : 'days to go'}</small>}
            </span>
          )}
          <div className="ch-hw-count__t">
            <h3>{t.name}</h3>
            {t.destination && <p className="ch-hw-count__where">{t.destination}</p>}
            <p className="ch-hw-count__when ch-num">{keepTokens(t.dates)}</p>
          </div>
        </div>
        <ol className="ch-hw-rail" aria-label="The plan">
          {stops.map((s) => (
            <li key={s.k}>
              <span>{s.k}</span>
              <b className="ch-num">{s.v}</b>
              {s.s && <em>{s.s}</em>}
            </li>
          ))}
        </ol>
        <div className="ch-hw-trip__f">
          {coach ? (
            <span className="ch-hw-stack">
              {names.slice(0, 5).map((n) => (
                <i key={n} aria-hidden="true">
                  {initials(n)}
                </i>
              ))}
              <em className="ch-num">
                {t.travelerCount == null ? 'Travelers not known yet' : t.travelerCount === 0 ? 'No travelers yet' : `${plural(t.travelerCount, 'player')} traveling`}
              </em>
            </span>
          ) : t.mine == null ? (
            <span />
          ) : (
            <span className="ch-hw-you">
              {t.mine && <Icon icon={Check} size={14} />}
              {t.mine ? 'You’re traveling' : 'You’re not on this trip'}
            </span>
          )}
          <span className="ch-hw-trip__a">
            <More data-ctl="CTL-P010-055" onClick={onOpenTravel}>Itinerary</More>
            {coach && onEdit && (
              <Button data-ctl="CTL-P010-056" size="sm" variant="primary" leftIcon={Pencil} onClick={() => onEdit(t)}>
                Edit trip
              </Button>
            )}
          </span>
        </div>
      </Tile>
    );
  }
  // No trip ahead (for a player, none of their own): the week's next event takes the tile, and a team trip they aren't on
  // is one plain line, with no countdown (GAP-H-02).
  const away = coach ? null : (teamTrips[0] ?? null);
  const d = days.findIndex((x) => x.events.length > 0);
  const day = d >= 0 ? days[d]! : null;
  const ev = day?.events[0] ?? null;
  return (
    <Tile id="ch-hw-trip" title="Up next" span={7} dark className={!ev && !away ? 'is-bare' : undefined}>
      <div className="ch-hw-count">
        {ev && (
          <span className={'ch-hw-count__n' + (countLabel(d) ? ' is-word' : '')}>
            <b className={countLabel(d) ? undefined : 'ch-num'}>{countLabel(d) ?? d}</b>
            {!countLabel(d) && <small>days to go</small>}
          </span>
        )}
        <div className="ch-hw-count__t">
          <h3>{ev ? ev.title : coach ? 'No trips planned' : 'Nothing planned yet'}</h3>
          <p className="ch-num">
            {ev && day
              ? [`${day.weekday} ${day.day}`, ev.time, ev.place].filter(Boolean).join(' · ')
              : coach
                ? 'Plan a trip and the team sees the itinerary, the bus time and the hotel here.'
                : 'Trips and events from your coaches show here as soon as they are planned.'}
          </p>
        </div>
      </div>
      {(away || ev || (coach && onPlan)) && (
      <div className="ch-hw-trip__f">
        {/* GAP-H-25: "No trips planned" is the coach's phrase; a player is told about the team's travel. */}
        <span className="ch-hw-you">{away ? `Team away · ${away.name} · ${keepTokens(away.dates)}` : ev ? (coach ? 'No trips planned' : 'No team travel coming up') : ''}</span>
        <span className="ch-hw-trip__a">
          {ev && day && <More data-ctl="CTL-P010-057" href={`/golf/dashboard/calendar?date=${day.date}&event=${ev.id}`}>Open event</More>}
          {coach && onPlan && (
            <Button data-ctl="CTL-P010-058" size="sm" variant="primary" leftIcon={Plane} onClick={onPlan}>
              Plan a trip
            </Button>
          )}
        </span>
      </div>
      )}
    </Tile>
  );
}

// ── Next 7 days ─────────────────────────────────────────────────────────────

/**
 * Seven days you can step through: today and the six after it. A dot is an event, gold is a day on the road. The day you
 * pick lists its events; an event that takes replies shows who has replied (coach) or your answer (player; you answer in
 * Your queue, GAP-H-04). W21 (12 Nov): it said "This week" and "Later this week", so on a Wednesday next Tuesday was this
 * week; it says the next 7 days, and what is coming up in them.
 */
export function WeekTile({ week, role, rsvps, replies, covered, span = 5 }: {
  week: ChTeamHub['week'];
  role: ChTeamHub['role'];
  rsvps: ChTeamHub['rsvps'];
  /** The player's replies this visit (made in the queue), over what loaded. */
  replies: Map<string, ChRsvp>;
  covered: boolean;
  span?: number;
}) {
  const clk = useChClockText();
  const coach = role === 'coach';
  const days = week.days;
  const [sel, setSel] = useState(() => firstBusyDay(days));
  const pick = (i: number) => {
    if (i < 0 || i >= days.length) return;
    if (i !== sel) haptic('select');
    setSel(i);
  };
  const quiet = days.every((d) => !d.events.length && !d.trip);
  const day = days[Math.min(sel, days.length - 1)];
  // What comes after the chosen day, a few events deep: a press opens that day.
  const later = days
    .flatMap((d, i) => (i > sel ? d.events.map((e) => ({ e, d, i })) : []))
    .slice(0, 3);
  const rsvpFor = (id: string) => (rsvps.error ? null : (rsvps.rows.find((r) => r.eventId === id) ?? null));
  return (
    <Tile id="ch-hw-week" title="Next 7 days" span={span} focusable={coach} aside={!week.error && <More data-ctl="CTL-P010-059" href="/golf/dashboard/calendar">Calendar</More>}>
      {week.error ? (
        <RefreshNotice code="CH-10201" title="The next 7 days didn’t load." body={FAILURE_COPY.page} covered={covered} />
      ) : quiet || !day ? (
        <EmptyState
          compact
          code="CH-10301"
          title="Nothing on the calendar in the next 7 days"
          body={coach ? 'Events you add show here, with who has accepted.' : 'Team events show here as your coaches add them.'}
          action={
            coach ? (
              <Button data-ctl="CTL-P010-060" size="sm" leftIcon={Plus} href="/golf/dashboard/calendar?new=1">
                New event
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <WeekStrip
            label="The next 7 days"
            days={days.map((d, i) => ({
              date: d.date,
              top: i === 0 ? 'Today' : d.weekday,
              num: d.day,
              isToday: i === 0,
              dots: d.events.length,
              flag: d.trip ? 'trip' : undefined,
              // F-0011: the name opens with the face, "Today 14" or "Wed 15" (WeekStrip's weekDayName).
              label: `${i === 0 ? `Today ${d.day}, ${d.weekday}` : `${d.weekday} ${d.day}`}: ${dayHolds(d)}`,
            }))}
            selected={day.date}
            onSelect={(date) => pick(days.findIndex((d) => d.date === date))}
          />
          <div className="ch-hw-agenda" aria-live="polite">
            {day.trip && (
              <p className="ch-hw-agenda__trip">
                <Icon icon={Plane} size={13} />
                On the road · {day.trip}
              </p>
            )}
            {/* A trip day is not empty (N13P-40): the trip line above says what is on, so no "Nothing on" under it. */}
            {!day.events.length ? (
              !day.trip && (
                <p className="ch-hw-agenda__none">
                  Nothing on {day.weekday} {day.day}.
                </p>
              )
            ) : (
              <ol>
                {day.events.map((e) => {
                  const r = rsvpFor(e.id);
                  return (
                    <li key={e.id}>
                      <time className="ch-num">{clk(e.time)}</time>
                      <Link data-ctl="CTL-P010-061" href={`/golf/dashboard/calendar?date=${day.date}&event=${e.id}`}>
                        <b>
                          {e.title}
                          {r?.mandatory && <span className="ch-hb-req">Required</span>}
                        </b>
                        {e.place && <span>{e.place}</span>}
                      </Link>
                      {r &&
                        (coach ? (
                          r.counts ? (
                            <ReplyMeter c={r.counts} />
                          ) : (
                            <span className="ch-hw-meter__k">Replies didn’t load</span>
                          )
                        ) : (
                          // GAP-H-04: the queue owns a player's Accept; the week says where each stands, so one event never
                          // offers Accept twice on Home. The event's own page (its link) accepts it too.
                          <ReplyState mine={replies.get(r.eventId) ?? r.mine ?? 'pending'} />
                        ))}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          {later.length > 0 && (
            <div className="ch-hw-later">
              <span>Coming up</span>
              <ol>
                {later.map(({ e, d, i }) => (
                  <li key={e.id}>
                    <button data-ctl="CTL-P010-062" type="button" onClick={() => pick(i)}>
                      <time className="ch-num">
                        {d.weekday} {d.day}
                      </time>
                      <b>{e.title}</b>
                      <em className="ch-num">{clk(e.time)}</em>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </Tile>
  );
}

/** Owner, 2026-12-03 (accept, not RSVP): accepted or not; an older Maybe or Can't make it reads plainly as it was. */
const REPLY_STATE: Record<ChRsvp, string> = { accepted: 'Accepted', tentative: 'Maybe', declined: 'Declined', pending: 'Not accepted yet' };

/** A player's answer on the week, as a status: Accepted, or "Not accepted yet" in the warning ink (the queue asks for it). */
function ReplyState({ mine }: { mine: ChRsvp }) {
  return (
    <span className={'ch-hw-meter__k' + (mine === 'pending' ? ' is-warn' : '')}>
      <span className="ch-sr-only">You: </span>
      {REPLY_STATE[mine]}
    </span>
  );
}

/**
 * The reply tally glides to new counts (motion audit 2026-12-03, lane 4): the segments take their new widths in layout at
 * once, then each is drawn from where it stood (translateX and scaleX from the left edge; plain colour, so nothing
 * stretches) to its place, over the base beat on the iOS curve. A segment that appears grows from nothing at its place.
 * Only on a real change after mount (useChangedValue); Reduce Motion and Animations off show the new tally at once.
 */
function useMeterGlide(track: RefObject<HTMLSpanElement | null>, key: string) {
  const { seq } = useChangedValue(key);
  const reduced = useChReducedMotion();
  const last = useRef(new Map<string, { x: number; w: number }>());
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const before = last.current;
    const now = new Map<string, { x: number; w: number }>();
    for (const seg of el.querySelectorAll<HTMLElement>('[data-k]')) now.set(seg.dataset.k!, { x: seg.offsetLeft, w: seg.offsetWidth });
    last.current = now;
    if (seq === 0 || reduced || chMotionModeNow() !== 'full') return;
    for (const seg of el.querySelectorAll<HTMLElement>('[data-k]')) {
      const to = now.get(seg.dataset.k!)!;
      const from = before.get(seg.dataset.k!) ?? { x: to.x, w: 0 };
      if (!to.w || typeof seg.animate !== 'function' || (from.x === to.x && from.w === to.w)) continue;
      seg.animate([{ transform: `translateX(${from.x - to.x}px) scaleX(${from.w / to.w})` }, { transform: 'none' }], { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS });
    }
  }, [seq, key, reduced, track]);
}

/**
 * The coach's figure for an event (owner, 2026-12-03: accept, not RSVP): "N not accepted" in the warning ink while any
 * invitee hasn't, else how many accepted. The meter is accepted against not accepted; an older Maybe or Can't make it is
 * one plain grey segment between, never a breakdown.
 */
function ReplyMeter({ c }: { c: { going: number; maybe: number; no: number; none: number } }) {
  const all = c.going + c.maybe + c.no + c.none;
  const before = c.maybe + c.no;
  const track = useRef<HTMLSpanElement>(null);
  useMeterGlide(track, `${c.going}|${before}|${c.none}`);
  return (
    <span className="ch-hw-meter" title={repliesLine(c, false)}>
      {all > 0 && (
        <span ref={track} className="ch-hw-meter__t" aria-hidden="true">
          {c.going > 0 && <i data-k="going" className="is-going" style={{ flex: c.going }} />}
          {before > 0 && <i data-k="before" className="is-no" style={{ flex: before }} />}
          {c.none > 0 && <i data-k="none" className="is-none" style={{ flex: c.none }} />}
        </span>
      )}
      <span className={'ch-hw-meter__k ch-num' + (c.none > 0 ? ' is-warn' : '')}>
        {all === 0 ? 'No one invited' : c.none > 0 ? `${c.none} not accepted` : c.going === all ? `All ${all} accepted` : `${c.going} of ${all} accepted`}
        <span className="ch-sr-only">: {repliesLine(c, false)}</span>
      </span>
    </span>
  );
}

// ── Waiting on (coach) ──────────────────────────────────────────────────────

/**
 * W22 (12 Nov): a cell is one figure and its heading says what it counts. "1 late 3" (one late of three tasks) and
 * "none in 14 days 0" read as one number; late tasks are a column of their own, and rounds are only the count (the foot
 * says who played in the last 14 days).
 */
const COLUMNS: Array<[Exclude<LedgerKey, 'owed'>, string]> = [
  ['name', 'Player'],
  ['replies', 'To accept'],
  ['posts', 'Posts'],
  ['tasks', 'Tasks'],
  ['late', 'Late'],
  ['rounds', 'Rounds'],
];

/** One figure: a count, a quiet 0, or a dash when its list didn't load. `warn` takes the warning ink (late, no rounds). */
function Figure({ n, warn = false }: { n: number | null; warn?: boolean }) {
  if (n == null)
    return (
      <span className="ch-hw-led__x" title="Didn’t load">
        —<span className="ch-sr-only">didn’t load</span>
      </span>
    );
  if (n === 0 && !warn) return <span className="ch-hw-led__0 ch-num">0</span>;
  return (
    <span className="ch-hw-led__n">
      <b className={'ch-num' + (warn ? ' is-warn' : '')}>{n}</b>
    </span>
  );
}

function Owed({ row, onOpen }: { row: ChHubLedgerRow; onOpen: (tab: ChHubTab) => void }) {
  const groups: Array<[string, Array<{ id: string; title: string; late?: boolean }> | null, ChHubTab | null]> = [
    ['To accept', row.replies, null],
    ['To acknowledge', row.posts, 'ann'],
    ['Open tasks', row.tasks, 'tasks'],
  ];
  const shown = groups.filter(([, items]) => items && items.length);
  if (!shown.length) return <p className="ch-hw-owed__none">{row.name.split(' ')[0]} is all square.</p>;
  return (
    <div className="ch-hw-owed">
      {shown.map(([label, items, tab]) => (
        <div key={label}>
          <span>{label}</span>
          <ul>
            {items!.map((x) => (
              <li key={x.id} className={x.late ? 'is-late' : undefined}>
                {x.title}
                {x.late && <em> · late</em>}
              </li>
            ))}
          </ul>
          {tab && <More data-ctl="CTL-P010-063" onClick={() => onOpen(tab)}>{tab === 'ann' ? 'Announcements' : 'Tasks'}</More>}
        </div>
      ))}
    </div>
  );
}

/**
 * Who owes what, one row a player: replies due, posts not acknowledged, open tasks (late in amber) and rounds in
 * 30 days. It opens on whoever owes the most; a column heading sorts by it (again to turn it round), and a name opens
 * what they owe by title.
 */
export function WaitingOn({ rows, pulse, playersError, onOpen }: {
  rows: ChHubLedgerRow[];
  pulse: ChTeamHub['pulse'];
  playersError: boolean;
  onOpen: (tab: ChHubTab) => void;
}) {
  const phone = useChPhone();
  const [sort, setSort] = useState<{ key: LedgerKey; flipped: boolean }>({ key: 'owed', flipped: false });
  const [open, setOpen] = useState<string | null>(null);
  // One id per copy of the tile, and a key points at its panel only while the panel is there (MAC-08, PMAC-13).
  const uid = useId();
  const panel = (id: string) => `${uid}-owe-${id}`;
  const lateRows = rows.filter((r) => lateBy(r) > 0).length;
  const sorted = ledgerSorted(rows, sort.key, sort.flipped);
  const by = (key: LedgerKey) => {
    haptic('select');
    setSort((s) => (s.key === key ? { key, flipped: !s.flipped } : { key, flipped: false }));
  };
  const toggle = (id: string) => {
    haptic('select');
    setOpen((o) => (o === id ? null : id));
  };
  const ariaSort = (key: LedgerKey): 'ascending' | 'descending' | undefined => {
    if (sort.key !== key) return undefined;
    const most = key === 'rounds' ? sort.flipped : !sort.flipped;
    return key === 'name' ? (sort.flipped ? 'descending' : 'ascending') : most ? 'descending' : 'ascending';
  };
  const late = (r: ChHubLedgerRow) => r.tasks?.filter((t) => t.late).length ?? 0;
  return (
    <Tile
      id="ch-hw-owe"
      title="Waiting on"
      span={8}
      className="ch-hw--ledger"
      // W22: who has a late task, not who owes anything (everyone owes a reply in a week with events, so that flagged the
      // whole team). The ledger itself ranks by what is owed.
      aside={!playersError && rows.length > 0 && <span className="ch-hw__k ch-num">{lateRows === 0 ? 'Nothing late' : `${lateRows} with a late task`}</span>}
    >
      {playersError ? (
        // The page's own notice (CH-10208, or CH-1209 with another failure) carries Try again: no second one here.
        <p className="ch-hw-agenda__none">Who owes what shows once the team list loads.</p>
      ) : !rows.length ? (
        <EmptyState compact code="CH-10310" title="No players on the roster yet" body="Add them in Roster and what each one owes shows here." />
      ) : phone ? (
        <ul className="ch-hw-ledm">
          {sorted.map((r) => {
            const parts = [
              r.replies?.length ? `${r.replies.length} to accept` : null,
              r.posts?.length ? plural(r.posts.length, 'post') : null,
              r.tasks?.length ? plural(r.tasks.length, 'task') : null,
            ].filter(Boolean);
            return (
              <li key={r.id} className={open === r.id ? 'is-open' : undefined}>
                <button data-ctl="CTL-P010-064" type="button" aria-expanded={open === r.id} aria-controls={open === r.id ? panel(r.id) : undefined} onClick={() => toggle(r.id)}>
                  <b>{r.name}</b>
                  <span className={'ch-num' + (late(r) ? ' is-warn' : '')}>
                    {parts.length ? parts.join(' · ') : 'All square'}
                    {late(r) > 0 && `, ${late(r)} late`}
                  </span>
                  {/* F-11: the window is said on the row, so "0 rounds" never reads as "never". */}
                  <em className="ch-num">{r.rounds ? (r.rounds.n ? `${plural(r.rounds.n, 'round')} in 30 days` : 'None in 30 days') : '—'}</em>
                  <Icon icon={ChevronDown} size={15} />
                </button>
                {open === r.id && (
                  <div id={panel(r.id)}>
                    <Owed row={r} onOpen={onOpen} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <table className="ch-hw-led">
          <caption className="ch-sr-only">
            What each player owes: events to accept, posts to acknowledge, open tasks, late tasks and rounds in 30 days. {sort.key === 'owed' ? 'Most owed first.' : `Sorted by ${sort.key}.`} Choose a heading to sort, a name to see the items.
          </caption>
          <thead>
            <tr>
              {COLUMNS.map(([k, label]) => (
                <th key={k} scope="col" aria-sort={ariaSort(k)}>
                  <button data-ctl="CTL-P010-065" type="button" className={sort.key === k ? 'is-on' : undefined} onClick={() => by(k)}>
                    {label}
                    {k === 'rounds' && <small> 30 d</small>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <LedgerRow key={r.id} r={r} panelId={panel(r.id)} open={open === r.id} onToggle={() => toggle(r.id)} late={late(r)} onOpen={onOpen} />
            ))}
          </tbody>
        </table>
      )}
      {pulse && pulse.players > 0 && !playersError && rows.length > 0 && (
        <p className="ch-hw-foot ch-num">
          {plural(pulse.rounds30, 'round')} in 30 days · {pulse.active14} of {pulse.players} played in the last 14
        </p>
      )}
    </Tile>
  );
}

function LedgerRow({ r, panelId, open, onToggle, late, onOpen }: { r: ChHubLedgerRow; panelId: string; open: boolean; onToggle: () => void; late: number; onOpen: (tab: ChHubTab) => void }) {
  return (
    <>
      <tr className={open ? 'is-open' : undefined}>
        <th scope="row">
          <button data-ctl="CTL-P010-066" type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={onToggle}>
            <Icon icon={ChevronDown} size={14} />
            {r.name}
          </button>
        </th>
        <td>
          <Figure n={r.replies?.length ?? null} />
        </td>
        <td>
          <Figure n={r.posts?.length ?? null} />
        </td>
        <td>
          <Figure n={r.tasks?.length ?? null} />
        </td>
        <td>
          <Figure n={r.tasks ? late : null} warn={late > 0} />
        </td>
        <td>
          <Figure n={r.rounds?.n ?? null} warn={r.rounds?.n === 0} />
        </td>
      </tr>
      {open && (
        <tr className="ch-hw-led__more" id={panelId}>
          <td colSpan={COLUMNS.length}>
            <Owed row={r} onOpen={onOpen} />
          </td>
        </tr>
      )}
    </>
  );
}

// ── The latest post ─────────────────────────────────────────────────────────

/**
 * The newest post. A coach sees how many have acknowledged it and a disc for each who hasn't (pick one to name them);
 * a player reads it and says Got it here.
 */
export function PostTile({ a, role, error, covered, acked, pending, onAck, onOpenPosts }: {
  a: ChHubAnnouncement | null;
  role: ChTeamHub['role'];
  error: boolean;
  covered: boolean;
  acked: boolean;
  pending: boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
  onOpenPosts: () => void;
}) {
  const clk = useChClockText();
  const coach = role === 'coach';
  const [who, setWho] = useState<string | null>(null);
  const span = coach ? 4 : 5;
  if (error) {
    return (
      <Tile id="ch-hw-post" title="Latest post" span={span}>
        <RefreshNotice code="CH-10206" title="Announcements didn’t load." body={FAILURE_COPY.page} covered={covered} />
      </Tile>
    );
  }
  if (!a) {
    return (
      <Tile id="ch-hw-post" title="Latest post" span={span}>
        <EmptyState compact code="CH-10307" title="No announcements yet" body={coach ? 'Post one and see who has read it.' : 'Posts from your coaches show here.'} />
      </Tile>
    );
  }
  const verb = a.needAck ? 'acknowledged' : 'read';
  const left = Math.max(0, a.recipients - a.ackCount);
  const names = a.notAcked ?? null;
  return (
    <Tile id="ch-hw-post" title="Latest post" span={span} aside={<span className="ch-hw__k ch-num">{clk(a.when)}</span>}>
      <div className="ch-hw-post">
        <b className="ch-hw-post__t">{a.title}</b>
        <span className="ch-hw-post__by">
          {a.by}
          {a.byRole ? ` · ${a.byRole}` : ''}
        </span>
        <p className={'ch-hw-post__b' + (coach ? ' is-short' : '')}>{a.body}</p>
      </div>
      {coach ? (
        <>
          <div className="ch-hw-reads">
            <b className="ch-num">{a.ackCount}</b>
            <span className="ch-num">
              of {a.recipients} {verb}
            </span>
          </div>
          <span className="ch-hw-track" aria-hidden="true">
            <i style={{ '--ch-hw-p': a.recipients ? a.ackCount / a.recipients : 0 } as CSSProperties} />
          </span>
          {names && names.length > 0 ? (
            <div className="ch-hw-discs">
              <span className="ch-hw-discs__k">Not yet</span>
              <div role="group" aria-label={`Who hasn’t ${verb} it`}>
                {names.map((n) => (
                  <button data-ctl="CTL-P010-067"
                    key={n}
                    type="button"
                    aria-pressed={who === n}
                    aria-label={`${initials(n)}, ${n}`}
                    onClick={() => {
                      haptic('select');
                      setWho((w) => (w === n ? null : n));
                    }}
                  >
                    {initials(n)}
                  </button>
                ))}
              </div>
              <p className="ch-hw-discs__line" aria-live="polite">
                {who ? `${who} hasn’t ${verb} it yet.` : `${plural(names.length, 'player')} still to go.`}
              </p>
            </div>
          ) : (
            <p className="ch-hw-discs__line">{a.recipients > 0 && left === 0 ? `Everyone has ${verb} it.` : names == null ? '' : 'No one is waiting on it.'}</p>
          )}
        </>
      ) : null}
      <div className="ch-hw-post__f">
        {!coach && a.needAck && <Acknowledgement a={a} acked={acked} pending={pending} onAck={onAck} />}
        <More data-ctl="CTL-P010-068" onClick={onOpenPosts}>{coach ? 'Open post' : 'All announcements'}</More>
      </div>
    </Tile>
  );
}

// ── Tasks (coach) ───────────────────────────────────────────────────────────

/** The team's tasks: done, left and late across every assignment, and the three soonest open ones (each opens on Tasks). */
export function TasksTile({ data, figures, isDone, covered, onAssign, onFocus, onOpenTasks }: {
  data: ChTeamHub['tasks'];
  figures: TaskFigures | null;
  isDone: (t: ChHubTask) => boolean;
  covered: boolean;
  onAssign: () => void;
  onFocus: (t: ChHubTask) => void;
  onOpenTasks: () => void;
}) {
  const open = data.rows.filter((t) => !isDone(t));
  const soon = [...open].sort((a, b) => (a.status === 'overdue' ? 0 : 1) - (b.status === 'overdue' ? 0 : 1) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).slice(0, 3);
  const total = figures ? figures.done + figures.left : 0;
  return (
    <Tile id="ch-hw-tasks" title="Tasks" span={5} aside={!data.error && data.rows.length > 0 && <More data-ctl="CTL-P010-069" onClick={onOpenTasks}>All tasks</More>}>
      {data.error ? (
        <RefreshNotice code="CH-10203" title="Tasks didn’t load." body={FAILURE_COPY.page} covered={covered} />
      ) : !data.rows.length ? (
        <EmptyState
          compact
          code="CH-10303"
          title="No tasks assigned"
          body="Assign a task and see who has done it."
          action={
            <Button data-ctl="CTL-P010-070" size="sm" leftIcon={Plus} onClick={onAssign}>
              Assign a task
            </Button>
          }
        />
      ) : (
        <>
          {figures && (
            <>
              <dl className="ch-hw-figs">
                <div>
                  <dt>open</dt>
                  <dd className="ch-num">{figures.open}</dd>
                </div>
                <div className={figures.overdue > 0 ? 'is-warn' : undefined}>
                  <dt>overdue</dt>
                  <dd className="ch-num">{figures.overdue}</dd>
                </div>
                <div>
                  <dt>complete</dt>
                  <dd className="ch-num">{figures.complete}</dd>
                </div>
              </dl>
              <span className="ch-hw-track" role="img" aria-label={`${figures.done} of ${total} player assignments done`}>
                <i style={{ '--ch-hw-p': total ? figures.done / total : 0 } as CSSProperties} />
              </span>
              <span className="ch-hw-figs-note ch-num">
                {figures.done} of {total} player assignments done
              </span>
            </>
          )}
          {soon.length === 0 ? (
            <p className="ch-hw-agenda__none">Every task is done.</p>
          ) : (
            <ol className="ch-hw-tlist">
              {soon.map((t) => (
                <li key={t.id}>
                  <button data-ctl="CTL-P010-071" type="button" onClick={() => onFocus(t)}>
                    <span>
                      <b>{t.title}</b>
                      <em className={'ch-num' + (t.status === 'overdue' ? ' is-warn' : '')}>{t.status === 'overdue' ? `Overdue · ${t.due}` : (t.due ?? 'No date')}</em>
                    </span>
                    {t.done && (
                      <span className="ch-hw-mini">
                        <span className="ch-sr-only">{`, ${t.done[0]} of ${t.done[1]} done`}</span>
                        <b className="ch-num" aria-hidden="true">
                          {t.done[0]}/{t.done[1]}
                        </b>
                        <i style={{ '--ch-hw-p': t.done[1] ? t.done[0] / t.done[1] : 0 } as CSSProperties} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Tile>
  );
}

// ── Your queue (player) ─────────────────────────────────────────────────────

function QueueTask({ t, d, pending, onToggle }: { t: ChHubTask; d: boolean; pending: boolean; onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult> }) {
  const save = useTaskSave(d, onToggle);
  return (
    <button data-ctl="CTL-P010-072" type="button" className="ch-hb-check" aria-pressed={d} aria-label={`${t.title}${d ? ', done' : ''}`} disabled={pending} aria-busy={pending} onClick={() => void save.run(t, !d)}>
      {d && <Icon icon={Check} size={13} />}
    </button>
  );
}

/** The queue shows this many until asked for the rest, so it never outgrows the trip beside it. */
const QUEUE_SHOWN = 4;

/**
 * Everything asked of the player in one list: replies (answer in place), posts (Got it) and tasks (tick). An answered
 * row stays, showing its answer, so nothing moves under the pointer; the count says what is left.
 */
export function QueueTile({ items, left, failed, covered, replies, isPending, onReply, isAcked, ackPending, onAck, isDone, taskPending, onToggle, postWaiting = false }: {
  items: QueueItem[];
  /** The featured post, left out of the queue (it has its own Got it), still waits on the player. */
  postWaiting?: boolean;
  left: number;
  /** The parts of the queue whose read failed: replies, posts, tasks. */
  failed: { replies: boolean; posts: boolean; tasks: boolean };
  covered: boolean;
  replies: Map<string, ChRsvp>;
  isPending: (r: ChHubRsvp) => boolean;
  onReply: (r: ChHubRsvp, status: Exclude<ChRsvp, 'pending'>) => Promise<ServerResult>;
  isAcked: (a: ChHubAnnouncement) => boolean;
  ackPending: (a: ChHubAnnouncement) => boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
  isDone: (t: ChHubTask) => boolean;
  taskPending: (t: ChHubTask) => boolean;
  onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult>;
}) {
  const [all, setAll] = useState(false);
  const clk = useChClockText();
  // A failed part says so in its own words; a failed announcements read is the post tile's to say.
  const down = failed.replies || failed.tasks;
  return (
    <Tile id="ch-hw-queue" title="Your queue" span={5} focusable aside={!down && items.length > 0 && <span className={'ch-hw__k ch-num' + (left ? ' is-on' : '')}>{left === 0 ? 'All done' : `${left} to do`}</span>}>
      {failed.replies && <RefreshNotice code="CH-10201" title="Your events didn’t load." body={FAILURE_COPY.page} covered={covered} />}
      {failed.tasks && <RefreshNotice code="CH-10203" title="Your tasks didn’t load." body={FAILURE_COPY.page} covered={covered} />}
      {!items.length && !down ? (
        // With the featured post still waiting, "nothing is asked" was untrue on the same screen (iPhone pass, 12 Dec 2026).
        <EmptyState
          compact
          code="CH-10303"
          title={postWaiting ? 'Just the team post' : 'Nothing is asked of you'}
          body={postWaiting ? 'It’s waiting on your Got it. Events to accept and tasks from your coaches land here too.' : 'Events to accept, posts to acknowledge and tasks from your coaches land here.'}
        />
      ) : items.length > 0 && (
        <ol className="ch-hw-q">
          {(all ? items : items.slice(0, QUEUE_SHOWN)).map((q) => {
            if (q.kind === 'reply') {
              const mine = replies.get(q.r.eventId) ?? q.r.mine ?? 'pending';
              return (
                <li key={q.key} className={mine !== 'pending' ? 'is-done' : undefined}>
                  <span className="ch-hw-q__b">
                    <span className="ch-hw-q__k ch-num">
                      Accept · {q.r.weekday} {q.r.day}
                    </span>
                    <b>
                      {q.r.title}
                      {q.r.mandatory && <span className="ch-hb-req">Required</span>}
                    </b>
                    <span className="ch-num">{clk(q.r.meta)}</span>
                  </span>
                  <ReplyChoices r={q.r} mine={mine} pending={isPending(q.r)} onReply={onReply} />
                </li>
              );
            }
            if (q.kind === 'post') {
              const done = isAcked(q.a);
              return (
                <li key={q.key} className={done ? 'is-done' : undefined}>
                  <span className="ch-hw-q__b">
                    <span className="ch-hw-q__k">Acknowledge · {clk(q.a.when)}</span>
                    <b>{q.a.title}</b>
                    <span>{q.a.by}</span>
                  </span>
                  <Acknowledgement a={q.a} acked={done} pending={ackPending(q.a)} onAck={onAck} />
                </li>
              );
            }
            const d = isDone(q.t);
            const late = q.t.status === 'overdue' && !d;
            return (
              <li key={q.key} className={'is-task' + (d ? ' is-done' : '')}>
                <QueueTask t={q.t} d={d} pending={taskPending(q.t)} onToggle={onToggle} />
                <span className="ch-hw-q__b">
                  {/* L-068: the kicker names a row that is not the list's usual kind; a task is the usual kind. */}
                  <b>{q.t.title}</b>
                  <span
                    className={'ch-num' + (late ? ' is-warn' : '')}
                    role={taskPending(q.t) ? 'status' : undefined}
                    data-ch-code={taskPending(q.t) ? 'CH-10410' : undefined}
                    aria-label={taskPending(q.t) ? `Saving ${q.t.title}` : undefined}
                  >
                    {taskPending(q.t) ? 'Saving…' : d ? 'Done' : late ? `Overdue · ${q.t.due}` : (q.t.due ?? 'No date')}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {items.length > QUEUE_SHOWN && (
        <button data-ctl="CTL-P010-073" type="button" className="ch-hw-more ch-hw-q__all" aria-expanded={all} onClick={() => setAll((x) => !x)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
          <Icon icon={ChevronDown} size={13} />
        </button>
      )}
    </Tile>
  );
}

// ── Files (player) ──────────────────────────────────────────────────────────

/** The team's newest files, each opened with a tap, and the way to the rest. */
export function FilesTile({ data, opening, covered, onOpen, onOpenDocs }: {
  data: ChTeamHub['documents'];
  opening: string | null;
  covered: boolean;
  onOpen: (f: ChHubFile) => void;
  onOpenDocs: () => void;
}) {
  // The newest across every folder (GAP-H-14): the folders keep first-seen order and sort newest first only inside each, so
  // flattening them listed the first folder's files. A stable sort on when each file's date is; an unknown one goes last.
  const files = data.folders.flatMap((f) => f.files.map((x) => ({ ...x, folder: f.name }))).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  return (
    <Tile id="ch-hw-files" title="Files" span={5} aside={!data.error && files.length > 4 && <More data-ctl="CTL-P010-074" onClick={onOpenDocs}>{`All ${files.length}`}</More>}>
      {data.error ? (
        <RefreshNotice code="CH-10204" title="Documents didn’t load." body="Your files are safe. Try again." covered={covered} />
      ) : !files.length ? (
        <EmptyState compact code="CH-10304" title="No documents yet" body="Files your coaches share show here." />
      ) : (
        <ul className="ch-hw-files">
          {files.slice(0, 4).map((f) => (
            <li key={f.id}>
              <button data-ctl="CTL-P010-075" type="button" onClick={() => onOpen(f)} aria-busy={opening === f.id}>
                <span className="ch-hw-files__ty" aria-hidden="true">
                  {f.type}
                </span>
                <span className="ch-hw-files__b">
                  <b>{f.title}</b>
                  <span className="ch-num">{[f.folder, f.size].filter(Boolean).join(' · ')}</span>
                </span>
                <em className="ch-num">{opening === f.id ? 'Opening…' : f.date}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}
