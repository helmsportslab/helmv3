'use client';

import { Clock, MapPin, UsersRound } from 'lucide-react';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { formatSG } from '../lib/format';
import { useChClock } from '../lib/use-clock';
import { DateSeat, Meter } from '../ui/Brass';
import { Icon } from '../ui/Icon';
import { BellAvatar } from './BellCards';
import { rowFacts, rowSeat } from './bell-detail';
import type { BellSender } from './bell-preview';
import { CH_NOTIFICATION_KIND } from './notification-kind';

/**
 * A list row's two rich parts, the same in Up next and in All (More detail, round 2, 1 Jan 2027): what leads it and the
 * facts under its words. They are the front card's ticket (BellTicket) at a row's size: the same green and brass stub, the
 * same read, the same words. Styles: bell-focus.css, "Rich rows".
 */

/**
 * What leads the row: a person's coin; or, for a kind, the one figure to remember (the day, the score) on a green seat
 * with the kind's badge; or the kind's own tile when there is no figure. `quiet`: it is read and settled.
 */
export function RowMark({ item, sender, quiet = false }: { item: UnifiedNotificationItem; sender: BellSender; quiet?: boolean }) {
  const seat = sender.kind === 'system' && item.detail ? rowSeat(item.detail) : null;
  if (!seat)
    return (
      <span className="ch-bw-mark">
        <BellAvatar sender={sender} kind={item.category} />
      </span>
    );
  return (
    <span className="ch-bw-mark" aria-hidden="true">
      <DateSeat value={seat.figure} word={seat.word} wordFirst={seat.wordFirst} tone={quiet || seat.off ? 'quiet' : 'green'} />
      <span className="ch-bf-av__badge" data-kind={item.category}>
        <Icon icon={CH_NOTIFICATION_KIND[item.category].icon} size={10} />
      </span>
    </span>
  );
}

/** The facts that settle it: when and where, how many of the team, the reader's own answer, what a joiner or a round brings. */
export function RowFacts({ item, sender }: { item: UnifiedNotificationItem; sender: BellSender }) {
  const clock = useChClock();
  // A joined chat's row ("Team chat, 4 new") already names it.
  const chat = item.category === 'messages' && sender.kind === 'person' && !item.title.includes(item.chat ?? '\0') ? item.chat : null;
  const f = item.detail ? rowFacts(item.detail, clock, sender.kind === 'system') : null;
  if (!f) {
    return chat ? (
      <span className="ch-bw-facts">
        <span className="ch-bw-fact">
          <Icon icon={UsersRound} size={13} />
          {chat}
        </span>
      </span>
    ) : null;
  }
  // A title that already says it is cancelled isn't followed by a chip that says it again.
  const chip = f.chip?.text === 'Cancelled' && /^cancelled\b/i.test(item.title) ? null : f.chip;
  const place = f.place && (
    <span className="ch-bw-fact">
      <Icon icon={MapPin} size={13} />
      <span>{f.place}</span>
    </span>
  );
  return (
    <span className="ch-bw-facts">
      {f.said && <span className="ch-sr-only">{f.said}, </span>}
      {f.when && (
        <span className="ch-bw-fact ch-num" data-strong="" data-late={f.late || undefined}>
          <Icon icon={Clock} size={13} />
          {f.when}
        </span>
      )}{' '}
      {f.when && place}
      {f.pairs.length > 0 && (
        <span className="ch-bw-pairs">
          {f.pairs.map(([label, value]) => (
            <span key={label} className="ch-bw-fact">
              {label} <b className="ch-num">{value}</b>{' '}
            </span>
          ))}
        </span>
      )}
      {!f.when && place}{' '}
      {f.gained.length > 0 && (
        <span className="ch-bw-gains">
          {f.gained.map(([label, v]) => (
            <span key={label} className="ch-bw-fact">
              <b className="ch-num" data-gain={v >= 0 ? 'up' : 'down'}>
                {formatSG(v)}
              </b>{' '}
              {label}{' '}
            </span>
          ))}
          <span className="ch-bw-fact">vs Tour</span>
        </span>
      )}
      {f.share && (
        <span className="ch-bw-share">
          <span className="ch-bw-share__bar" aria-hidden="true">
            <Meter value={f.share.n} max={f.share.of} label={`${f.share.n} of ${f.share.of}`} />
          </span>
          <span>
            <b className="ch-num">{f.share.n}</b> of {f.share.of} {f.share.did}
          </span>
        </span>
      )}
      {chip && (
        <span className="ch-bf-chip" data-warn={chip.ask || undefined}>
          {chip.text}
        </span>
      )}
    </span>
  );
}
