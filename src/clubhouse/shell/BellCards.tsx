'use client';

import { ArrowRight, MapPin } from 'lucide-react';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { formatWith } from '../lib/dates';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { CH_NOTIFICATION_KIND } from './notification-kind';
import { dayLabel, sparkPath, type BellPreview, type BellSender } from './bell-preview';

/**
 * The bell's avatar and the per-kind modules a card shows (docs/clubhouse/notifications SPEC 11): a person's coin
 * (ui/Avatar) with the kind's badge, or the kind's tile for a system sender; and the message quote, event date block,
 * join request's stats, CoachHelm's stat or score, a form's due line, an announcement's acknowledgements. A kind without
 * its data falls back to the body text, never an empty module. Styles: styles/bell-focus.css.
 */

type Kind = UnifiedNotificationItem['category'];

export function BellAvatar({ sender, kind, size }: { sender: BellSender; kind: Kind; size: 28 | 40 }) {
  const glyph = CH_NOTIFICATION_KIND[kind]?.icon ?? CH_NOTIFICATION_KIND.messages.icon;
  if (sender.kind === 'system') {
    return (
      <span className="ch-bf-av ch-bf-av--tile" data-kind={kind} data-size={size} aria-hidden="true">
        <Icon icon={glyph} size={size === 28 ? 14 : 20} />
      </span>
    );
  }
  return (
    <span className="ch-bf-avw" aria-hidden="true">
      {size === 28 ? <Avatar name={sender.name} id={sender.id} size="sm" /> : <Avatar name={sender.name} id={sender.id} size="lg" />}
      {size !== 28 && (
        <span className="ch-bf-av__badge" data-kind={kind}>
          <Icon icon={glyph} size={10} />
        </span>
      )}
    </span>
  );
}

function EventModule({ p }: { p: Extract<BellPreview, { t: 'event' }> }) {
  const d = new Date(p.startsAt);
  const dow = formatWith(d, { weekday: 'short' });
  const mon = formatWith(d, { month: 'short' });
  return (
    <div className="ch-bf-ev">
      <span className="ch-bf-ev__cal" role="img" aria-label={dayLabel(p.startsAt)}>
        <span>{dow}</span>
        <b className="ch-num">{d.getDate()}</b>
        <span>{mon}</span>
      </span>
      <span className="ch-bf-ev__body">
        <span className="ch-bf-ev__name">{p.title}</span>
        {p.change ? (
          <span className="ch-bf-chg ch-bf-chg--big">
            <s>{p.change.from}</s>
            <Icon icon={ArrowRight} size={14} />
            <span className="ch-sr-only">moved to</span>
            <b>{p.change.to}</b>
          </span>
        ) : (
          p.timeLabel && <span className="ch-bf-ev__time">{p.timeLabel}</span>
        )}
        <span className="ch-bf-ev__place">
          <Icon icon={MapPin} size={13} />
          {p.place}
        </span>
        {p.chip && <span className="ch-bf-chip">{p.chip}</span>}
      </span>
      {p.note && <p className="ch-bf-ev__note">{p.note}</p>}
    </div>
  );
}

function Stats({ items }: { items: ReadonlyArray<readonly [string, string]> }) {
  return (
    <dl className="ch-bf-stats">
      {items.map(([label, value]) => (
        <div key={label}>
          <dd className="ch-num">{value}</dd>
          <dt>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** The full view's module for a card's kind; the body text when the kind has no data. */
export function BellModule({ preview, body }: { preview: BellPreview; body: string | null }) {
  switch (preview.t) {
    case 'message':
      return (
        <figure className="ch-bf-msg">
          {preview.context && <figcaption>{preview.context}</figcaption>}
          <blockquote>{preview.quote}</blockquote>
        </figure>
      );
    case 'event':
      return <EventModule p={preview} />;
    case 'join':
      return (
        <div className="ch-bf-join">
          <Stats items={[[`Class of`, String(preview.gradYear)], ['Handicap', String(preview.handicap)], ['Scoring avg', String(preview.scoringAvg)]]} />
          <p className="ch-bf-cap">{preview.school}</p>
        </div>
      );
    case 'stat': {
      const path = sparkPath(preview.series);
      return (
        <div className="ch-bf-stat">
          <span className="ch-bf-stat__row">
            <span className="ch-bf-stat__vals">
              <s className="ch-num">{preview.from}</s>
              <Icon icon={ArrowRight} size={16} />
              <b className="ch-num">{preview.to}</b>
            </span>
            {path && (
              <svg className="ch-bf-spark" data-worse={preview.worse || undefined} viewBox="0 0 120 32" width="120" height="32" aria-hidden="true">
                <path d={path} />
              </svg>
            )}
          </span>
          <span className="ch-bf-stat__foot">
            <span>{preview.label}</span>
            <span className="ch-bf-delta" data-worse={preview.worse || undefined}>
              {preview.delta} · {preview.span}
            </span>
          </span>
        </div>
      );
    }
    case 'score':
      return (
        <div className="ch-bf-score">
          <p className="ch-bf-cap">{preview.event}</p>
          <p className="ch-bf-score__val">
            <b className="ch-num">{preview.score}</b>
            <span className="ch-num">{preview.toPar}</span>
            <span className="ch-bf-cap">{preview.vsAverage}</span>
          </p>
          {preview.stats.length > 0 && <Stats items={preview.stats} />}
        </div>
      );
    case 'form':
      return (
        <div className="ch-bf-form">
          <span>
            <span>Due</span>
            <b>{preview.due}</b>
          </span>
          <span>
            <span>Status</span>
            <span className="ch-bf-chip" data-warn={preview.warn || undefined}>
              {preview.status}
            </span>
          </span>
        </div>
      );
    case 'ack':
      return (
        <div className="ch-bf-ack">
          <p>
            <b className="ch-num">
              {preview.acknowledged} of {preview.of}
            </b>{' '}
            acknowledged
          </p>
          <span className="ch-bf-ack__bar" aria-hidden="true">
            {Array.from({ length: Math.min(preview.of, 30) }, (_, i) => (
              <i key={i} data-on={i < Math.round((preview.acknowledged / preview.of) * Math.min(preview.of, 30)) || undefined} />
            ))}
          </span>
        </div>
      );
    case 'view':
      return (
        <p className="ch-bf-cap">
          {preview.what} · {preview.count}
        </p>
      );
    default:
      return body ? <p className="ch-bf-xbody">{body}</p> : null;
  }
}
