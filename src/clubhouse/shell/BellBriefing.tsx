'use client';

import { ArrowRight, BellOff, Check, Clock } from 'lucide-react';
import { isUnread, unreadIn, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Icon } from '../ui/Icon';
import { EMPTY_COPY, InlineNotice } from '../ui/Notices';
import { EmptyState, Skeleton } from '../ui/States';
import { ListPresence, PresenceRow } from '../ui/ListPresence';
import { SwipeRow } from '../ui/SwipeRow';
import { BellAvatar } from './BellCards';
import { CH_NOTIFICATION_KIND } from './notification-kind';
import { BellHeldRow } from './BellHeldRow';
import { KIND_WORDS, briefingKicker, briefingLine, buttonWordFor, kindCounts } from './bell-briefing';
import { headlineFor, metaLine, previewFor, senderFor } from './bell-preview';
import { BellViewSwitch } from './BellViewSwitch';
import { ago, notificationKey } from './notification-stacks';
import { otherTeamOf } from './notification-team';

/**
 * The bell's List view (docs/clubhouse/notifications SPEC 2), one tap from Focus through All, and what the bell opens on
 * when nothing is waiting: the briefing card (how many, of what kinds, Go through N), then New, Kept until tomorrow and
 * Earlier. A New row swipes left to Mark read (the kit's SwipeRow) and carries its kind's button; Bell.tsx owns the writes.
 */
export function BellBriefing({
  items,
  failed,
  kept,
  olderUnread,
  activeTeamId,
  markAllPending,
  onRetry,
  onMarkAll,
  onGoThrough,
  onOpen,
  onRead,
  glass = false,
}: {
  items: readonly UnifiedNotificationItem[] | null;
  failed: boolean;
  kept: ReadonlySet<string>;
  olderUnread: number;
  activeTeamId: string | null;
  markAllPending: boolean;
  onRetry: () => void;
  onMarkAll: () => void;
  onGoThrough: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onRead: (item: UnifiedNotificationItem) => void;
  /** The desktop glass Bell (top bar part D): its head carries the One at a time / All switch. */
  glass?: boolean;
}) {
  const all = items ?? [];
  const allUnread = all.filter(isUnread);
  const waiting = allUnread.filter((i) => !kept.has(notificationKey(i)));
  const keptItems = allUnread.filter((i) => kept.has(notificationKey(i)));
  const read = all.filter((i) => !isUnread(i));
  // A chat's line stands for each of its unread messages, so the count here agrees with the words under it.
  const unreadTotal = waiting.reduce((n, i) => n + unreadIn(i), 0);
  const faces = waiting.map((i) => ({ i, s: senderFor(i, KIND_WORDS[i.category].label) })).filter((f) => f.s.kind === 'person');
  const seen = new Set<string>();
  const people = faces.filter((f) => !seen.has(f.s.name) && !!seen.add(f.s.name)).slice(0, 3);

  return (
    <div className="ch-bb">
      <header className={glass ? 'ch-bb__head ch-gl-bhead' : 'ch-bb__head'}>
        <h2>Notifications</h2>
        {!failed && allUnread.length + olderUnread > 0 && (
          <button data-ctl="CTL-P001-064" type="button" className="ch-bb__link" disabled={markAllPending} onClick={onMarkAll}>
            Mark all read
          </button>
        )}
        {glass && (
          <>
            <span className="ch-gl-bhead__sp" />
            <BellViewSwitch view="list" canFocus={waiting.length > 0} onPick={(v) => v === 'focus' && onGoThrough()} />
          </>
        )}
      </header>
      <BellHeldRow />

      {failed ? (
        <div className="ch-bb__plate">
          <InlineNotice code="CH-1201" title="Notifications didn’t load" body="Try again." onRetry={onRetry} />
        </div>
      ) : items === null ? (
        <div role="status" className="ch-bb__skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401">
          <span className="ch-bb__skel-brief" />
          <div className="ch-bb__list">
            {[0, 1, 2].map((k) => (
              <div key={k} className="ch-bb__skel-row">
                <Skeleton width={40} height={40} radius={20} />
                <span>
                  <Skeleton width="46%" height={12} />
                  <Skeleton width="82%" height={12} />
                  <Skeleton width="60%" height={12} />
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : all.length === 0 ? (
        <div className="ch-bb__plate">
          <EmptyState kind="first-run" icon={BellOff} code="CH-1302" title={EMPTY_COPY.feedEmpty} body="Messages, events, reminders and CoachHelm updates show up here." />
        </div>
      ) : (
        <>
          {waiting.length > 0 ? (
            <button data-ctl="CTL-P001-065" type="button" className="ch-bb__brief" onClick={onGoThrough} aria-label={`${unreadTotal} unread. ${briefingLine(waiting)} Go through them one at a time`}>
              <span className="ch-bb__t1">
                <span className="ch-bb__kick">{briefingKicker(waiting)}</span>
              </span>
              <span className="ch-bb__t2">
                <b className="ch-num">{unreadTotal}</b>
                <span>unread</span>
                {people.length > 0 && (
                  <span className="ch-bb__faces" aria-hidden="true">
                    {people.map(({ i, s }) => (
                      <i key={notificationKey(i)} data-hue={s.kind === 'person' ? s.hue : undefined}>
                        {s.kind === 'person' ? s.initials : null}
                      </i>
                    ))}
                  </span>
                )}
              </span>
              <span className="ch-bb__mix" aria-hidden="true">
                {kindCounts(waiting).map((c) => (
                  <i key={c.kind} data-kind={c.kind} style={{ flexGrow: c.n }} />
                ))}
              </span>
              <span className="ch-bb__kinds" aria-hidden="true">
                {kindCounts(waiting).map((c) => (
                  <span key={c.kind} className="ch-bb__kc">
                    <Icon icon={CH_NOTIFICATION_KIND[c.kind].icon} size={14} />
                    <b className="ch-num">{c.n}</b>
                    {c.words.replace(/^\d+ /, '')}
                  </span>
                ))}
              </span>
              <span className="ch-bb__go" aria-hidden="true">
                Go through {waiting.length}
                <Icon icon={ArrowRight} size={16} />
              </span>
            </button>
          ) : (
            <div className="ch-bb__caught">
              <span className="ch-bb__mk">
                <Icon icon={Check} size={28} />
              </span>
              <h3>{EMPTY_COPY.feedEmpty}</h3>
              <p>{read.length ? 'Earlier items are below.' : 'Nothing new.'}</p>
            </div>
          )}

          {olderUnread > 0 && (
            <p className="ch-bb__older" data-ch-code="CH-1307">
              {olderUnread} older unread {olderUnread === 1 ? 'isn’t' : 'aren’t'} listed here. Mark all read clears {olderUnread === 1 ? 'it' : 'them'}.
            </p>
          )}

          {waiting.length > 0 && <h3 className="ch-bb__sec">New</h3>}
          {waiting.length > 0 && (
            <ul className="ch-bb__list">
              <ListPresence>
                {waiting.map((item) => (
                  <PresenceRow as="li" key={notificationKey(item)}>
                    <SwipeRow trailing={{ label: 'Mark read', icon: Check, tone: 'accent', run: () => onRead(item) }}>
                      <Row item={item} unread activeTeamId={activeTeamId} onOpen={onOpen} onRead={onRead} />
                    </SwipeRow>
                  </PresenceRow>
                ))}
              </ListPresence>
            </ul>
          )}

          {keptItems.length > 0 && (
            <>
              <h3 className="ch-bb__sec ch-bb__sec--kept">
                <Icon icon={Clock} size={14} />
                Kept until tomorrow
              </h3>
              <ul className="ch-bb__list">
                <ListPresence>
                  {keptItems.map((item) => (
                    <PresenceRow as="li" key={notificationKey(item)}>
                      <SwipeRow trailing={{ label: 'Mark read', icon: Check, tone: 'accent', run: () => onRead(item) }}>
                        <Row item={item} unread activeTeamId={activeTeamId} onOpen={onOpen} onRead={onRead} />
                      </SwipeRow>
                    </PresenceRow>
                  ))}
                </ListPresence>
              </ul>
            </>
          )}

          {read.length > 0 && <h3 className="ch-bb__sec">Earlier</h3>}
          {read.length > 0 && (
            <ul className="ch-bb__list ch-bb__list--earlier">
              <ListPresence>
                {read.map((item) => (
                  <PresenceRow as="li" key={notificationKey(item)}>
                    <Row item={item} unread={false} activeTeamId={activeTeamId} onOpen={onOpen} onRead={onRead} />
                  </PresenceRow>
                ))}
              </ListPresence>
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function Row({
  item,
  unread,
  activeTeamId,
  onOpen,
  onRead,
}: {
  item: UnifiedNotificationItem;
  unread: boolean;
  activeTeamId: string | null;
  onOpen: (item: UnifiedNotificationItem) => void;
  onRead: (item: UnifiedNotificationItem) => void;
}) {
  const p = previewFor(item);
  const sender = senderFor(item, KIND_WORDS[item.category].label);
  const word = unread ? buttonWordFor(item) : null;
  const headline = headlineFor(item, p);
  const meta = metaLine(p);
  const other = otherTeamOf(item, activeTeamId);
  return (
    <div className="ch-bb__row" data-unread={unread || undefined}>
      <button data-ctl="CTL-P001-066" type="button" className="ch-bb__main" onClick={() => onOpen(item)}>
        <BellAvatar sender={sender} kind={item.category} size={40} />
        <span className="ch-bb__tx">
          <span className="ch-bb__l1">
            <b>
              {unread && <span className="ch-sr-only">Unread, </span>}
              {sender.name}
            </b>
            <time className="ch-num" dateTime={item.created_at}>
              {ago(item.created_at)}
            </time>
            {unread && <span className="ch-bb__dot" aria-hidden="true" />}
          </span>
          <span className="ch-bb__l2">{headline}</span>
          {meta && meta !== headline ? <span className="ch-bb__l3">{meta}</span> : p.t === 'plain' && item.body && item.body !== headline ? <span className="ch-bb__l3">{item.body}</span> : null}
          {other && <span className="ch-bf-team">{other.name}</span>}
        </span>
      </button>
      {word && (
        <button data-ctl="CTL-P001-067" type="button" className="ch-bb__pill" onClick={() => onOpen(item)}>
          {word}
        </button>
      )}
      {unread && (
        <button data-ctl="CTL-P001-068" type="button" className="ch-sr-only ch-sr-only--focusable" onClick={() => onRead(item)}>
          Mark read
        </button>
      )}
    </div>
  );
}
