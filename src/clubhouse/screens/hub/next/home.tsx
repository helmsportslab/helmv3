"use client";

/**
 * Team Hub "Next up", Home (docs/clubhouse/team-hub SPEC 3): the focal card (the next trip, else the next event), Waiting
 * on (coach) or Your queue (player), the next 7 days, and the latest post. Desktop: two columns; phone: one, in that order.
 */
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Megaphone,
  Pencil,
  Plane,
} from "lucide-react";
import { useState } from "react";
import type {
  ChHubAnnouncement,
  ChHubDay,
  ChHubLedgerRow,
  ChHubRsvp,
  ChHubTask,
  ChHubTrip,
  ChRsvp,
} from "../../../data/hub";
import { Button } from "../../../ui/Button";
import { EmptyState } from "../../../ui/States";
import { Icon } from "../../../ui/Icon";
import { haptic } from "../../../lib/haptics";
import { plural, pluralWord } from "../../../lib/plural";
import {
  countdownWords,
  listInWords,
  owedWords,
} from "../../../lib/hub-tab-logic";
import { lateBy, ledgerSorted, owedBy, tripStay } from "../hub-summary";
import { Acknowledgement, ReplyChoices, useTaskSave } from "../parts";
import {
  HubCard,
  HubCoin,
  HubFaces,
  HubFailed,
  HubQuiet,
  HubSquare,
  HubStep,
} from "./cards";
import { HubFigure } from "./HubFigure";
import type { HubNextProps } from "./types";

const WAITING_ROWS = 5;

/** The focal card's rail: Leaves, Stays, Home (SPEC 3.1). */
function Rail({ t }: { t: ChHubTrip }) {
  const stops: Array<[string, string | null, string | null]> = [
    ["Leaves", t.depart, t.from],
    ["Stays", tripStay(t), t.hotel ? t.destination : null],
    ["Home", t.back, null],
  ];
  return (
    <dl className="ch-hn-rail">
      {stops.map(([k, b, em]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            <b>{b ?? "Not set"}</b>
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
  order,
  onItinerary,
  onEdit,
}: {
  trips: ChHubTrip[];
  coach: boolean;
  order: number;
  onItinerary?: (t: ChHubTrip) => void;
  onEdit?: (t: ChHubTrip) => void;
}) {
  const [i, setI] = useState(0);
  const t = trips[Math.min(i, trips.length - 1)]!;
  const cd = countdownWords(t.toGo ?? t.inDays);
  const page = (d: 1 | -1) => {
    haptic("select");
    setI((n) => Math.max(0, Math.min(trips.length - 1, n + d)));
  };
  return (
    <section className="ch-hn-focal" aria-labelledby={`ch-hn-trip-${t.id}`}>
      <div className="ch-hn-focal__top">
        <span className="ch-hn-kick">Next trip</span>
        {trips.length > 1 && (
          <span className="ch-hn-pager ch-num">
            <button
              data-ctl="CTL-P010-079"
              type="button"
              aria-label="Previous trip"
              disabled={i === 0}
              onClick={() => page(-1)}
            >
              <Icon icon={ChevronLeft} size={16} />
            </button>
            <span aria-live="polite">
              {i + 1} of {trips.length}
            </span>
            <button
              data-ctl="CTL-P010-080"
              type="button"
              aria-label="Next trip"
              disabled={i >= trips.length - 1}
              onClick={() => page(1)}
            >
              <Icon icon={ChevronRight} size={16} />
            </button>
          </span>
        )}
      </div>
      <div className="ch-hn-focal__main">
        {cd && (
          <span className="ch-hn-count">
            {cd.figure != null ? (
              <HubFigure
                value={cd.figure}
                order={order}
                className="ch-hn-count__n"
              />
            ) : (
              <b className="ch-hn-count__w">{cd.word}</b>
            )}
            {cd.figure != null ? <small>{cd.word}</small> : null}
          </span>
        )}
        <span className="ch-hn-focal__name">
          <b id={`ch-hn-trip-${t.id}`}>{t.name}</b>
          <span>{[t.destination, t.dates].filter(Boolean).join(" · ")}</span>
        </span>
      </div>
      <Rail t={t} />
      <div className="ch-hn-focal__foot">
        {coach ? (
          t.travelers && t.travelers.length ? (
            <span className="ch-hn-focal__who">
              <HubFaces names={t.travelers} max={3} onForest />
              <span>
                {plural(
                  t.travelerCount ?? t.travelers.length,
                  "player traveling",
                  "players traveling",
                )}
              </span>
            </span>
          ) : null
        ) : t.mine ? (
          <span className="ch-hn-focal__who">
            <Icon icon={Check} size={15} />
            <span>You’re traveling</span>
          </span>
        ) : null}
        <span className="ch-hn-focal__sp" />
        {onItinerary && (
          <button
            data-ctl="CTL-P010-081"
            type="button"
            className="ch-hn-fbtn"
            onClick={() => onItinerary(t)}
          >
            Itinerary
          </button>
        )}
        {coach && onEdit && (
          <button
            data-ctl="CTL-P010-082"
            type="button"
            className="ch-hn-fbtn is-solid"
            onClick={() => onEdit(t)}
          >
            <Icon icon={Pencil} size={15} />
            Edit trip
          </button>
        )}
      </div>
    </section>
  );
}

/** No trip coming: the next event on the calendar (SPEC 3.1), else nothing. */
function UpNextFocal({ days }: { days: ChHubDay[] }) {
  const day = days.find((d) => d.events.length);
  const ev = day?.events[0];
  if (!day || !ev) return null;
  return (
    <section className="ch-hn-focal" aria-labelledby="ch-hn-upnext">
      <div className="ch-hn-focal__top">
        <span className="ch-hn-kick">Up next</span>
      </div>
      <div className="ch-hn-focal__main">
        <span className="ch-hn-focal__name">
          <b id="ch-hn-upnext">{ev.title}</b>
          <span>
            {[`${day.weekday} ${day.day}`, ev.time, ev.place]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </div>
      <div className="ch-hn-focal__foot">
        <span className="ch-hn-focal__sp" />
        <Button
          data-ctl="CTL-P010-083"
          size="sm"
          variant="secondary"
          href={`/golf/dashboard/calendar?date=${day.date}&event=${ev.id}`}
        >
          Open event
        </Button>
      </div>
    </section>
  );
}

/** A coach's Waiting on (SPEC 3.2): today's figures, then one row per player who owes something. */
function WaitingOn({ p, order }: { p: HubNextProps; order: number }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows: ChHubLedgerRow[] = p.data.ledger ?? [];
  const owing = ledgerSorted(
    rows.filter((r) => owedBy(r) > 0),
    "owed",
  );
  const square = rows.length - owing.length;
  const notAccepted = p.data.rsvps.error
    ? null
    : p.data.rsvps.rows.reduce((n, r) => n + (r.counts?.none ?? 0), 0);
  const unacked = p.data.announcements.error
    ? null
    : p.anns.filter(
        (a) => a.needAck && a.recipients > 0 && a.ackCount < a.recipients,
      ).length;
  const overdue = p.data.tasks.error
    ? null
    : p.tasks.rows.filter((t) => !p.taskDone(t) && t.status === "overdue")
        .length;
  const lateRows = owing.filter((r) => lateBy(r) > 0).length;
  const shown = all ? owing : owing.slice(0, WAITING_ROWS);
  if (p.data.playersError && !rows.length)
    return (
      <HubFailed
        title="Waiting on"
        id="ch-hn-waiting"
        code="CH-10208"
        what="the team list"
        covered={p.covered}
      />
    );
  const figures = [
    notAccepted
      ? { n: notAccepted, after: " not accepted", warn: false }
      : null,
    unacked
      ? {
          n: unacked,
          after: ` ${pluralWord(unacked, "post", "posts")} unacknowledged`,
          warn: false,
        }
      : null,
    overdue
      ? {
          n: overdue,
          after: ` ${pluralWord(overdue, "task", "tasks")} overdue`,
          warn: true,
        }
      : null,
  ].filter((f): f is { n: number; after: string; warn: boolean } => !!f);
  return (
    <HubCard
      title="Waiting on"
      id="ch-hw-week"
      aside={
        lateRows ? (
          <span className="ch-hn-aside">
            {plural(
              lateRows,
              "player with a late task",
              "players with a late task",
            )}
          </span>
        ) : null
      }
    >
      {figures.length > 0 && (
        <p className="ch-hn-sumline">
          {figures.map((f, i) => (
            <span key={f.after} className={f.warn ? "is-warn" : undefined}>
              {i > 0 ? " · " : ""}
              <HubFigure value={f.n} order={order} />
              {f.after}
            </span>
          ))}
        </p>
      )}
      {!owing.length ? (
        <HubQuiet icon={CircleCheck}>
          Everyone is square. No replies, posts or tasks are waiting.
        </HubQuiet>
      ) : (
        <ul className="ch-hn-rows">
          {shown.map((r) => {
            const late = lateBy(r) > 0;
            const isOpen = open === r.id;
            return (
              <li
                key={r.id}
                className={"ch-hn-owe" + (isOpen ? " is-open" : "")}
              >
                <button
                  data-ctl="CTL-P010-084"
                  type="button"
                  className="ch-hn-row"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : r.id)}
                >
                  <HubCoin name={r.name} />
                  <span className="ch-hn-row__b">
                    <b>{r.name}</b>
                    <span className={late ? "is-warn" : undefined}>
                      {owedWords(r)}
                    </span>
                    {r.rounds ? (
                      <span>
                        {r.rounds.n
                          ? plural(r.rounds.n, "round") + " in 30 days"
                          : "None in 30 days"}
                      </span>
                    ) : null}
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
                          <li
                            key={`t${x.id}`}
                            className={x.late ? "is-warn" : undefined}
                          >
                            Task: {x.title}
                            {x.late ? " · late" : ""}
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
        <button
          data-ctl="CTL-P010-085"
          type="button"
          className="ch-hn-link"
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
        >
          {all ? "Show fewer" : `Show all ${owing.length}`}
        </button>
      )}
      {owing.length > 0 && square > 0 && (
        <p className="ch-hn-sq-line">
          {square === 1 ? "1 player all square" : "Everyone else is square"}
        </p>
      )}
    </HubCard>
  );
}

/** A task row a player ticks (Your queue and the Tasks tab share it). */
export function TaskTick({
  t,
  done,
  pending,
  onToggle,
}: {
  t: ChHubTask;
  done: boolean;
  pending: boolean;
  onToggle: HubNextProps["onToggle"];
}) {
  const save = useTaskSave(done, onToggle);
  return (
    <button
      data-ctl="CTL-P010-086"

      type="button"
      className={"ch-hn-check" + (done ? " is-on" : "")}
      aria-pressed={done}
      aria-label={`${t.title}${done ? ", done" : ""}`}
      disabled={pending}
      aria-busy={pending}
      onClick={() => {
        haptic("select");
        void save.run(t, !done);
      }}
    >
      <Icon icon={Check} size={15} />
    </button>
  );
}

/** A player's queue (SPEC 3.2): replies, posts and tasks still asked of them. */
function YourQueue({ p }: { p: HubNextProps }) {
  const q = p.queue;
  if (!q) return null;
  const mine = (r: ChHubRsvp): ChRsvp =>
    p.replies.get(r.eventId) ?? r.mine ?? "pending";
  // A read that failed is never "nothing asked" (SPEC 3.2): with nothing loaded, the card says what didn't load.
  const failed = [
    p.data.rsvps.error && "your events",
    p.data.announcements.error && "posts",
    p.data.tasks.error && "your tasks",
  ].filter((x): x is string => !!x);
  if (failed.length && !q.items.length)
    return (
      <HubFailed
        title="Your queue"
        id="ch-hw-queue"
        code="CH-10205"
        what={listInWords(failed)}
        covered={p.covered}
      />
    );
  return (
    <HubCard
      title="Your queue"
      id="ch-hw-queue"
      aside={
        q.left ? (
          <span className="ch-hn-aside ch-num">{q.left} to do</span>
        ) : null
      }
    >
      {failed.length ? (
        <p className="ch-hn-meta is-warn">
          Couldn’t load {listInWords(failed)}.
        </p>
      ) : null}
      {!q.items.length ? (
        <HubQuiet icon={CircleCheck}>Nothing is asked of you</HubQuiet>
      ) : (
        <ul className="ch-hn-rows">
          {q.items.map((it) =>
            it.kind === "reply" ? (
              <li key={it.key} className="ch-hn-qi">
                <HubSquare icon={CalendarDays} soft />
                <span className="ch-hn-row__b">
                  <b>
                    {it.r.title}
                    {it.r.mandatory ? (
                      <em className="ch-hn-req">Required</em>
                    ) : null}
                  </b>
                  <span>{it.r.meta}</span>
                </span>
                <ReplyChoices
                  r={it.r}
                  mine={mine(it.r)}
                  pending={p.replyPending(it.r)}
                  onReply={p.onReply}
                />
              </li>
            ) : it.kind === "post" ? (
              <li key={it.key} className="ch-hn-qi">
                <HubSquare icon={Megaphone} soft />
                <span className="ch-hn-row__b">
                  <b>{it.a.title}</b>
                  <span>Post · {it.a.when}</span>
                </span>
                <Acknowledgement
                  a={it.a}
                  acked={p.isAcked(it.a)}
                  pending={p.ackPending(it.a)}
                  onAck={p.onAck}
                />
              </li>
            ) : (
              <li
                key={it.key}
                className={"ch-hn-qi" + (p.taskDone(it.t) ? " is-done" : "")}
              >
                <TaskTick
                  t={it.t}
                  done={p.taskDone(it.t)}
                  pending={p.taskPending(it.t)}
                  onToggle={p.onToggle}
                />
                <span className="ch-hn-row__b">
                  <b>{it.t.title}</b>
                  <span
                    className={
                      it.t.status === "overdue" && !p.taskDone(it.t)
                        ? "is-warn"
                        : undefined
                    }
                  >
                    {it.t.status === "overdue"
                      ? `Overdue · ${it.t.due ?? ""}`
                      : it.t.due
                        ? `due ${it.t.due}`
                        : "No date"}
                  </span>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
    </HubCard>
  );
}

/** One event's reply: the coach's "N not accepted" meter, a player's own answer. */
function ReplyMeter({
  r,
  coach,
  mine,
}: {
  r: ChHubRsvp | null;
  coach: boolean;
  mine: ChRsvp | null;
}) {
  if (!r) return null;
  if (coach) {
    if (!r.counts) return null;
    const asked = r.counts.going + r.counts.maybe + r.counts.no + r.counts.none;
    if (!asked) return null;
    const pct = r.counts.going / asked;
    return (
      <span
        className={"ch-hn-meter ch-num" + (r.counts.none ? " is-warn" : "")}
      >
        <span className="ch-hn-meter__bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${pct})` }} />
        </span>
        {r.counts.none ? `${r.counts.none} not accepted` : "All accepted"}
      </span>
    );
  }
  const m = mine ?? "pending";
  return (
    <span
      className={
        "ch-hn-st" +
        (m === "accepted" ? " is-ok" : m === "pending" ? " is-warn" : "")
      }
    >
      {m === "accepted"
        ? "Accepted"
        : m === "pending"
          ? "Not accepted yet"
          : "Answered"}
    </span>
  );
}

/** The next 7 days (SPEC 3.3): one block per day with something on it. */
function NextDays({ p }: { p: HubNextProps }) {
  const coach = p.data.role === "coach";
  if (p.data.week.error)
    return (
      <HubFailed
        title="Next 7 days"
        id="ch-hn-week"
        code="CH-10205"
        what="the next 7 days"
        covered={p.covered}
      />
    );
  const days = p.data.week.days.filter((d) => d.events.length || d.trip);
  const rsvp = (id: string) =>
    p.data.rsvps.error
      ? null
      : (p.data.rsvps.rows.find((r) => r.eventId === id) ?? null);
  return (
    <HubCard
      title="Next 7 days"
      id="ch-hn-week"
      aside={
        <Button
          data-ctl="CTL-P010-087"
          size="sm"
          variant="ghost"
          rightIcon={ChevronRight}
          href="/golf/dashboard/calendar"
        >
          Calendar
        </Button>
      }
    >
      {!days.length ? (
        <HubQuiet icon={CalendarDays}>
          Nothing on the calendar in the next 7 days.
        </HubQuiet>
      ) : (
        <ul className="ch-hn-rows">
          {days.map((d, i) => (
            <li
              key={d.date}
              className={
                "ch-hn-day" +
                (i === 0 && d.date === p.data.week.days[0]?.date
                  ? " is-today"
                  : "")
              }
            >
              <span className="ch-hn-day__n ch-num">
                <b>{d.day}</b>
                <span>
                  {i === 0 && d.date === p.data.week.days[0]?.date
                    ? "Today"
                    : d.weekday}
                </span>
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
                          {r?.mandatory ? (
                            <em className="ch-hn-req">Required</em>
                          ) : null}
                        </b>
                        {e.place ? <span>{e.place}</span> : null}
                      </span>
                      <ReplyMeter
                        r={r}
                        coach={coach}
                        mine={r ? (p.replies.get(r.eventId) ?? r.mine) : null}
                      />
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

/** The newest post, its byline and two lines, the newest three updates, and a player's newest file (SPEC 3.4). */
function LatestPost({ p }: { p: HubNextProps }) {
  const a: ChHubAnnouncement | null = p.featured;
  const coach = p.data.role === "coach";
  if (p.data.announcements.error)
    return (
      <HubFailed
        title="Latest post"
        id="ch-hn-post"
        code="CH-10206"
        what="announcements"
        covered={p.covered}
      />
    );
  const updates = p.data.updates.error ? [] : p.data.updates.rows.slice(0, 3);
  const file = coach
    ? null
    : (p.docs.folders
        .flatMap((f) => f.files)
        .sort((x, y) => (y.at ?? "").localeCompare(x.at ?? ""))[0] ?? null);
  if (!a && !updates.length && !file) return null;
  return (
    <HubCard
      title="Latest post"
      id="ch-hn-post"
      aside={a ? <span className="ch-hn-aside ch-num">{a.when}</span> : null}
    >
      {a ? (
        <div className="ch-hn-lp">
          {(a.urgency === "high" || a.urgency === "urgent") && (
            <span className="ch-hn-urg">
              {a.urgency === "urgent" ? "Urgent" : "High priority"}
            </span>
          )}
          <b className="ch-hn-lp__t">{a.title}</b>
          <p className="ch-hn-lp__b">{a.body}</p>
          <div className="ch-hn-lp__foot">
            {coach ? (
              a.needAck ? (
                <span className="ch-hn-acks ch-num">
                  {a.notAcked && a.notAcked.length ? (
                    <HubFaces names={a.notAcked} />
                  ) : null}
                  {a.ackCount} of {a.recipients} acknowledged
                </span>
              ) : null
            ) : a.needAck ? (
              <Acknowledgement
                a={a}
                acked={p.isAcked(a)}
                pending={p.ackPending(a)}
                onAck={p.onAck}
              />
            ) : null}
            <button
              data-ctl="CTL-P010-088"
              type="button"
              className="ch-hn-link"
              onClick={() => p.go("ann")}
            >
              All posts
            </button>
          </div>
        </div>
      ) : null}
      {updates.length > 0 && (
        <ul className="ch-hn-upd">
          {updates.map((n) => (
            <li key={n.id}>
              <button
                data-ctl="CTL-P010-089"
                type="button"
                onClick={() => p.onOpenUpdate(n)}
              >
                <i
                  className={
                    n.unread && !p.readUpdates.has(n.id)
                      ? "is-unread"
                      : undefined
                  }
                  aria-hidden="true"
                />
                <span>{n.title}</span>
                <em className="ch-num">{n.when}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
      {file && (
        <button
          data-ctl="CTL-P010-090"
          type="button"
          className="ch-hn-filerow"
          onClick={() => p.onOpen(file)}
          disabled={p.opening === file.id}
        >
          <span className="ch-hn-k">Files</span>
          <b>{file.title}</b>
          <em className="ch-num">{file.date}</em>
        </button>
      )}
    </HubCard>
  );
}

export function HubHome({ p }: { p: HubNextProps }) {
  const coach = p.data.role === "coach";
  if (
    p.nothing &&
    !p.data.week.error &&
    p.data.week.days.every((d) => !d.events.length)
  ) {
    return (
      <EmptyState
        size="page"
        code={coach ? "CH-10305" : "CH-10306"}
        shape="rows"
        icon={Megaphone}
        title={coach ? "Nothing posted yet" : "No team updates yet"}
        body={
          coach
            ? "Post an announcement, plan a trip or share a document. Everything you post shows up in your players’ Team Hub."
            : "Announcements, trips and documents from your coaches will show up here."
        }
        secondaryAction={
          coach && p.onPlanTrip ? (
            <Button
              data-ctl="CTL-P010-091"
              leftIcon={Plane}
              onClick={p.onPlanTrip}
            >
              Plan a trip
            </Button>
          ) : undefined
        }
      />
    );
  }
  const focal = p.data.trips.error ? (
    <HubFailed
      title="Next trip"
      id="ch-hn-trip"
      code="CH-10207"
      what="travel"
      covered={p.covered}
    />
  ) : p.upcoming.length ? (
    <TripFocal
      trips={p.upcoming}
      coach={coach}
      order={0}
      onItinerary={() => p.go("travel")}
      onEdit={p.onEditTrip}
    />
  ) : (
    <UpNextFocal days={p.data.week.error ? [] : p.data.week.days} />
  );
  const owed = coach ? <WaitingOn p={p} order={1} /> : <YourQueue p={p} />;
  if (p.phone) {
    return (
      <div className="ch-hn-stack">
        <HubStep order={0}>{focal}</HubStep>
        <HubStep order={1}>{owed}</HubStep>
        <HubStep order={2}>
          <NextDays p={p} />
        </HubStep>
        <HubStep order={3}>
          <LatestPost p={p} />
        </HubStep>
      </div>
    );
  }
  return (
    <div className="ch-hn-cols">
      <div className="ch-hn-stack">
        <HubStep order={0}>{focal}</HubStep>
        <HubStep order={2}>
          <NextDays p={p} />
        </HubStep>
      </div>
      <div className="ch-hn-stack">
        <HubStep order={1}>{owed}</HubStep>
        <HubStep order={3}>
          <LatestPost p={p} />
        </HubStep>
      </div>
    </div>
  );
}
