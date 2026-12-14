'use client';
// List view of the phone notifications sheet. Data, read writes and navigation stay in Bell.tsx and come in as props.
import { Button, EmptyState, Icon, InlineNotice, ListPresence, PresenceRow, SkelRows, SwipeRow, useChPress } from '@/clubhouse/ui';
import { BellHeldRow } from '@/clubhouse/shell/BellHeldRow';
import { CH_NOTIFICATION_KIND } from '@/clubhouse/shell/BellStacks'; // move this map next to bell-briefing.ts when BellStacks retires
import { relativeTime } from '@/lib/dates';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications';
import { briefingKicker, briefingLine, buttonWordFor, isUnread, notificationKey } from './bell-briefing';
import './bell-briefing.css';

type Props = {
  items: UnifiedNotificationItem[] | null; // null while loading
  error: boolean;
  badgeUnread: number; // from useNotificationBadges, for the older-unread note
  snoozed: ReadonlySet<string>; // keys kept until tomorrow
  showHeld: boolean;
  onRetry: () => void;
  onMarkAllRead: () => void;
  onGoThrough: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onMarkRead: (item: UnifiedNotificationItem) => void;
};

export const BellBriefing = ({ items, error, badgeUnread, snoozed, showHeld, onRetry, onMarkAllRead, onGoThrough, onOpen, onMarkRead }: Props) => {
  const briefPress = useChPress();
  if (error) return <InlineNotice tone="danger" title="Notifications didn’t load" body="Try again." code="CH-1201" action={{ label: 'Try again', run: onRetry }} />;
  if (!items) return <SkelRows count={5} aria-label="Loading notifications" />;
  if (items.length === 0) {
    return <EmptyState title="You’re all caught up" body="Messages, events, reminders and CoachHelm updates show up here." code="CH-1302" />;
  }

  const allUnread = items.filter(isUnread);
  const unread = allUnread.filter((i) => !snoozed.has(notificationKey(i)));
  const kept = allUnread.filter((i) => snoozed.has(notificationKey(i)));
  const read = items.filter((i) => !isUnread(i));
  const older = Math.max(0, badgeUnread - allUnread.length);

  return (
    <div className="ch-bb">
      <header className="ch-bb__head">
        <h2 className="ch-bb__title">Notifications</h2>
        {allUnread.length > 0 && <Button variant="ghost" size="sm" onClick={onMarkAllRead}>Mark all read</Button>}
      </header>

      {showHeld && <BellHeldRow />}

      {unread.length > 0 ? (
        <button
          type="button"
          className="ch-bb__brief"
          onClick={onGoThrough}
          aria-label={`${unread.length} unread. Go through them one at a time`}
          {...briefPress}
        >
          <span className="ch-bb__kicker">{briefingKicker(unread)}</span>
          <span className="ch-bb__count">{unread.length} unread</span>
          <span className="ch-bb__line">{briefingLine(unread)}</span>
          <span className="ch-bb__go" aria-hidden="true">Go through {unread.length}</span>
        </button>
      ) : (
        <div className="ch-bb__caught">
          <span className="ch-bb__check"><Icon name="Check" /></span>
          <p className="ch-bb__caught-title">You’re all caught up</p>
          <p className="ch-bb__caught-body">Earlier items are below.</p>
        </div>
      )}

      {older > 0 && (
        <p className="ch-bb__older">
          {older} older unread {older === 1 ? 'isn’t' : 'aren’t'} listed here. Mark all read clears {older === 1 ? 'it' : 'them'}.
        </p>
      )}

      {unread.length > 0 && <h3 className="ch-bb__label">New</h3>}
      <ListPresence as="ul" className="ch-bb__list">
        {unread.map((item) => (
          <PresenceRow key={notificationKey(item)} as="li">
            <SwipeRow trailing={[{ label: 'Mark read', icon: 'Check', tone: 'accent', run: () => onMarkRead(item) }]}>
              <Row item={item} unread onOpen={onOpen} />
            </SwipeRow>
          </PresenceRow>
        ))}
      </ListPresence>

      {kept.length > 0 && <h3 className="ch-bb__label">Kept until tomorrow</h3>}
      <ListPresence as="ul" className="ch-bb__list">
        {kept.map((item) => (
          <PresenceRow key={notificationKey(item)} as="li">
            <SwipeRow trailing={[{ label: 'Mark read', icon: 'Check', tone: 'accent', run: () => onMarkRead(item) }]}>
              <Row item={item} unread onOpen={onOpen} />
            </SwipeRow>
          </PresenceRow>
        ))}
      </ListPresence>

      {read.length > 0 && <h3 className="ch-bb__label">Earlier</h3>}
      <ul className="ch-bb__list ch-bb__list--earlier">
        {read.map((item) => (
          <li key={notificationKey(item)}><Row item={item} unread={false} onOpen={onOpen} /></li>
        ))}
      </ul>
    </div>
  );
};

const Row = ({ item, unread, onOpen }: { item: UnifiedNotificationItem; unread: boolean; onOpen: (i: UnifiedNotificationItem) => void }) => {
  const kind = CH_NOTIFICATION_KIND[item.category];
  const word = unread ? buttonWordFor(item) : null;
  return (
    <div className={unread ? 'ch-bb__row is-unread' : 'ch-bb__row'}>
      <button type="button" className="ch-bb__row-main" onClick={() => onOpen(item)}>
        <span className="ch-bb__well"><Icon name={kind.icon} /></span>
        <span className="ch-bb__text">
          <span className="ch-bb__row-title">{unread && <span className="ch-sr-only">Unread, </span>}{item.title}</span>
          {item.body && <span className="ch-bb__row-body">{item.body}</span>}
          {item.team && <span className="ch-bb__team">{item.team.name}</span>}
        </span>
        <time className="ch-bb__time" dateTime={item.created_at}>{relativeTime(item.created_at, 'short')}</time>
      </button>
      {word && <Button variant="secondary" size="sm" className="ch-bb__row-act" onClick={() => onOpen(item)}>{word}</Button>}
    </div>
  );
};
