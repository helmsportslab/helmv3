'use client';
// Focus view: one notification at a time. Bell.tsx owns the read write (clearItems) and openItem.
import { useEffect, useReducer, useRef } from 'react';
import { Button, Icon, useChMotionMode, useToast } from '@/clubhouse/ui';
import { CH_NOTIFICATION_KIND } from '@/clubhouse/shell/BellStacks';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications';
import {
  SWIPE_COMMIT_VELOCITY, agoLong, buildFocusQueue, buttonWordFor, focusCounter, focusIsDone, focusProgress,
  focusReducer, notificationKey,
} from './bell-briefing';

type Props = {
  items: UnifiedNotificationItem[]; // snapshot taken when "Go through" was pressed
  onBack: () => void;
  onOpen: (item: UnifiedNotificationItem) => void; // marks read, closes, navigates (Bell.tsx openItem)
  markRead: (item: UnifiedNotificationItem) => Promise<boolean>; // Bell.tsx clearItems; resolves false on failure
  snoozeUntilTomorrow: (item: UnifiedNotificationItem) => void; // Bell.tsx stores snoozed_until
};

const CARD_SWIPE_PX = 90;

export const BellFocus = ({ items, onBack, onOpen, markRead, snoozeUntilTomorrow }: Props) => {
  const byKey = useRef(new Map(items.map((i) => [notificationKey(i), i]))).current;
  const [state, dispatch] = useReducer(focusReducer, items, buildFocusQueue);
  const motion = useChMotionMode(); // 'full' | 'fade' | 'off' — CSS reads it from [data-motion]
  const toast = useToast();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const current = state.queue[0] ? byKey.get(state.queue[0]) : undefined;
  const done = focusIsDone(state);

  useEffect(() => { titleRef.current?.focus(); }, [current?.id, done]);

  const read = async (item: UnifiedNotificationItem) => {
    dispatch({ type: 'read', key: notificationKey(item) });
    const ok = await markRead(item);
    if (!ok) dispatch({ type: 'readFailed', key: notificationKey(item) }); // markRead already showed CH-1004
  };
  const keep = (item: UnifiedNotificationItem) => {
    dispatch({ type: 'keep', key: notificationKey(item) });
    snoozeUntilTomorrow(item);
    toast({ title: 'Kept until tomorrow', tone: 'neutral' });
  };

  // Horizontal swipe on the card: left = read, right = keep.
  const drag = useRef<{ x: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, t: e.timeStamp }; };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag.current || !current) return;
    const dx = e.clientX - drag.current.x;
    const v = (Math.abs(dx) / Math.max(1, e.timeStamp - drag.current.t)) * 1000;
    drag.current = null;
    if (dx < -CARD_SWIPE_PX || (dx < 0 && v > SWIPE_COMMIT_VELOCITY)) void read(current);
    else if (dx > CARD_SWIPE_PX || (dx > 0 && v > SWIPE_COMMIT_VELOCITY)) keep(current);
  };

  return (
    <section className="ch-bf" data-motion={motion} aria-label="Go through notifications">
      <header className="ch-bf__top">
        <Button variant="ghost" size="sm" onClick={onBack}><Icon name="ChevronLeft" /> All</Button>
        <b className="ch-bf__count" aria-live="polite">{focusCounter(state)}</b>
      </header>
      <div className="ch-bf__bar" role="progressbar" aria-valuemin={0} aria-valuemax={state.total} aria-valuenow={state.handled}>
        <span style={{ transform: `scaleX(${focusProgress(state)})` }} />
      </div>

      {done ? (
        <div className="ch-bf__done">
          <span className="ch-bb__check"><Icon name="Check" /></span>
          <h3 ref={titleRef} tabIndex={-1}>{state.kept.length ? `You kept ${state.kept.length} until tomorrow` : 'You’re all caught up'}</h3>
          <p>{state.kept.length ? 'They stay unread.' : 'You’ve gone through every unread notification.'}</p>
          <Button variant="secondary" onClick={onBack}>Back to the list</Button>
        </div>
      ) : current ? (
        <>
          <div className="ch-bf__deck">
            <span className="ch-bf__edge ch-bf__edge--2" aria-hidden="true" />
            <span className="ch-bf__edge ch-bf__edge--1" aria-hidden="true" />
            <article key={notificationKey(current)} className="ch-bf__card" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
              <p className="ch-bf__meta">
                <Icon name={CH_NOTIFICATION_KIND[current.category].icon} />
                {CH_NOTIFICATION_KIND[current.category].label} · {agoLong(current.created_at)}
                {current.team && <span className="ch-bb__team">{current.team.name}</span>}
              </p>
              <h3 ref={titleRef} tabIndex={-1} className="ch-bf__title">{current.title}</h3>
              {current.body && <p className="ch-bf__body">{current.body}</p>}
              <div className="ch-bf__acts">
                <Button variant="secondary" size="lg" onClick={() => void read(current)}>Mark read</Button>
                {buttonWordFor(current) && (
                  <Button variant="primary" size="lg" onClick={() => onOpen(current)}>{buttonWordFor(current)}</Button>
                )}
              </div>
            </article>
          </div>
          <div className="ch-bf__under">
            <Button variant="ghost" className="ch-bf__later" onClick={() => keep(current)}>Keep until tomorrow</Button>
            <span className="ch-bf__hint">Swipe left to mark read</span>
          </div>
        </>
      ) : null}
    </section>
  );
};
