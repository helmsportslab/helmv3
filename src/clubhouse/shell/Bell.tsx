'use client';

import { usePushOnce } from '../lib/nav-once';
import { AnimatePresence, m } from 'motion/react';
import { Bell as BellIcon, BellOff, ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { isSafeInternalPath } from '@/lib/utils/safe-redirect';
import { getUnifiedNotifications, markAllNotificationsRead, markNotificationRead } from '@/app/golf/actions/unified-notifications';
import { setActiveTeam } from '@/app/golf/actions/team-switcher';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import {
  DAY_BUCKET_LABEL,
  NOTIFICATION_CATEGORY_IDS,
  countByCategory,
  countUnread,
  groupByDayBucket,
  isUnread,
  itemMatchesFilter,
  type NotificationFilter,
  type UnifiedNotificationItem,
} from '@/app/golf/actions/unified-notifications-model';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { InlineNotice } from '../ui/Notices';
import { Menu } from '../ui/Menu';
import { EmptyState, Skeleton } from '../ui/States';
import { haptic } from '../lib/haptics';
import { chLiveY, takeSheetFling, useSheetDrag } from '../lib/sheet-drag';
import { useAfterPaint } from '../lib/use-painted';
import { CH_DUR, CH_EASE_IOS, CH_EASE_OUT, CH_EASE_SHEET, chFade, chSpring, chSpringCurve } from '../lib/motion';
import { chMenuMotion } from '../lib/menu-motion';
import { chAfterArrival } from '../lib/nav-motion';
import { useChMotionMode, useChReducedMotion } from '../lib/reduced-motion';
import { useChPhone } from '../lib/use-phone';
import { useSectionSwitch } from './section-switch';
import { CH_NOTIFICATION_KIND } from './notification-kind';
import { BellHeldRow } from './BellHeldRow';
import { BellSheet } from './BellSheet';
import { useGlassBlur } from './glass-blur';
import { ago, markLocallyRead, notificationKey } from './notification-stacks';
import { armRelink } from './relink';
import { bellOpenPlan, otherTeamOf } from './notification-team';
import { TEAM_SWITCH_REFUSED, teamSwitchFor } from './team-switch';
import { chReport, chTrail } from '../lib/track';
import { useAction, type ServerResult } from '../lib/use-action';
import { ListPresence, PresenceRow } from '../ui/ListPresence';
import { useToast } from '../ui/Toast';
import { useRovingRows } from '../lib/roving';
import { useOverlayScrollLock } from '../lib/overlay-scroll';

/**
 * The notifications bell: the same feed, badge and read state as the
 * current app's bell (`getUnifiedNotifications`, the 45s badge poll in
 * NotificationBadgeProvider, mark one or all read), in Clubhouse's voice.
 * The list is fetched when the panel opens; a warm list stays on screen
 * while it refreshes. On the phone the panel is a sheet (MOBILE.md: popovers
 * become sheets): it rises over a scrim, is modal (CH-1811), and drags shut
 * (CH-1611).
 */

export interface ChBellApi {
  unread: number;
  load: () => Promise<ServerResult<{ items: UnifiedNotificationItem[] }>>;
  markRead: (item: UnifiedNotificationItem) => Promise<unknown>;
  markAll: () => Promise<ServerResult<unknown>>;
  refetchCount: () => void;
}

const FEED_LIMIT = 30;

/**
 * The drop's arrival and its tapped close, as every sheet's (motion spec 15 Nov 3.4, S3.2): in over the reveal beat, 520ms,
 * on the iOS sheet curve (`--ch-ease-sheet`), and out over the release beat, 280ms, on ease-out, the curve things leaving
 * ride (motion audit 2026-12-03, the two curves). The reveal spring it rode before spent its last 300ms creeping the veil's
 * final pixels (827ms in all, Simulator, 2026-10-14; OVL-11, MAC-16). A throw still leaves on the smooth spring at the
 * throw's speed (below).
 */
const REVEAL_IN = { duration: CH_DUR.reveal, ease: [...CH_EASE_SHEET] as [number, number, number, number] };
const RELEASE_OUT = { duration: CH_DUR.release, ease: [...CH_EASE_OUT] as [number, number, number, number] };
/** How far the drop rises out of sight under the bar as it goes, in px. */
const DROP_TRAVEL = 140;
const W = 380;

/**
 * The drop's way out (the `gone` variant), from where it stands now (B3, motion audit 2026-12-03): `from` is its live
 * offset (chLiveY: a close caught mid-rise turns there, where it once restarted from fully open and popped 7 to 8 px
 * down as it turned), `fling` the throw's speed in px/s. Already out of sight and not thrown, it goes nowhere, at once:
 * a closed drop never animates on a page load or a re-render. A throw leaves on the smooth spring at the throw's speed,
 * as a timed curve: the iOS curve where the engine does not run `linear()` on the compositor (chSpringCurve), handed to
 * Motion as a cubic so it stays one; anything else leaves over the release beat on ease-out.
 */
export function bellDropExit(from: number, fling: number): {
  transform: [string, string];
  transition: { duration: number; ease: [number, number, number, number] | ((p: number) => number) };
} {
  const transform: [string, string] = [`translateY(${from}px)`, `translateY(${-DROP_TRAVEL}px)`];
  const left = DROP_TRAVEL + from;
  if (left < 0.5 && fling <= 0) return { transform, transition: { duration: 0, ease: RELEASE_OUT.ease } };
  if (fling > 0) {
    const out = chSpringCurve('smooth', { velocity: left > 0 ? fling / left : 0, rest: 0.5 / Math.max(left, 1) });
    return { transform, transition: { duration: out.ms / 1000, ease: out.settle === 'cubic' ? ([...CH_EASE_IOS] as [number, number, number, number]) : out.ease } };
  }
  return { transform, transition: RELEASE_OUT };
}

const BellSource = createContext<ChBellApi | null>(null);

const noSubscribe = () => () => {};

/** Preview only: a fixture feed in place of the live actions. */
export function BellSourceProvider({ api, children }: { api: ChBellApi; children: ReactNode }) {
  return <BellSource.Provider value={api}>{children}</BellSource.Provider>;
}

function useLiveBell(): ChBellApi {
  const badges = useNotificationBadges();
  const refetch = badges.refetch;
  return useMemo(
    () => ({
      unread: badges.notificationsUnread + badges.calendarNotifications,
      load: () => getUnifiedNotifications({ limit: FEED_LIMIT }),
      markRead: (item: UnifiedNotificationItem) =>
        markNotificationRead(item.id, item.source).then((r) => {
          refetch();
          // The action answers { success: false } rather than throwing; the bell needs the answer to put the row back.
          return r;
        }),
      markAll: () => markAllNotificationsRead(),
      refetchCount: () => void refetch(),
    }),
    [badges.notificationsUnread, badges.calendarNotifications, refetch],
  );
}

const CATEGORY = CH_NOTIFICATION_KIND;

export { ago };

/** The glass Bell's panel width (top bar SPEC, part D). */
const GLASS_W = 420;

/**
 * `glass`: the desktop glass Bell (top bar part D, flag `clubhouse_glass_bell`). The Bell opens a 420px glass panel
 * whose top right sits under it, over the blurred, dimmed and inert app; the panel holds the phone's one-at-a-time
 * sheet (BellSheet: Focus and All, today's queue, no new kinds) with the desktop's keys. A glass copy of the Bell, with
 * its badge, stays sharp above the blur and closes it. The phone's bell is unchanged.
 */
export function Bell({ glass = false }: { glass?: boolean } = {}) {
  const preview = useContext(BellSource);
  const live = useLiveBell();
  const api = preview ?? live;
  const router = useRouter();
  // A row's push starts the shared navigation hold (lib/nav-once.ts): a double tap on a notification opens it once.
  const pushOnce = usePushOnce(router);
  const id = useId();
  const reduced = useChReducedMotion();
  // Reduce Motion fades the drop and its veil over the quick beat (owner decision 2, OQ-15); Animations off is instant.
  const mode = useChMotionMode();
  const phone = useChPhone();
  const glassDesk = glass && !phone;
  // The portal waits for hydration: the server has no document, and the phone drop is always rendered once it exists.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const btn = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  // C0, shared with the glass search: the app behind is blurred and dimmed, and inert (this panel is no native dialog).
  useGlassBlur(open && glassDesk, { inert: true });
  const [bellAt, setBellAt] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  // F-25 (audit 2026-11-19): the phone's drop is a sheet, so the page behind it holds still, as behind every other sheet.
  useOverlayScrollLock(phone && open);
  // B11: ↑ and ↓ walk the notifications in the open popover; the list is one Tab stop.
  const listRef = useRef<HTMLDivElement | null>(null);
  useRovingRows(listRef, '.ch-bellp__row', open);
  // The feed starts loading as the finger lands on the bell, so on a phone the cards are there before the drop lands
  // and nothing swaps under it mid-motion. Cleared on close, so the next open fetches fresh.
  const [primed, setPrimed] = useState(false);
  const wanted = open || primed;
  // Closed and done moving, the drop rests out of the render tree (display: none, shell.css): hidden but laid out, its
  // cards made every view transition's snapshot of the page slower, a section switch's included (a 38ms frame against
  // 25ms, with a player's 30 cards; WebKit, production build, 2026-10-15). It is back as the finger lands on the bell,
  // so it is laid out before it moves, and rests again only once its move away has finished.
  const [rested, setRested] = useState(true);
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;
  // A finger that lands on the bell and leaves without opening it (a pull to refresh begun on the bar): the drop rests
  // again, rather than staying laid out until the bell is next opened and closed.
  const openRef = useRef(open);
  openRef.current = open;
  const unprime = useRef(0);
  useEffect(() => () => window.clearTimeout(unprime.current), []);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [items, setItems] = useState<UnifiedNotificationItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [attempt, setAttempt] = useState(0);
  const load = api.load;

  const close = useCallback((focus = true) => {
    setOpen(false);
    setPrimed(false);
    if (!focus) return;
    // The glass Bell's app is inert until this close renders: focus goes back to the Bell a frame later, once it isn't.
    const back = () => btn.current?.focus({ preventScroll: true });
    if (btn.current?.closest('[inert]')) requestAnimationFrame(back);
    else back();
  }, []);
  const sw = useSectionSwitch();
  // CH-1612 (owner 2026-10-12, with the section strip): on the phone the sheet drops from under the top bar, as the strip
  // does, on the smooth spring, and goes back up under it on the same spring, at the speed it was thrown when swiped up.
  // The finger's offset is the shared sheet drag's (lib/sheet-drag.ts, `up`; OVL-11, OVL-17), on the CSS `translate`
  // property, which composes with the `transform` the drop opens and closes on: transform strings, not framer's `y`, so
  // Motion hands them to the compositor (WAAPI) and the drop keeps moving while the page under it is busy (owner,
  // 2026-10-15: "All transitions need fixed. All popups").
  // The drop and the veil open a painted frame after the state changes, from where they are (lib/use-painted.ts): the
  // drop is laid out by then, so its rise starts from its first frame. A close does not wait: it starts in the commit of
  // the tap or the release that asked for it, so a thrown drop goes on from the finger with no frame standing still.
  const painted = useAfterPaint(open);
  const moving = open && painted;
  const sheetMotion = {
    // The stacks drop from under the bar and land with the settle spring's slight give, a touch smaller as they come.
    // Transform and opacity only, nothing that re-rasterizes (no scale, no blur), so WebKit keeps it on the compositor.
    shown: { transform: 'translateY(0px)', opacity: 1, visibility: 'visible', transition: reduced ? chFade(mode) : { ...REVEAL_IN, opacity: chSpring('smooth') } },
    gone: () => {
      if (reduced) return { opacity: 0, transition: chFade(mode), transitionEnd: { visibility: 'hidden' } };
      // Back up under the bar from where it stands (a rise caught mid-flight, or where the finger left it), at the speed
      // it was thrown, fading as it goes.
      const el = panel.current;
      const from = chLiveY(el);
      if (el) el.style.translate = '';
      const exit = bellDropExit(from, takeSheetFling(el, { peek: true }) * 1000);
      return { ...exit, opacity: 0, transitionEnd: { visibility: 'hidden' } };
    },
  };
  /** The sheet follows the finger up from its header or grab (CH-1611): past a quarter of its height, or flicked, it closes. */
  const drag = useSheetDrag(panel, close, { enabled: phone, direction: 'up', reduced });

  // The phone drop opens on its cards: the feed is read once the page settles, so the first open of a visit doesn't start
  // on the skeleton and swap the feed in mid-drop, which jumped the cards and stalled the drop (Simulator, 2026-10-14).
  // Opening still reads it again, and that read wins.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!phone) return;
    let live = true;
    const run = () => {
      loadRef
        .current()
        .then((r) => {
          if (live && r && (r.success || r.ok) && r.data) {
            const next = r.data.items;
            setItems((prev) => prev ?? next);
          }
        })
        .catch(() => {
          // The open reads it again and reports a failure there.
        });
    };
    // Never while a page is arriving (S2/B4): the feed's read waits for the push to land.
    let after = () => {};
    const go = () => {
      after = chAfterArrival(run);
    };
    const idle = typeof window.requestIdleCallback === 'function';
    const handle = idle ? window.requestIdleCallback(go, { timeout: 3000 }) : window.setTimeout(go, 1500);
    return () => {
      live = false;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      after();
    };
  }, [phone]);

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    load()
      .then((r) => {
        if (!live) return;
        if (r && (r.success || r.ok) && r.data) {
          const next = r.data.items;
          // The same feed again keeps the same list, so a refresh that lands mid-drop re-renders nothing.
          // Read is compared as read, not by its time: a card cleared here carries this device's time until the server's
          // arrives, and re-rendering the whole feed for that was a long frame after every clear (WebKit, 2026-10-16).
          const same = (prev: UnifiedNotificationItem[] | null) =>
            !!prev && prev.length === next.length && prev.every((i, k) => i.id === next[k]!.id && i.source === next[k]!.source && !i.read_at === !next[k]!.read_at && i.title === next[k]!.title);
          setItems((prev) => (same(prev) ? prev : next));
          setFailed(false);
        } else {
          setFailed(true);
          chReport(new Error(r?.error || 'notifications read failed'), { surface: 'shell.bell', action: 'load', severity: 'low' });
        }
      })
      .catch((err: unknown) => {
        if (!live) return;
        setFailed(true);
        chReport(err, { surface: 'shell.bell', action: 'load' });
      });
    return () => {
      live = false;
    };
  }, [wanted, load, attempt]);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      if (glassDesk) {
        // Its top right under the Bell (the prototype: right 80, top 64, under a Bell at 1314 to 1354, 16 to 56).
        setPos({ left: Math.max(8, Math.min(r.right + 6, window.innerWidth - 8) - GLASS_W), top: r.bottom + 8 });
        setBellAt({ left: r.left, top: r.top, width: r.width, height: r.height });
        return;
      }
      setPos({ left: Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8)), top: r.bottom + 6 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, glassDesk]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      // The glass Bell closes from its scrim and its Bell, both its own.
      if (glassDesk) return;
      const t = e.target as Node;
      // The filter menu portals outside the panel; a pick in it isn't an outside click.
      if (t instanceof Element && t.closest('.ch-menu')) return;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      // One glass overlay at a time: Cmd or Ctrl K closes the Bell as the search opens.
      if (glassDesk && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') return close(false);
      if (document.querySelector('.ch-menu')) return;
      // A card's full view is open over the sheet: its own Esc closes it first (BellFocus).
      if (e.key === 'Escape' && document.querySelector('.ch-bf-x')) return;
      if (e.key === 'Escape') close();
      // The phone sheet is modal: Tab stays inside it.
      if (e.key === 'Tab' && (phone || glassDesk) && panel.current) {
        // Only what Tab can reach: a switch's unchosen keys and a card's tabIndex -1 parts are not stops.
        const all = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')].filter((el) => el.tabIndex >= 0 && !el.closest('[inert], [aria-hidden="true"]'));
        const first = all[0];
        const last = all[all.length - 1];
        const at = document.activeElement;
        if (!first || !last) return;
        // The glass Bell walks its stops itself: Safari's Tab skips buttons unless the user turned that on, so the
        // browser's own order would leave the panel from its first stop.
        if (glassDesk) {
          e.preventDefault();
          const i = at instanceof HTMLElement ? all.indexOf(at) : -1;
          const next = i < 0 ? (e.shiftKey ? last : first) : all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length];
          next?.focus();
          return;
        }
        if (!panel.current.contains(at) || (e.shiftKey && at === first) || (!e.shiftKey && at === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    // The desktop popover isn't modal: when focus leaves it for the page (Tab past its last item), it closes, rather than
    // staying open over a page the keyboard is now walking (audit A-30).
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (phone || glassDesk || !(t instanceof Element) || t.closest('.ch-menu')) return;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusIn);
    // The phone's drop takes focus once it is moving (below): until then it is still hidden, and focus would not land.
    const frame = phone ? 0 : requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open, close, phone, glassDesk]);
  // The phone's drop is shown a painted frame after it opens (`moving`, lib/use-painted.ts); focus goes in once it is.
  useEffect(() => {
    if (!phone || !open || !moving) return;
    const frame = requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [phone, open, moving]);

  const markAll = useAction('shell.markAllRead', api.markAll, { done: 'All notifications marked read', failed: 'Couldn’t mark your notifications read', code: 'CH-1001' });

  const toast = useToast();
  /** The server did not keep a read: it answered `success: false` (the action returns that rather than throwing). */
  const refused = (r: unknown) => !!r && typeof r === 'object' && ((r as { success?: unknown }).success === false || (r as { ok?: unknown }).ok === false);
  /**
   * Writes the read state of items the feed already shows read. A write the server did not keep (or that threw) puts those rows
   * back as unread and says so (CH-1004), so the bell never claims a read the server will undo on the next open.
   */
  const writeRead = async (list: UnifiedNotificationItem[]) => {
    const write = api.markRead;
    const unsaved: UnifiedNotificationItem[] = [];
    await Promise.all(
      list.map(async (item) => {
        try {
          if (refused(await write(item))) unsaved.push(item);
        } catch (err: unknown) {
          chReport(err, { surface: 'shell.bell', action: 'markRead', severity: 'low' });
          unsaved.push(item);
        }
      }),
    );
    if (!unsaved.length) return;
    const keys = new Set(unsaved.map(notificationKey));
    setItems((prev) => prev?.map((i) => (keys.has(notificationKey(i)) ? { ...i, read_at: null } : i)) ?? prev);
    // A read is implied by opening, not a write the person made: the toast says it, silently (Article XX).
    toast({
      tone: 'error',
      title: unsaved.length === 1 ? 'Couldn’t mark it read' : `Couldn’t mark ${unsaved.length} notifications read`,
      body: 'They show as unread again. Try again.',
      code: 'CH-1004',
    });
  };

  /** Marks items read where the coach cleared them (a swipe, a stack's ×): the feed restacks at once, the server follows. */
  const clearItems = (list: UnifiedNotificationItem[]) => {
    const unreadOnes = list.filter(isUnread);
    if (!unreadOnes.length) return;
    chTrail('bell clear', { count: unreadOnes.length });
    const keys = new Set(unreadOnes.map(notificationKey));
    setItems((prev) => (prev ? markLocallyRead(prev, keys, new Date().toISOString()) : prev));
    // The server follows once the stacks below have slid into place: its answer refreshes the page under the drop and
    // the badge's count, and each was a long frame in the middle of the slide (WebKit, production build, 2026-10-16).
    window.setTimeout(() => void writeRead(unreadOnes), chSpringCurve('smooth').ms + 80);
  };
  const markAllNow = async () => {
    const before = items;
    const at = new Date().toISOString();
    setItems((prev) => prev?.map((i) => ({ ...i, read_at: i.read_at ?? at })) ?? prev);
    const r = await markAll.run();
    if (r.success) api.refetchCount();
    else setItems(before);
  };

  const golfUser = useGolfUserOptional();
  const activeTeamId = golfUser?.teamId ?? null;
  const switchable = useMemo(() => (golfUser ? (teamSwitchFor(golfUser)?.choices.map((c) => c.id) ?? []) : []), [golfUser]);
  const activeTeamName = golfUser?.coachTeams?.find((t) => t.id === activeTeamId)?.name ?? golfUser?.teamName ?? 'this team';
  const switchFailed = (teamName: string, body: string) => {
    haptic('error');
    toast({ tone: 'error', title: `Couldn’t switch to ${teamName}`, body, code: 'CH-1003' });
  };

  /**
   * Opens another team's item on its own team (coach audit 13 Nov 2026, §2: Guilford's Messages opened on Demo
   * University's conversation with nothing in it). The switch writes the active-team cookie and revalidates the dashboard,
   * so the pushed screen renders for that team; the toast says where the coach now is. A refusal says why and opens
   * nothing (CH-1003, the switcher's own failure).
   */
  const openOnTeam = async (url: string, team: { id: string; name: string }) => {
    const res = await setActiveTeam(team.id).catch((err: unknown) => {
      chReport(err, { surface: 'shell.bell', action: 'switchTeam', severity: 'medium', extra: { teamId: team.id } });
      return null;
    });
    if (!res?.success) {
      switchFailed(team.name, (res && TEAM_SWITCH_REFUSED[res.reason]) || `You’re still on ${activeTeamName}. Try again.`);
      return;
    }
    toast({ title: `Switched to ${team.name}` });
    armRelink(url);
    pushOnce(url);
  };

  const openItem = (item: UnifiedNotificationItem) => {
    const plan = bellOpenPlan(item, activeTeamId, switchable);
    if (plan.kind === 'refused') {
      // Left unread and the panel stays: nothing was opened.
      switchFailed(plan.team.name, TEAM_SWITCH_REFUSED['switching-not-permitted'] ?? 'You can’t switch teams here.');
      return;
    }
    chTrail('bell open notification', { category: item.category });
    if (isUnread(item)) {
      const at = new Date().toISOString();
      setItems((prev) => prev?.map((i) => (i.id === item.id && i.source === item.source ? { ...i, read_at: at } : i)) ?? prev);
      void writeRead([item]);
    }
    close(false);
    // Stored links are only followed inside GolfHelm: a notification can never send someone off-site. One to the screen
    // already open, naming another item, mounts that screen again so the item opens (relink.ts).
    if (isSafeInternalPath(item.action_url)) {
      if (plan.kind === 'switch') void openOnTeam(item.action_url, plan.team);
      else {
        armRelink(item.action_url);
        pushOnce(item.action_url);
      }
    }
  };

  const unread = api.unread;
  // The count is the badge's. While the list hasn't loaded the panel can't show what it counts, so its head says nothing
  // of it and offers no Mark all read (the button keeps its badge).
  const listFailed = failed && !items?.length;
  const shownUnread = listFailed ? 0 : unread;
  // The badge counts every unread row; the list holds the newest FEED_LIMIT. Past that page, unread rows are counted but not
  // reachable one by one, so the panel says so (Mark all read clears them).
  const olderUnread = !listFailed && items && items.length >= FEED_LIMIT ? Math.max(0, unread - countUnread(items)) : 0;
  const olderNote =
    olderUnread > 0 ? (
      <div className="ch-bellp__day" data-ch-code="CH-1307">
        {olderUnread} older unread {olderUnread === 1 ? 'isn’t' : 'aren’t'} listed here. Mark all read clears {olderUnread === 1 ? 'it' : 'them'}.
      </div>
    ) : null;
  // The bell renders on every section switch and strip open (it reads the switcher), so what it derives from the list
  // is kept between renders (overnight jank pass, 2026-10-15: rebuilding it was most of a switch's main thread).
  const cats = useMemo(() => {
    const counts = countByCategory(items ?? []);
    return NOTIFICATION_CATEGORY_IDS.filter((c) => counts[c] > 0);
  }, [items]);
  const groups = useMemo(() => groupByDayBucket((items ?? []).filter((i) => itemMatchesFilter(i, filter))), [items, filter]);

  const filterMenu = cats.length > 1 && (
    <Menu
      label="Show notifications"
      items={[
        { label: 'All', checked: filter === 'all', onSelect: () => setFilter('all') },
        ...cats.map((c) => ({ label: CATEGORY[c].label, icon: CATEGORY[c].icon, checked: filter === c, onSelect: () => setFilter(c) })),
      ]}
      trigger={(p) => (
        <button data-ctl="CTL-P001-006" type="button" className="ch-btn ch-btn--ghost ch-btn--sm ch-bellp__filter" aria-label={`Show ${filter === 'all' ? 'all' : CATEGORY[filter].label}`} {...p}>
          {filter === 'all' ? 'All' : CATEGORY[filter].label}
          <Icon icon={ChevronDown} size={13} />
        </button>
      )}
    />
  );
  const markAllButton = (
    <Button data-ctl="CTL-P001-007"
      size="sm"
      variant="ghost"
      disabled={unread === 0 || markAll.pending}
      onClick={() => void markAllNow()}
    >
      Mark all read
    </Button>
  );
  // The desktop popover's list: built only when the popover is open, never on the phone (its drop draws BellStacks).
  const body = () => (
    <div className="ch-bellp__body" ref={listRef}>
      <BellHeldRow />
      {listFailed ? (
        <InlineNotice code="CH-1201" title="Notifications didn’t load" body="Try again." onRetry={() => setAttempt((x) => x + 1)} />
      ) : items === null ? (
        <div role="status" className="ch-bellp__skel" aria-busy="true" aria-label="Loading notifications" data-ch-code="CH-1401">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="ch-bellp__skelrow">
              <Skeleton width={32} height={32} radius={9} />
              <span>
                <Skeleton width="70%" height={12} />
                <Skeleton width="45%" height={10} />
              </span>
            </div>
          ))}
        </div>
      ) : groups.length === 0 ? (
        // The shared section empty (states audit, 2026-10-08): a flush line at the rows' inset, not a centred block.
        <EmptyState
          compact
          icon={BellOff}
          code={filter === 'all' ? 'CH-1302' : 'CH-1303'}
          title={filter === 'all' ? 'You’re all caught up' : 'Nothing of this kind'}
          body={filter === 'all' ? 'Messages, events, reminders and CoachHelm updates show up here.' : 'Clear the filter to see everything.'}
          action={
            filter !== 'all' && (
              <Button data-ctl="CTL-P001-008" size="sm" variant="secondary" onClick={() => setFilter('all')}>
                Show all
              </Button>
            )
          }
        />
      ) : (
        groups.map((g) => (
          <section key={g.bucket} aria-label={DAY_BUCKET_LABEL[g.bucket]}>
            <div className="ch-bellp__day">{DAY_BUCKET_LABEL[g.bucket]}</div>
            {/* B7: a new notification opens in; one that goes closes up under the rest. */}
            <ListPresence>
              {g.items.map((item) => {
                const cat = CATEGORY[item.category] ?? CATEGORY.messages;
                const unreadRow = isUnread(item);
                const other = otherTeamOf(item, activeTeamId);
                return (
                  <PresenceRow data-ctl="CTL-P001-009" as="button" key={`${item.source}:${item.id}`} type="button" className={'ch-bellp__row' + (unreadRow ? ' is-unread' : '')} onClick={() => openItem(item)}>
                    <span className="ch-bellp__ic">
                      <Icon icon={cat.icon} size={15} />
                    </span>
                    <span className="ch-bellp__main">
                      <span className="ch-bellp__top">
                        <b>
                          {unreadRow && <span className="ch-sr-only">Unread: </span>}
                          {item.title}
                        </b>
                        <time className="ch-num" dateTime={item.created_at}>
                          {ago(item.created_at)}
                        </time>
                      </span>
                      {other && <span className="ch-bellp__team">{other.name}</span>}
                      {item.body && <span className="ch-bellp__txt">{item.body}</span>}
                    </span>
                    <span className="ch-bellp__dot" aria-hidden />
                  </PresenceRow>
                );
              })}
            </ListPresence>
          </section>
        ))
      )}
      {olderNote}
    </div>
  );

  return (
    <>
      <button data-ctl="CTL-P001-010"
        ref={btn}
        type="button"
        className="ch-btn ch-btn--ghost ch-iconbtn ch-bell"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        aria-controls={id}
        onPointerDown={() => {
          if (open) return;
          setRested(false);
          setPrimed(true);
          window.clearTimeout(unprime.current);
          // Cleared when the bell opens.
          unprime.current = window.setTimeout(() => {
            if (openRef.current) return;
            setPrimed(false);
            setRested(true);
          }, 1500);
        }}
        onClick={() => {
          // CH-1705: the bell opens silently (opening is not an outcome); CH-1612: on the phone its sheet rises over a scrim; CH-1805: it is a dialog.
          if (open) return close(false);
          chTrail('bell open');
          sw?.setOpen(false);
          window.clearTimeout(unprime.current);
          setRested(false);
          setOpen(true);
        }}
      >
        <Icon icon={BellIcon} size={16} />
        {unread > 0 && (
          <span className="ch-bell__count ch-num" aria-hidden>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {hydrated &&
        createPortal(
          <>
            {/* The phone drop stays rendered, hidden and inert, so opening it only moves it: a first frame that has to
                render every card is the stutter it had (an 85ms frame at 4x CPU, 2026-10-12). It never leaves, so it sits
                outside AnimatePresence: that hands its children a new presence context each time the bell renders (every
                section switch), and the swipeable cards under it rendered again with it, each having Motion measure the
                arriving page (2026-10-15). */}
            {phone && (
              <m.div data-ctl="CTL-P001-011"
                key="veil"
                className="ch-bst-veil"
                data-ui="clubhouse"
                data-focus=""
                aria-hidden="true"
                data-open={open || undefined}
                // At rest with the drop: out of the render tree, so no layer stands for it on every phone page (F6).
                data-rest={(rested && !wanted) || undefined}
                // The veil pours down from under the bar, its feathered edge leading (a static mask on a layer taller than
                // the screen, moved by transform alone, so the compositor carries it), and draws back up as the drop goes.
                initial={false}
                animate={
                  reduced
                    ? { opacity: open ? 1 : 0, transform: 'translateY(0%)', visibility: 'visible', transition: chFade(mode), transitionEnd: { visibility: open ? 'visible' : 'hidden' } }
                    : moving
                      ? { transform: 'translateY(0%)', opacity: 1, visibility: 'visible', transition: REVEAL_IN }
                      : { transform: 'translateY(-100%)', opacity: 1, transition: RELEASE_OUT, transitionEnd: { visibility: 'hidden' } }
                }
                onClick={() => close()}
              />
            )}
            {phone && (
              <m.div
                key="sheet"
                ref={panel}
                id={id}
                role="dialog"
                aria-modal={open || undefined}
                aria-hidden={open ? undefined : true}
                inert={!open || undefined}
                aria-label="Notifications"
                // Read by the iOS swipe-back guard (NativeSwipeBackBridge): no edge swipe while the sheet is up.
                data-state={open ? 'open' : undefined}
                data-ch-code="CH-1811"
                tabIndex={-1}
                className="ch-bst"
                data-ui="clubhouse"
                data-focus=""
                // Portaled out of the Clubhouse root, so it carries the root's motion setting itself (the cards' CSS press
                // and the motion tokens read it).
                data-motion={reduced ? 'off' : undefined}
                data-rest={(rested && !wanted) || undefined}
                initial={false}
                variants={sheetMotion}
                animate={moving ? 'shown' : 'gone'}
                // A move away that a reopen cut short also lands here: the drop rests only if it is still closed.
                onAnimationComplete={(done) => {
                  if (done === 'gone' && !wantedRef.current) setRested(true);
                }}
              >
                {/* No OverlayScrollLock: freezing the body re-lays out the whole page in the drop's first frame (and again as
                    it closes), the stutter. The drop covers the screen and takes the touches (touch-action in shell.css),
                    and its list contains its own scroll, so the page under it cannot move anyway. */}
                <BellSheet
                  open={open}
                  items={items}
                  failed={listFailed}
                  olderUnread={olderUnread}
                  activeTeamId={activeTeamId}
                  markAllPending={markAll.pending}
                  onRetry={() => setAttempt((x) => x + 1)}
                  onMarkAll={() => void markAllNow()}
                  onOpen={openItem}
                  onClear={clearItems}
                />
                <div data-ctl="CTL-P001-015" className="ch-bst__drag" aria-hidden="true" onPointerDown={drag.onPointerDown}>
                  <span className="ch-grab" />
                </div>
              </m.div>
            )}
            <AnimatePresence>
              {open && glassDesk && (
                <m.div
                  key="glass"
                  className="ch-gl-bellroot"
                  data-ui="clubhouse"
                  data-motion={reduced ? 'off' : undefined}
                  initial={false}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: reduced ? chFade(mode) : { duration: CH_DUR.quick, ease: CH_EASE_OUT } }}
                >
                  <div data-ctl="CTL-P001-088" className="ch-gl-scrim" aria-hidden="true" onClick={() => close()} />
                  {bellAt && (
                    <button data-ctl="CTL-P001-089"
                      type="button"
                      className="ch-gl-bellkey"
                      style={{ left: bellAt.left, top: bellAt.top, width: bellAt.width, height: bellAt.height }}
                      aria-label="Close notifications"
                      aria-controls={id}
                      aria-expanded
                      onClick={() => close()}
                    >
                      <Icon icon={BellIcon} size={16} />
                      {unread > 0 && (
                        <span className="ch-bell__count ch-num" aria-hidden>
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </button>
                  )}
                  <div
                    ref={panel}
                    id={id}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Notifications"
                    tabIndex={-1}
                    className="ch-gl-panel ch-gl-bell"
                    style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, width: GLASS_W }}
                  >
                    <BellSheet
                      glass
                      open={open}
                      items={items}
                      failed={listFailed}
                      olderUnread={olderUnread}
                      activeTeamId={activeTeamId}
                      markAllPending={markAll.pending}
                      onRetry={() => setAttempt((x) => x + 1)}
                      onMarkAll={() => void markAllNow()}
                      onOpen={openItem}
                      onClear={clearItems}
                    />
                  </div>
                </m.div>
              )}
              {open && !phone && !glassDesk && (
                <m.div
                  key="popover"
                  ref={panel}
                  id={id}
                  role="dialog"
                  aria-label="Notifications"
                  tabIndex={-1}
                  className="ch-bellp ch-popover"
                  data-ui="clubhouse"
                  style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, width: W, transformOrigin: 'top right' }}
                  {...chMenuMotion(reduced)}
                >
                  <div className="ch-bellp__head">
                    <b>
                      Notifications
                      {shownUnread > 0 && <span className="ch-num"> · {shownUnread} unread</span>}
                    </b>
                    {filterMenu}
                    {!listFailed && markAllButton}
                  </div>
                  {body()}
                </m.div>
              )}
            </AnimatePresence>
          </>,
          document.querySelector('.ch-root') ?? document.body,
        )}
    </>
  );
}
