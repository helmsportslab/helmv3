'use client';

import { useEffect, useRef } from 'react';
import { ArrowRight, Bell, BellOff, Check, Clock } from 'lucide-react';
import { isUnread, unreadIn, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { useChClock } from '../lib/use-clock';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { EMPTY_COPY, InlineNotice } from '../ui/Notices';
import { EmptyState } from '../ui/States';
import { BellCardSkeleton, BellSkeleton } from './BellSkeleton';
import { ListPresence, PresenceRow } from '../ui/ListPresence';
import { SwipeRow } from '../ui/SwipeRow';
import { BellAvatar } from './BellCards';
import { CH_NOTIFICATION_KIND } from './notification-kind';
import { BellHeldRow } from './BellHeldRow';
import { KIND_WORDS, briefingKicker, buttonWordFor, kindCounts } from './bell-briefing';
import { detailLine } from './bell-detail';
import { headlineFor, previewFor, senderFor, wordsFor } from './bell-preview';
import { BellViewSwitch } from './BellViewSwitch';
import { ago, notificationKey } from './notification-stacks';
import { otherTeamOf } from './notification-team';

/** Older unread (CH-1307): whether they are being read in, and the first one the last ask brought. */
export interface OlderShown {
  /** `end`: the feed has been read to its start. */
  state: 'idle' | 'loading' | 'failed' | 'end';
  retrying?: boolean;
  at: string | null;
}
const NOT_ASKED: OlderShown = { state: 'idle', at: null };

/**
 * The bell's List view (docs/clubhouse/notifications SPEC 2), one tap from Focus through All, and what the bell opens on
 * when nothing is waiting: the briefing card (how many, of what kinds, Go through N), then New, Kept until tomorrow and
 * Earlier. A New row swipes left to Mark read (the kit's SwipeRow) and carries its kind's button; Bell.tsx owns the writes.
 */
export function BellBriefing({
  items,
  failed,
  retrying = false,
  expect = 0,
  behind = false,
  kept,
  olderUnread,
  olderShown = NOT_ASKED,
  onShowOlder,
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
  retrying?: boolean;
  /** How many the badges say are waiting: while the feed loads, any draws the cards' shape, none the list's. */
  expect?: number;
  /** The badge counts more than this older list shows, and nothing newer has loaded yet. */
  behind?: boolean;
  kept: ReadonlySet<string>;
  olderUnread: number;
  olderShown?: OlderShown;
  onShowOlder?: () => void;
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

  // What was asked for takes focus as it lands, and scrolls into view with it: the button that asked has gone.
  // Once for each answer, and never from under a reader who has moved on.
  const root = useRef<HTMLDivElement>(null);
  const told = useRef(olderShown);
  useEffect(() => {
    if (told.current === olderShown) return;
    told.current = olderShown;
    const { state, at } = olderShown;
    if (state === 'loading' || (!at && state === 'idle')) return;
    const on = document.activeElement;
    if (on && on !== document.body && !on.closest('[data-older]') && !on.contains(root.current)) return;
    if (state === 'failed') {
      root.current?.querySelector<HTMLElement>('[data-older]')?.focus();
      return;
    }
    const row = at && root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(at)}"] .ch-bb__main`);
    (row || root.current?.querySelector<HTMLElement>('[data-older]'))?.focus();
  }, [olderShown]);
  const one = olderUnread === 1;
  const olderFailed = olderShown.state === 'failed' || (olderShown.state === 'loading' && olderShown.retrying);
  const olderAct =
    !onShowOlder || olderShown.state === 'end' ? null : olderFailed ? (
      <div className="ch-bb__plate">
        <InlineNotice code="CH-1201" title="Older notifications didn’t load" body="Nothing you saved is lost." onRetry={onShowOlder} retrying={olderShown.state === 'loading'} />
      </div>
    ) : (
      <button data-ctl="CTL-P001-103" type="button" className="ch-bf-btn ch-bf-btn--quiet" aria-disabled={olderShown.state === 'loading' || undefined} onClick={onShowOlder}>
        {olderShown.state === 'loading' ? 'Loading…' : one ? 'Show it' : 'Show them'}
      </button>
    );
  const olderNote = waiting.length > 0 && olderUnread > 0 && (
    <div className="ch-bb__older" data-ch-code="CH-1307" data-older="" tabIndex={-1}>
      <p>
        {olderUnread} older unread {one ? 'isn’t' : 'aren’t'} listed here. Mark all read clears {one ? 'it' : 'them'}.
      </p>
      {olderAct}
    </div>
  );

  if (!failed && items === null && expect > 0) return <BellCardSkeleton count={expect} glass={glass} />;

  return (
    <div ref={root} className="ch-bb">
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
          <InlineNotice code="CH-1201" title="Notifications didn’t load" body="Nothing you saved is lost." onRetry={onRetry} retrying={retrying} />
        </div>
      ) : items === null ? (
        <BellSkeleton />
      ) : all.length === 0 ? (
        <EmptyState size="page" next="none" icon={BellOff} code="CH-1302" title={EMPTY_COPY.feedEmpty} body="Messages, events, reminders and CoachHelm updates show up here." />
      ) : (
        <>
          {waiting.length > 0 ? (
            <button data-ctl="CTL-P001-065" type="button" className="ch-bb__brief" onClick={onGoThrough}>
              <span className="ch-bb__t1">
                <span className="ch-bb__kick">{briefingKicker(waiting)}</span>
              </span>
              <span className="ch-bb__t2">
                <b className="ch-num">{unreadTotal}</b>
                <span>unread</span>
                {people.length > 0 && (
                  <span className="ch-bb__faces" aria-hidden="true">
                    {people.map(({ i, s }) => (
                      <Avatar key={notificationKey(i)} name={s.name} id={s.kind === 'person' ? s.id : undefined} size="sm" />
                    ))}
                  </span>
                )}
              </span>
              <span className="ch-bb__mix" aria-hidden="true">
                {kindCounts(waiting).map((c) => (
                  <i key={c.kind} data-kind={c.kind} style={{ flexGrow: c.n }} />
                ))}
              </span>
              <span className="ch-bb__kinds">
                {kindCounts(waiting).map((c) => (
                  <span key={c.kind} className="ch-bb__kc">
                    <Icon icon={CH_NOTIFICATION_KIND[c.kind].icon} size={14} />
                    <b className="ch-num">{c.n}</b>
                    {c.words.replace(/^\d+ /, '')}
                  </span>
                ))}
              </span>
              <span className="ch-bb__go">
                Go through {waiting.length}
                <Icon icon={ArrowRight} size={16} />
              </span>
            </button>
          ) : olderUnread > 0 ? (
            // Everything listed is read, but the badge still counts more behind it: never "Nothing new".
            <div className="ch-bb__caught" data-ch-code="CH-1307" data-older="" tabIndex={-1}>
              <span className="ch-bb__mk">
                <Icon icon={Bell} size={28} />
              </span>
              <h3>{olderUnread} older unread</h3>
              <p>{olderUnread === 1 ? 'It’s further back than this list goes. Mark all read clears it.' : 'They’re further back than this list goes. Mark all read clears them.'}</p>
              {olderAct}
            </div>
          ) : (
            <div className="ch-bb__caught">
              <span className="ch-bb__mk">
                <Icon icon={Check} size={28} />
              </span>
              {/* An older list never says there is nothing new while the badge says there is. */}
              <h3>{behind ? 'Everything here is read' : EMPTY_COPY.feedEmpty}</h3>
              <p>{keptItems.length ? 'What you kept is below.' : 'Earlier items are below.'}</p>
            </div>
          )}

          {!olderShown.at && olderNote}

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

          {/* Once some are shown, the rest are asked for from the end of the list, where the reader now is. */}
          {olderShown.at && olderNote}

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
  const meta = wordsFor(item, p);
  const clock = useChClock();
  const fact = item.detail ? detailLine(item.detail, clock) : null;
  const other = otherTeamOf(item, activeTeamId);
  return (
    <div className="ch-bb__row" data-key={notificationKey(item)} data-unread={unread || undefined}>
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
          {meta && meta !== headline && <span className="ch-bb__l3">{meta}</span>}
          {fact && <span className="ch-bb__fact ch-num">{fact}</span>}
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
