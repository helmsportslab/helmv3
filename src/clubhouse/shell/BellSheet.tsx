'use client';

import { m } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isUnread, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { haptic } from '../lib/haptics';
import { CH_DUR, CH_EASE_IOS, chFade } from '../lib/motion';
import { useChMotionMode } from '../lib/reduced-motion';
import { InlineNotice } from '../ui/Notices';
import { useToast } from '../ui/Toast';
import { useVScroll } from '../ui/use-hscroll';
import { BellBriefing, type OlderShown } from './BellBriefing';
import { BellFocus } from './BellFocus';
import { KEPT_STORAGE_KEY, keepUntilTomorrow, liveKept, parseKept, pruneKept, type KeptMap } from './bell-briefing';
import { notificationKey } from './notification-stacks';

/**
 * The phone bell's one-at-a-time sheet (docs/clubhouse/notifications, owner 2026-12-13), the phone's only notifications
 * view (no flag, owner 13 Dec 2026). One sheet, two views that swap in place: Focus (one card
 * at a time) is what the bell opens to while anything unread isn't kept; List (the briefing, New, Kept until tomorrow,
 * Earlier) is one tap away through All, and what it opens to when nothing is waiting (SPEC 1). Neither changes the URL.
 *
 * Keep until tomorrow is kept on this device for now (SPEC 3: localStorage, keyed by source and id); a server column is
 * in the migration this hand-off wrote and waits on Nick (docs/clubhouse/notifications/DATA-CONTRACT.md).
 */

function readKept(): KeptMap {
  try {
    return parseKept(window.localStorage.getItem(KEPT_STORAGE_KEY));
  } catch {
    return {};
  }
}

function writeKept(map: KeptMap) {
  try {
    if (Object.keys(map).length) window.localStorage.setItem(KEPT_STORAGE_KEY, JSON.stringify(map));
    else window.localStorage.removeItem(KEPT_STORAGE_KEY);
  } catch {
    // Private mode or a full store: the keep lasts this visit.
  }
}

export function BellSheet({
  open,
  items,
  failed,
  stale = false,
  retrying = false,
  expect = 0,
  behind = false,
  olderUnread,
  olderShown,
  onShowOlder,
  activeTeamId,
  markAllPending,
  onRetry,
  onMarkAll,
  onOpen,
  onClear,
  glass = false,
}: {
  open: boolean;
  items: UnifiedNotificationItem[] | null;
  failed: boolean;
  /** The last refresh failed and this is the older feed: said above either view, with Try again. */
  stale?: boolean;
  /** Try again is reading. */
  retrying?: boolean;
  /** How many the badges say are waiting, for the loading shape. */
  expect?: number;
  /** The badge counts more than this older list shows, and nothing newer has loaded yet. */
  behind?: boolean;
  olderUnread: number;
  olderShown?: OlderShown;
  onShowOlder?: () => void;
  activeTeamId: string | null;
  markAllPending: boolean;
  onRetry: () => void;
  onMarkAll: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onClear: (items: UnifiedNotificationItem[]) => void;
  /** The desktop glass Bell (top bar package part D): the same two views in the glass panel. */
  glass?: boolean;
}) {
  const toast = useToast();
  const mode = useChMotionMode();
  // Read before the first draw (this part only ever mounts in the browser): a frame without it counted kept items as
  // waiting, and a feed with nothing but kept items opened on the end of a run nobody made ("All clear").
  const [keptMap, setKeptMap] = useState<KeptMap>(readKept);
  // An opened or read item, or one whose 6:00 AM has come, is no longer kept.
  useEffect(() => {
    if (!items) return;
    setKeptMap((prev) => {
      const next = pruneKept(prev, items);
      if (Object.keys(next).length === Object.keys(prev).length) return prev;
      writeKept(next);
      return next;
    });
  }, [items, open]);
  const kept = useMemo(() => liveKept(keptMap), [keptMap]);

  // Each open starts again: Focus when something is waiting, else List (SPEC 1). A Go through starts a new run.
  const [chosen, setChosen] = useState<'focus' | 'list' | null>(null);
  const [run, setRun] = useState(0);
  const [switched, setSwitched] = useState(false);
  useEffect(() => {
    if (!open) return;
    setChosen(null);
    setSwitched(false);
    setRun((r) => r + 1);
  }, [open]);
  const waiting = useMemo(() => (items ?? []).some((i) => isUnread(i) && !kept.has(notificationKey(i))), [items, kept]);
  const view = failed || items === null ? 'list' : (chosen ?? (waiting ? 'focus' : 'list'));
  // Once an open lands on Focus it stays there until All: the run's last card ends on its ring, not on the list.
  useEffect(() => {
    if (open && chosen === null && view === 'focus') setChosen('focus');
  }, [open, chosen, view]);

  const keep = useCallback(
    (item: UnifiedNotificationItem) => {
      setKeptMap((prev) => {
        const next = { ...prev, [notificationKey(item)]: keepUntilTomorrow() };
        writeKept(next);
        return next;
      });
      // A snooze the coach asked for, kept on this device at once: it landed, so the success (Article XX).
      haptic('success');
      toast({ title: 'Kept until tomorrow' });
    },
    [toast],
  );
  const read = useCallback((item: UnifiedNotificationItem) => onClear([item]), [onClear]);
  const go = (next: 'focus' | 'list') => {
    setSwitched(true);
    if (next === 'focus') setRun((r) => r + 1);
    setChosen(next);
  };

  // Asked for from the list, they land in the list: with nothing else waiting, the sheet would turn to the cards.
  const showOlder = () => {
    setChosen('list');
    onShowOlder?.();
  };

  // Try again takes its strip with it as the feed lands: focus goes on to the card, or the panel, so the keys still work.
  const root = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const retry = () => {
    asked.current = true;
    onRetry();
  };
  useEffect(() => {
    if (stale || failed || !asked.current) return;
    asked.current = false;
    const at = document.activeElement;
    if (at && at !== document.body) return;
    (root.current?.querySelector<HTMLElement>('.ch-bf-card__hl') ?? root.current?.closest<HTMLElement>('[role="dialog"]'))?.focus({ preventScroll: true });
  }, [stale, failed]);

  const foot = useVScroll<HTMLDivElement>();
  // List and Focus swap in one step: the one going fades, the one coming rises 8px and fades in over the base beat
  // (MOTION: List to Focus). The first view of an open arrives with the sheet, so it stands still.
  const enter = switched ? (mode === 'full' ? { opacity: 0, transform: 'translateY(8px)' } : { opacity: 0 }) : false;
  const shown = { opacity: 1, transform: 'translateY(0px)', transition: mode === 'full' ? { duration: CH_DUR.base, ease: [...CH_EASE_IOS] as [number, number, number, number] } : chFade(mode) };

  return (
    <div ref={root} className="ch-bs" data-view={view} data-glass={glass || undefined}>
      {stale && (
        <div className="ch-bs__stale">
          <InlineNotice code="CH-1201" title="The latest didn’t load" body="These are from earlier." onRetry={retry} retrying={retrying} />
        </div>
      )}
      {view === 'focus' && items ? (
        <m.div key={`focus-${run}`} className="ch-bs__view" initial={enter} animate={shown}>
          <BellFocus items={items} kept={kept} olderUnread={olderUnread} activeTeamId={activeTeamId} onBack={() => go('list')} onOpen={onOpen} onRead={read} onKeep={keep} glass={glass} open={open} />
        </m.div>
      ) : (
        <m.div key="list" ref={foot} className="ch-bs__view ch-bs__view--scroll" initial={enter} animate={shown}>
          <BellBriefing
            items={items}
            failed={failed}
            retrying={retrying}
            expect={expect}
            behind={behind}
            kept={kept}
            olderUnread={olderUnread}
            olderShown={olderShown}
            onShowOlder={onShowOlder && showOlder}
            activeTeamId={activeTeamId}
            markAllPending={markAllPending}
            onRetry={retry}
            onMarkAll={onMarkAll}
            onGoThrough={() => go('focus')}
            onOpen={onOpen}
            onRead={read}
            glass={glass}
          />
        </m.div>
      )}
    </div>
  );
}
