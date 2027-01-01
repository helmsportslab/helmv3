'use client';

/** A player's other open things, beside their tasks: events to accept and posts to sign, each answered in place. */
import { Megaphone } from 'lucide-react';
import { HubCard } from '../next/cards';
import type { HubNextProps } from '../next/types';
import { Acknowledgement, ReplyChoices } from '../parts';
import { alsoWaiting } from './model';
import { DateSeat, IconSeat } from './Seat';

export function AlsoWaiting({ p }: { p: HubNextProps }) {
  const { events, posts, eventsLeft, postsLeft } = alsoWaiting({
    rsvps: p.data.rsvps.error ? [] : p.data.rsvps.rows,
    replies: p.replies,
    anns: p.data.announcements.error ? [] : p.anns,
    isAcked: p.isAcked,
  });
  if (!events.length && !posts.length) return null;
  const left = eventsLeft + postsLeft;
  return (
    <HubCard title="Also waiting on you" id="ch-hd-also" className="ch-br-rim" aside={<span className="ch-hn-aside ch-num">{left ? `${left} open` : 'All answered'}</span>}>
      <ul className="ch-hn-rows">
        {posts.map((a) => (
          <li key={a.id} className="ch-hn-qi">
            <IconSeat icon={Megaphone} />
            <span className="ch-hn-row__b">
              <b>{a.title}</b>
              <span>{`Post from ${a.by}, ${a.when}`}</span>
            </span>
            <Acknowledgement a={a} acked={p.isAcked(a)} pending={p.ackPending(a)} onAck={p.onAck} />
          </li>
        ))}
        {events.map((r) => (
          <li key={r.eventId} className="ch-hn-qi">
            <DateSeat iso={r.date} top={r.weekday} />
            <span className="ch-hn-row__b">
              <b>{r.title}</b>
              <span>
                {/* The seat beside it shows the day. */}
                <span className="ch-sr-only">{`${r.weekday} ${r.day}, `}</span>
                {r.meta}
              </span>
            </span>
            <ReplyChoices r={r} mine={p.replies.get(r.eventId) ?? r.mine ?? 'pending'} pending={p.replyPending(r)} onReply={p.onReply} />
          </li>
        ))}
      </ul>
    </HubCard>
  );
}
