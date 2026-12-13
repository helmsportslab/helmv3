'use client';

import { m } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isUnread, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { CH_DUR, CH_EASE_IOS, chFade } from '../lib/motion';
import { useChMotionMode } from '../lib/reduced-motion';
import { useToast } from '../ui/Toast';
import { BellBriefing } from './BellBriefing';
import { BellFocus } from './BellFocus';
import { KEPT_STORAGE_KEY, keepUntilTomorrow, liveKept, parseKept, pruneKept, type KeptMap } from './bell-briefing';
import { notificationKey } from './notification-stacks';

/**
 * The phone bell's one-at-a-time sheet (docs/clubhouse/notifications, owner 2026-12-13), behind the clubhouse_bell_focus
 * flag: with it off the phone keeps today's stacks (BellStacks). One sheet, two views that swap in place: Focus (one card
 * at a time) is what the bell opens to while anything unread isn't kept; List (the briefing, New, Kept until tomorrow,
 * Earlier) is one tap away through All, and what it opens to when nothing is waiting (SPEC 1). Neither changes the URL.
 *
 * Keep until tomorrow is kept on this device for now (SPEC 3: localStorage, keyed by source and id); a server column is
 * in the migration this hand-off wrote and waits on Nick (docs/clubhouse/notifications/DATA-CONTRACT.md).
 */

const BellFocusFlag = createContext(false);

/** Set by the frame from the shell's clubhouse_bell_focus flag (data/shell.ts); the preview sets it with `&notif=focus`. */
export function BellFocusProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <BellFocusFlag.Provider value={on}>{children}</BellFocusFlag.Provider>;
}

export function useBellFocusOn(): boolean {
  return useContext(BellFocusFlag);
}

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
  olderUnread,
  activeTeamId,
  markAllPending,
  onRetry,
  onMarkAll,
  onOpen,
  onClear,
}: {
  open: boolean;
  items: UnifiedNotificationItem[] | null;
  failed: boolean;
  olderUnread: number;
  activeTeamId: string | null;
  markAllPending: boolean;
  onRetry: () => void;
  onMarkAll: () => void;
  onOpen: (item: UnifiedNotificationItem) => void;
  onClear: (items: UnifiedNotificationItem[]) => void;
}) {
  const toast = useToast();
  const mode = useChMotionMode();
  const [keptMap, setKeptMap] = useState<KeptMap>({});
  useEffect(() => setKeptMap(readKept()), []);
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

  // List and Focus swap in one step: the one going fades, the one coming rises 8px and fades in over the base beat
  // (MOTION: List to Focus). The first view of an open arrives with the sheet, so it stands still.
  const enter = switched ? (mode === 'full' ? { opacity: 0, transform: 'translateY(8px)' } : { opacity: 0 }) : false;
  const shown = { opacity: 1, transform: 'translateY(0px)', transition: mode === 'full' ? { duration: CH_DUR.base, ease: [...CH_EASE_IOS] as [number, number, number, number] } : chFade(mode) };

  return (
    <div className="ch-bs" data-view={view}>
      {view === 'focus' && items ? (
        <m.div key={`focus-${run}`} className="ch-bs__view" initial={enter} animate={shown}>
          <BellFocus items={items} kept={kept} activeTeamId={activeTeamId} onBack={() => go('list')} onOpen={onOpen} onRead={read} onKeep={keep} />
        </m.div>
      ) : (
        <m.div key="list" className="ch-bs__view ch-bs__view--scroll" initial={enter} animate={shown}>
          <BellBriefing
            items={items}
            failed={failed}
            kept={kept}
            olderUnread={olderUnread}
            activeTeamId={activeTeamId}
            markAllPending={markAllPending}
            onRetry={onRetry}
            onMarkAll={onMarkAll}
            onGoThrough={() => go('focus')}
            onOpen={onOpen}
            onRead={read}
          />
        </m.div>
      )}
    </div>
  );
}
