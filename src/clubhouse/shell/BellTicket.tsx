'use client';

import { MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NotificationDetail } from '@/app/golf/actions/unified-notifications-model';
import { formatHcp, formatSG } from '../lib/format';
import { useChClock } from '../lib/use-clock';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { REPLY_WORDS, dayWords, dueWords, lengthWords, ticketDay, timeWords, toParFigure, waitingWords, type TicketDay } from './bell-detail';

/**
 * What a notice is about, on one ticket (More detail, 1 Jan 2027): the green stub carries the one figure to remember (the
 * day, the score, the class year) in brass, and past its perforation stand the facts that settle it: when and where, who
 * is coming or your own answer, how many have done it. Everything on it was read as the bell opened
 * (`lib/golf/notification-details.ts`); a part the app doesn't know is left out, never guessed. Styles: bell-focus.css.
 */
export function BellTicket({ detail: d }: { detail: NotificationDetail }) {
  const clock = useChClock();
  switch (d.t) {
    case 'event': {
      const day = ticketDay(d.firstDay);
      return (
        <Ticket stub={<DayStub day={day} />} off={d.cancelled}>
          <b className="ch-bt__lead">{timeWords(d, clock)}</b>
          {d.place && <Place>{d.place}</Place>}
          {d.cancelled ? (
            <span className="ch-bf-chip" data-warn="">
              Cancelled
            </span>
          ) : d.replies ? (
            <div className="ch-bt__replies">
              <span className="ch-bt__going">
                {d.replies.faces.length > 0 && (
                  <span className="ch-bt__faces" aria-hidden="true">
                    {d.replies.faces.map((f) => (
                      <Avatar key={f.id} name={f.name} id={f.id} size="xs" />
                    ))}
                  </span>
                )}
                <span>
                  <b className="ch-num">{d.replies.going}</b> of {d.replies.invited} going
                </span>
              </span>
              <Share n={d.replies.going} of={d.replies.invited} />
              <small>{waitingWords(d.replies.waiting)}</small>
            </div>
          ) : d.own ? (
            <span className="ch-bf-chip" data-warn={REPLY_WORDS[d.own].ask || undefined}>
              {REPLY_WORDS[d.own].text}
            </span>
          ) : null}
        </Ticket>
      );
    }
    case 'task':
      if (!d.dueOn && d.of === null && !d.own) return null;
      return (
        <Ticket stub={d.dueOn ? <DayStub day={ticketDay(d.dueOn)} /> : null}>
          {d.dueOn && <b className="ch-bt__lead">{dueWords(d)}</b>}
          {d.of !== null ? (
            <div className="ch-bt__replies">
              <span>
                <b className="ch-num">{d.done}</b> of {d.of} done
              </span>
              <Share n={d.done ?? 0} of={d.of} />
            </div>
          ) : d.own ? (
            <span className="ch-bf-chip" data-warn={d.own === 'open' || undefined}>
              {d.own === 'done' ? 'You’ve done it' : 'Still to do'}
            </span>
          ) : null}
        </Ticket>
      );
    case 'post':
      return d.of !== null ? (
        <Ticket stub={null}>
          <div className="ch-bt__replies">
            <span>
              <b className="ch-num">{d.acknowledged}</b> of {d.of} acknowledged
            </span>
            <Share n={d.acknowledged ?? 0} of={d.of} />
          </div>
        </Ticket>
      ) : d.own ? (
        <span className="ch-bf-chip ch-bt__alone" data-warn={d.own === 'owed' || undefined}>
          {d.own === 'owed' ? 'Needs your acknowledgement' : 'You acknowledged it'}
        </span>
      ) : null;
    case 'joiner':
      return (
        <Ticket
          stub={
            d.gradYear ? (
              <Stub over="Class of" figure={String(d.gradYear)} long />
            ) : null
          }
        >
          <dl className="ch-bt__facts">
            {d.handicap !== null && (
              <div>
                <dt>Handicap</dt>
                <dd className="ch-num">{formatHcp(d.handicap)}</dd>
              </div>
            )}
            {d.from && (
              <div>
                <dt>From</dt>
                <dd>{d.from}</dd>
              </div>
            )}
          </dl>
        </Ticket>
      );
    case 'dates': {
      const span = lengthWords(d.firstDay, d.lastDay);
      const day = ticketDay(d.firstDay);
      return (
        <Ticket stub={<DayStub day={day} />}>
          <b className="ch-bt__lead">{span ?? dayWords(day)}</b>
          {d.place && <Place>{d.place}</Place>}
          {d.facts.length > 0 && (
            <dl className="ch-bt__facts">
              {d.facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Ticket>
      );
    }
    case 'round': {
      const most = Math.max(1, ...d.gained.map(([, v]) => Math.abs(v)));
      return (
        <Ticket stub={<Stub over={d.holes && d.holes !== 18 ? `${d.holes} holes` : 'Score'} figure={String(d.score)} under={d.toPar === null ? undefined : toParFigure(d.toPar)} />}>
          {d.course && <b className="ch-bt__lead">{d.course}</b>}
          <span className="ch-bt__sub">{dayWords(ticketDay(d.day))}</span>
          {d.gained.length > 0 && <span className="ch-bt__sub ch-bt__head">Strokes gained vs Tour</span>}
          {d.gained.length > 0 && (
            <dl className="ch-bt__sg">
              {d.gained.map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <span className="ch-bt__axis" aria-hidden="true">
                    <i data-up={v >= 0 || undefined} style={{ ['--ch-bt-w' as string]: `${(Math.abs(v) / most) * 50}%` }} />
                  </span>
                  <dd className="ch-num">{formatSG(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </Ticket>
      );
    }
  }
}

function Ticket({ stub, off, children }: { stub: ReactNode; off?: boolean; children: ReactNode }) {
  return (
    <div className="ch-bt" data-stub={stub ? '' : undefined} data-off={off || undefined}>
      {stub}
      <div className="ch-bt__body">{children}</div>
    </div>
  );
}

function Stub({ over, figure, under, long }: { over: string; figure: string; under?: string; long?: boolean }) {
  return (
    <span className="ch-bt__stub" data-long={long || undefined}>
      <span>{over}</span> <b className="ch-num">{figure}</b> {under && <span className="ch-num">{under}</span>}
    </span>
  );
}

const DayStub = ({ day }: { day: TicketDay }) => <Stub over={day.weekday} figure={day.day} under={day.month} />;

function Place({ children }: { children: ReactNode }) {
  return (
    <span className="ch-bt__place">
      <Icon icon={MapPin} size={14} />
      {children}
    </span>
  );
}

/** How much of the team: a filled length with a brass mark where it stands. The words beside it say the same. */
function Share({ n, of }: { n: number; of: number }) {
  return (
    <span className="ch-bt__share" aria-hidden="true">
      <i style={{ ['--ch-bt-w' as string]: `${(Math.min(n, of) / of) * 100}%` }} data-full={n >= of || undefined} data-none={n === 0 || undefined} />
    </span>
  );
}
