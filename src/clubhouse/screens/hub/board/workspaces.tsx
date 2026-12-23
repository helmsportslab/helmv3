'use client';

/**
 * The two workspaces the board adds (RD-003 PR 2): Recent rounds and This week. Each is the tile's own data as a list, with
 * the page it belongs to one link away; PR 3 gives them their full contents. Nothing here is a made-up feature: a round is
 * the Team rounds row, a day is the week the hub already reads.
 */
import Link from 'next/link';
import type { ChHubRsvp, ChRsvp, ChTeamHub } from '../../../data/hub';
import { EMPTY_COPY } from '../../../ui/empty-copy';
import type { HubNextProps } from '../next/types';
import { ReplyChoices } from '../parts';
import { rebuiltHref } from '../../../shell/nav';
import { HubCard } from '../next/cards';
import { TileFailed } from './tiles/Tile';
import { GreensStrip } from './GreensStrip';
import { roundsHead, slipView } from './board-model';

export function RoundsWorkspace({ data, covered }: { data: ChTeamHub; covered: boolean }) {
  const coach = data.role === 'coach';
  const { rounds } = data;
  const all = rebuiltHref('/golf/dashboard/rounds', data.role);
  if (rounds.error) return <TileFailed what="rounds" code="CH-10213" covered={covered} warn />;
  return (
    <div className="ch-hn-stack">
      <HubCard title={roundsHead(rounds.total, coach)}>
        {rounds.rows.length === 0 ? (
          <p className="ch-sl-ws__none">{coach ? 'No rounds posted yet.' : 'You have not posted a round yet.'}</p>
        ) : (
          <ul className="ch-sl-ws__list">
            {rounds.rows.map((r) => {
              const v = slipView(r, coach);
              const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, data.role);
              const inner = (
                <>
                  <span className="ch-sl-ws__who">
                    <b>{v.title}</b>
                    <span>{[v.sub, v.date].filter(Boolean).join(' · ')}</span>
                  </span>
                  {v.strip ? <GreensStrip strip={v.strip} /> : <span />}
                  <span className={'ch-sl-par is-small ch-num' + (v.under ? ' is-under' : '')}>{v.toPar}</span>
                </>
              );
              return (
                <li key={r.id}>
                  {href ? (
                    <Link data-ctl="CTL-P010-116" href={href} className="ch-sl-ws__row">
                      {inner}
                    </Link>
                  ) : (
                    <div className="ch-sl-ws__row">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {all ? (
          <Link data-ctl="CTL-P010-117" href={all} className="ch-sl-ws__more">
            Open Team rounds
          </Link>
        ) : null}
      </HubCard>
    </div>
  );
}

/** One event's reply: the coach's "N not accepted" meter, a player's own answer (the reply itself is `ReplyChoices`). */
function ReplyMeter({ r, coach, mine }: { r: ChHubRsvp | null; coach: boolean; mine: ChRsvp | null }) {
  if (!r) return null;
  if (coach) {
    if (!r.counts) return null;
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
  const m = mine ?? 'pending';
  return (
    <span className={'ch-hn-st' + (m === 'accepted' ? ' is-ok' : m === 'pending' ? ' is-warn' : '')}>
      {m === 'accepted' ? 'Accepted' : m === 'pending' ? 'Not accepted yet' : 'Answered'}
    </span>
  );
}

/**
 * This week: the seven days, each event with its time, title and place, its Required tag, and its reply (the coach's
 * meter; a player's own answer, with Accept while it is open). The replies Home's queue used to hold live here (RD-003).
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
  return (
    <div className="ch-hn-stack">
      {/* The week loaded but the replies did not: the events show, the reply controls cannot, and the notice says so with Try again. */}
      {data.rsvps.error ? <TileFailed what={coach ? 'the replies' : 'your replies'} code="CH-10201" covered={p.covered} /> : null}
      <HubCard title="The next 7 days">
        <ol className="ch-sl-ws__list">
          {week.days.map((d) => (
            <li key={d.date} className="ch-sl-ws__day">
              <b className="ch-num">{`${d.weekday} ${d.day}`}</b>
              {d.trip ? <span className="ch-sl-ws__trip">{d.trip}</span> : null}
              {d.events.length ? (
                <ul>
                  {d.events.map((e) => {
                    const r = rsvp(e.id);
                    const mine: ChRsvp | null = r ? (p.replies.get(r.eventId) ?? r.mine ?? null) : null;
                    return (
                      <li key={e.id}>
                        <span className="ch-num">{e.time}</span>
                        <span className="ch-sl-ws__ev">
                          <b>
                            {e.title}
                            {r?.mandatory ? <em className="ch-hn-req">Required</em> : null}
                          </b>
                          {e.place ? <span>{e.place}</span> : null}
                        </span>
                        {r && !coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : <ReplyMeter r={r} coach={coach} mine={mine} />}
                      </li>
                    );
                  })}
                </ul>
              ) : d.trip ? null : (
                <span className="ch-sl-ws__none">{EMPTY_COPY.noEvents('on this day')}</span>
              )}
            </li>
          ))}
        </ol>
      </HubCard>
      {later.length ? (
        <HubCard title="Further ahead">
          <ul className="ch-sl-ws__list ch-sl-ws__later">
            {later.map((r) => {
              const mine: ChRsvp | null = p.replies.get(r.eventId) ?? r.mine ?? null;
              return (
                <li key={r.eventId}>
                  <span className="ch-num">{`${r.weekday} ${r.day}`}</span>
                  <span className="ch-sl-ws__ev">
                    <b>
                      {r.title}
                      {r.mandatory ? <em className="ch-hn-req">Required</em> : null}
                    </b>
                    <span>{r.meta}</span>
                  </span>
                  {!coach ? <ReplyChoices r={r} mine={mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} /> : <ReplyMeter r={r} coach={coach} mine={mine} />}
                </li>
              );
            })}
          </ul>
        </HubCard>
      ) : null}
    </div>
  );
}
