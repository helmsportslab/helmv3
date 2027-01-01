'use client';

/**
 * Recent rounds and This week (RD-003 PR 3): the two workspaces the board added. Nothing here is a made-up feature: a round
 * card is the Team rounds row with its holes, a day is the week the hub already reads, a reply is the one Home held.
 */
import { Bus, ChevronRight, Flag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import type { ChHubRsvp, ChHubWeekEvent, ChRsvp, ChTeamHub } from '../../../data/hub';
import type { ChHubRound } from '../../../data/hub-rounds-shape';
import { changeTone, formatToPar } from '../../../lib/format';
import { plural } from '../../../lib/plural';
import { EMPTY_COPY } from '../../../ui/empty-copy';
import { Icon } from '../../../ui/Icon';
import { rebuiltHref } from '../../../shell/nav';
import { HubCard, HubCoin } from '../next/cards';
import type { HubNextProps } from '../next/types';
import { ReplyChoices } from '../parts';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { namesLine, notAcceptedCount, parSpread, quietPlayers } from '../detail/model';
import { ParSpread, SpreadFigures } from '../detail/ParSpread';
import { DateSeat } from '../detail/Seat';
import { TileFailed } from './tiles/Tile';
import { GreensStrip } from './GreensStrip';
import { roundsHead, roundsMore, sgShare, slipView } from './board-model';

/** The score in the card's own notation: ringed under par, boxed over it, plain at even. To par is the words beside it. */
function ScoreMark({ score, toPar }: { score: number | null; toPar: number | null }) {
  const par = toPar == null ? '—' : formatToPar(toPar);
  return (
    <span className="ch-ws-score ch-num">
      {score == null ? null : <b className={toPar == null || toPar === 0 ? undefined : toPar < 0 ? 'is-under' : 'is-over'}>{score}</b>}
      <span>{par}</span>
    </span>
  );
}

function RoundCard({ r, coach, review }: { r: ChHubRound; coach: boolean; review: string | null }) {
  const v = slipView(r, coach);
  const share = sgShare(r.sg);
  const inner = (
    <>
      <span className="ch-ws-round__top">
        {coach ? <HubCoin name={r.player} /> : null}
        <span className="ch-ws-round__who">
          <b>{v.title}</b>
          <span>{[v.sub, v.date].filter(Boolean).join(' · ')}</span>
        </span>
        <ScoreMark score={r.score} toPar={r.toPar} />
      </span>
      {v.strip ? (
        <span className="ch-ws-round__greens">
          <GreensStrip strip={v.strip} />
          {v.greens ? <span className="ch-num">{v.greens}</span> : null}
        </span>
      ) : v.asTotal ? (
        <span className="ch-ws-round__note">Posted as a total</span>
      ) : null}
      {r.sg != null || r.putts != null ? (
        <span className="ch-ws-round__foot">
          {r.sg != null ? (
            <span className="ch-ws-sg">
              <span className="ch-ws-sg__bar" aria-hidden="true">
                <i className={changeTone(r.sg, false) === 'is-loss' ? 'is-loss' : undefined} style={{ insetInlineStart: `${share < 0 ? 50 + share * 50 : 50}%`, inlineSize: `${Math.abs(share) * 50}%` }} />
              </span>
              <span className="ch-num">{`${v.sg} strokes gained`}</span>
            </span>
          ) : (
            <span />
          )}
          {r.putts != null ? (
            <span className="ch-ws-putts ch-num">
              <b>{r.putts}</b>
              <span>putts</span>
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
  return review ? (
    <Link data-ctl="CTL-P010-116" href={review} className="ch-ws-round">
      {inner}
    </Link>
  ) : (
    <div className="ch-ws-round">{inner}</div>
  );
}

/** The run of scores the list below is made of, its three figures, and for a coach who has not been out. */
function RoundsRun({ data }: { data: ChTeamHub }) {
  const coach = data.role === 'coach';
  const spread = parSpread(data.rounds.rows, coach);
  const out = coach ? quietPlayers(data.pulse) : null;
  if (!spread && !out?.quiet.length) return null;
  return (
    <HubCard title="Scores against par" id="ch-hd-run" className="ch-br-frame" aside={spread ? <span className="ch-hn-aside ch-num">{`Last ${spread.bars.length} full rounds`}</span> : null}>
      {spread ? (
        <div className="ch-hd-runbody">
          <ParSpread spread={spread} coach={coach} />
          <SpreadFigures spread={spread} />
        </div>
      ) : (
        <p className="ch-hn-meta">Three full rounds draw a chart here.</p>
      )}
      {out?.quiet.length ? (
        <p className="ch-hd-quietly">
          <b>No scoring round in 14 days</b>
          {/* Practice rounds are in the list below but not in this count, as on Home and Roster. */}
          <span>{`${out.players > 1 && out.quiet.length === out.players ? `All ${plural(out.players, 'player')}` : out.quiet.join(', ')}. Practice rounds don’t count here.`}</span>
        </p>
      ) : null}
    </HubCard>
  );
}

export function RoundsWorkspace({ data, covered }: { data: ChTeamHub; covered: boolean }) {
  const coach = data.role === 'coach';
  const { rounds } = data;
  const all = rebuiltHref('/golf/dashboard/rounds', data.role);
  if (rounds.error) return <TileFailed what="rounds" code="CH-10213" covered={covered} warn />;
  if (!rounds.rows.length) {
    const post = rebuiltHref('/golf/dashboard/rounds/new', data.role);
    return (
      <div className="ch-ws-empty">
        <b>{coach ? 'No rounds posted yet' : 'You have not posted a round yet'}</b>
        <span>{coach ? 'Rounds your players post show up here, newest first.' : 'Post a round and it shows up here.'}</span>
        {!coach && post ? (
          <Link data-ctl="CTL-P010-128" href={post} className="ch-ws-more">
            Post a round
          </Link>
        ) : null}
      </div>
    );
  }
  const more = roundsMore(rounds.total, rounds.rows.length, coach);
  return (
    <div className="ch-hn-stack">
      <RoundsRun data={data} />
      <p className="ch-ws-lead">{roundsHead(rounds.total, coach)}</p>
      <ul className="ch-hn-card ch-ws-list">
        {rounds.rows.map((r) => (
          <li key={r.id}>
            <RoundCard r={r} coach={coach} review={rebuiltHref(`/golf/dashboard/rounds/${r.id}`, data.role)} />
          </li>
        ))}
      </ul>
      {all ? (
        <p className="ch-ws-foot">
          <Link data-ctl="CTL-P010-117" href={all} className="ch-ws-more">
            {coach ? 'Open Team rounds' : 'Open Rounds'}
          </Link>
          {more ? <span className="ch-num">{more}</span> : null}
        </p>
      ) : more ? (
        <p className="ch-ws-foot ch-num">{more}</p>
      ) : null}
    </div>
  );
}

/**
 * The coach's reply meter. The words are the owner's (2026-12-03): who has not accepted, never going, maybe or can't.
 * Nothing when nobody was asked or the replies did not load.
 */
function ReplyMeter({ r }: { r: ChHubRsvp | null }) {
  const not = notAcceptedCount(r?.counts);
  if (!r?.counts || not == null) return null;
  const asked = r.counts.going + not;
  return (
    <span className={'ch-hn-meter ch-num' + (not ? ' is-warn' : '')}>
      <span className="ch-hn-meter__bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${r.counts.going / asked})` }} />
      </span>
      {not ? `${not} not accepted` : 'All accepted'}
    </span>
  );
}

/** Everyone asked who has not accepted, by name; nothing when that read failed or everyone has. */
function StillToAccept({ names }: { names: ChHubRsvp['notAccepted'] }) {
  return names?.length ? <span className="ch-hd-still">{namesLine(names, 4)}</span> : null;
}

/** The event a widget named comes into view once, whether it is in the seven days or further ahead. */
function useEventFocus(id: string, p: HubNextProps) {
  const row = useRef<HTMLLIElement>(null);
  const reduced = useChReducedMotion();
  const asked = p.eventToFocus === id;
  useEffect(() => {
    if (!asked) return;
    row.current?.scrollIntoView?.({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    p.onEventFocused();
    // Once, when a widget names this event.
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  return row;
}

/** One event: its time, title and place, a flag on a qualifier, and its reply. */
function EventRow({ e, time, r, p }: { e: Pick<ChHubWeekEvent, 'id' | 'title' | 'place' | 'kind'>; time: string; r: ChHubRsvp | null; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const mine: ChRsvp | null = r ? (p.replies.get(r.eventId) ?? r.mine ?? null) : null;
  const row = useEventFocus(e.id, p);
  return (
    <li ref={row} className="ch-hn-card ch-ws-ev">
      <span className="ch-ws-ev__time ch-num">{time}</span>
      <span className="ch-ws-ev__b">
        <b>
          {/qualif/i.test(e.kind) ? (
            <>
              <Icon icon={Flag} size={14} />
              <span className="ch-sr-only">Qualifier: </span>
            </>
          ) : null}
          {e.title}
          {r?.mandatory ? <em className="ch-hn-req">Required</em> : null}
        </b>
        {e.place ? <span>{e.place}</span> : null}
        {coach ? <ReplyMeter r={r} /> : null}
        {coach ? <StillToAccept names={r?.notAccepted} /> : null}
      </span>
      {r && !coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : null}
    </li>
  );
}

/** An invitation past the seven days: its day, its details and its reply. */
function LaterRow({ r, p }: { r: ChHubRsvp; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const mine: ChRsvp | null = p.replies.get(r.eventId) ?? r.mine ?? null;
  const row = useEventFocus(r.eventId, p);
  return (
    <li ref={row}>
      <span className="ch-ws-ev__time ch-num">{`${r.weekday} ${r.day}`}</span>
      <span className="ch-ws-ev__b">
        <b>
          {r.title}
          {r.mandatory ? <em className="ch-hn-req">Required</em> : null}
        </b>
        <span>{r.meta}</span>
        {coach ? <ReplyMeter r={r} /> : null}
        {coach ? <StillToAccept names={r.notAccepted} /> : null}
      </span>
      {!coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : null}
    </li>
  );
}

/** The trip a day falls in, by its days as well as its name (two trips can share one): it opens in Travel when that trip is one the hub holds. */
function DayTrip({ name, date, p }: { name: string; date: string; p: HubNextProps }) {
  const trip = p.tripRows.find((t) => t.name === name && t.mine !== false && !!t.departDate && t.departDate <= date && (t.returnDate ?? t.departDate) >= date);
  const face = (
    <>
      <Icon icon={Bus} size={16} />
      <span>{name}</span>
    </>
  );
  if (!trip) return <p className="ch-ws-trip">{face}</p>;
  return (
    <button data-ctl="CTL-P010-134" type="button" className="ch-ws-trip is-link" aria-label={`Open ${name} in Travel`} onClick={() => p.openTrip(trip.id)}>
      {face}
      <Icon icon={ChevronRight} size={16} />
    </button>
  );
}

/**
 * This week: the seven days grouped by day, empty days gathered into one line. The replies Home's queue used to hold live
 * here (RD-003), and an invitation past the seven days stays answerable under Further ahead.
 */
export function WeekWorkspace({ p }: { p: HubNextProps }) {
  const { data } = p;
  const { week } = data;
  const coach = data.role === 'coach';
  if (week.error) return <TileFailed what="the next 7 days" code="CH-10201" covered={p.covered} />;
  const rsvp = (id: string) => (data.rsvps.error ? null : (data.rsvps.rows.find((r) => r.eventId === id) ?? null));
  // Invitations still open that fall past the seven days drawn below: their reply must stay reachable (Home's queue held them).
  const inWeek = new Set(week.days.flatMap((d) => d.events.map((e) => e.id)));
  const later = data.rsvps.error ? [] : data.rsvps.rows.filter((r) => !inWeek.has(r.eventId));
  const busy = week.days.filter((d) => d.events.length || d.trip);
  const free = week.days.filter((d) => !d.events.length && !d.trip);
  return (
    <div className="ch-hn-stack">
      {/* The week loaded but the replies did not: the events show, the reply controls cannot, and the notice says so with Try again. */}
      {data.rsvps.error ? <TileFailed what={coach ? 'the replies' : 'your replies'} code="CH-10201" covered={p.covered} /> : null}
      <section className="ch-hn-stack" aria-labelledby="ch-ws-week">
        <h2 id="ch-ws-week" className="ch-sr-only">
          The next 7 days
        </h2>
        {busy.length ? (
        busy.map((d) => (
          <section key={d.date} className="ch-ws-day">
            <div className="ch-hd-dayhead">
              <h3>
                {d.date === week.days[0]?.date ? 'Today' : d.weekday}
                {/* The seat beside it shows the date. */}
                <span className="ch-sr-only">{` ${d.day}`}</span>
              </h3>
              <span className="ch-hn-aside ch-num">{d.events.length ? plural(d.events.length, 'event') : null}</span>
              {/* Drawn before the day's name (order: -1), read after it. */}
              <DateSeat iso={d.date} today={d.date === week.days[0]?.date} />
            </div>
            {d.trip ? <DayTrip name={d.trip} date={d.date} p={p} /> : null}
            {d.events.length ? (
              <ul>
                {d.events.map((e) => (
                  <EventRow key={e.id} e={e} time={e.time} r={rsvp(e.id)} p={p} />
                ))}
              </ul>
            ) : null}
          </section>
        ))
      ) : (
        <div className="ch-ws-empty">
          <b>{EMPTY_COPY.noEvents('this week')}</b>
          {coach ? <span>Events you add in Calendar show up here.</span> : null}
        </div>
      )}
      {busy.length && free.length ? <p className="ch-ws-note">{`${free.map((d) => d.weekday).join(', ')}: ${EMPTY_COPY.noEvents().toLowerCase()}`}</p> : null}
      </section>
      {later.length ? (
        <HubCard title="Further ahead" id="ch-ws-later">
          <ul className="ch-ws-later">
            {later.map((r) => (
              <LaterRow key={r.eventId} r={r} p={p} />
            ))}
          </ul>
        </HubCard>
      ) : null}
    </div>
  );
}
