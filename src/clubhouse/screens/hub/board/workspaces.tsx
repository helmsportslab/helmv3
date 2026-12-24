'use client';

/**
 * Recent rounds and This week (RD-003 PR 3): the two workspaces the board added. Nothing here is a made-up feature: a round
 * card is the Team rounds row with its holes, a day is the week the hub already reads, a reply is the one Home held.
 */
import { Flag } from 'lucide-react';
import Link from 'next/link';
import type { ChHubRsvp, ChHubWeekEvent, ChRsvp, ChTeamHub } from '../../../data/hub';
import type { ChHubRound } from '../../../data/hub-rounds-shape';
import { changeTone, formatToPar } from '../../../lib/format';
import { EMPTY_COPY } from '../../../ui/empty-copy';
import { Icon } from '../../../ui/Icon';
import { rebuiltHref } from '../../../shell/nav';
import { HubCard, HubCoin } from '../next/cards';
import type { HubNextProps } from '../next/types';
import { ReplyChoices } from '../parts';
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
  if (!r?.counts) return null;
  const asked = r.counts.going + r.counts.maybe + r.counts.no + r.counts.none;
  if (!asked) return null;
  return (
    <span className={'ch-hn-meter ch-num' + (r.counts.none ? ' is-warn' : '')}>
      <span className="ch-hn-meter__bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${r.counts.going / asked})` }} />
      </span>
      {r.counts.none ? `${r.counts.none} not accepted` : 'All accepted'}
    </span>
  );
}

/** One event: its time, title and place, a flag on a qualifier, and its reply. */
function EventRow({ e, time, r, p }: { e: Pick<ChHubWeekEvent, 'title' | 'place' | 'kind'>; time: string; r: ChHubRsvp | null; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const mine: ChRsvp | null = r ? (p.replies.get(r.eventId) ?? r.mine ?? null) : null;
  return (
    <li className="ch-hn-card ch-ws-ev">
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
      </span>
      {r && !coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : null}
    </li>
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
            <h3 className="ch-num">{`${d.date === week.days[0]?.date ? 'Today' : d.weekday} ${d.day}`}</h3>
            {d.trip ? <p className="ch-ws-trip">{d.trip}</p> : null}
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
            {later.map((r) => {
              const mine: ChRsvp | null = p.replies.get(r.eventId) ?? r.mine ?? null;
              return (
                <li key={r.eventId}>
                  <span className="ch-ws-ev__time ch-num">{`${r.weekday} ${r.day}`}</span>
                  <span className="ch-ws-ev__b">
                    <b>
                      {r.title}
                      {r.mandatory ? <em className="ch-hn-req">Required</em> : null}
                    </b>
                    <span>{r.meta}</span>
                    {coach ? <ReplyMeter r={r} /> : null}
                  </span>
                  {!coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : null}
                </li>
              );
            })}
          </ul>
        </HubCard>
      ) : null}
    </div>
  );
}
