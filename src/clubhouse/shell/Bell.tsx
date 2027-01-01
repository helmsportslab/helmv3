'use client';

import { usePushOnce } from '../lib/nav-once';
import { deliverAfterLeaving } from '../lib/leave-write';
import { onShotEntryPage } from '../lib/shot-entry-page';
import { AnimatePresence, m } from 'motion/react';
import { Bell as BellIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { isSafeInternalPath } from '@/lib/utils/safe-redirect';
import { getUnifiedNotifications, markAllNotificationsRead, markNotificationRead } from '@/app/golf/actions/unified-notifications';
import { setActiveTeam } from '@/app/golf/actions/team-switcher';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import { isUnread, mergeAndSortNotifications, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Icon } from '../ui/Icon';
import { haptic } from '../lib/haptics';
import { chLiveY, takeSheetFling, useSheetDrag } from '../lib/sheet-drag';
import { useAfterPaint } from '../lib/use-painted';
import { CH_DUR, CH_EASE_IOS, CH_EASE_OUT, CH_EASE_SHEET, chFade, chSpring, chSpringCurve } from '../lib/motion';
import { chAfterArrival, chStayTo } from '../lib/nav-motion';
import { useChMotionMode, useChReducedMotion } from '../lib/reduced-motion';
import { useChPhone } from '../lib/use-phone';
import { useSectionSwitch } from './section-switch';
import { BellPane } from './BellPane';
import { useGlassBlur } from './glass-blur';
import { ago, markLocallyRead, notificationKey } from './notification-stacks';
import { armRelink } from './relink';
import { badgeCounts, readOlder } from './bell-older';
import type { OlderShown } from './BellBriefing';
import { bellOpenPlan } from './notification-team';
import { TEAM_SWITCH_REFUSED, teamSwitchFor, useSwitchingMark } from './team-switch';
import { chReport, chTrail } from '../lib/track';
import { useAction, type ServerResult } from '../lib/use-action';
import { useToast } from '../ui/Toast';
import { Tooltip } from '../ui/Tooltip';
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
  /** New chat messages: the Messages tab counts them, not this badge, but the feed lists them. */
  chats?: number;
  /** The feed's newest page, or the rows before a time. */
  load: (before?: string) => Promise<ServerResult<{ items: UnifiedNotificationItem[]; unreadCount?: number }>>;
  markRead: (item: UnifiedNotificationItem) => Promise<unknown>;
  /** Marks every unread one read, up to the newest one named (a feed time, in the server's words). */
  markAll: (upTo?: string) => Promise<ServerResult<unknown>>;
  refetchCount: () => void | Promise<void>;
}

const FEED_LIMIT = 30;
/** A page of the walk back for older unread: the most the feed's read gives. */
const OLDER_LIMIT = 100;
/** The feed's rows as the server counts them: a chat's line stands for several. */
const rowsOf = (items: readonly UnifiedNotificationItem[]) => items.reduce((n, i) => n + (i.joined?.rows ?? 1), 0);

/** What one Mark all read cleared: the rows, how many the badge counted, and the newest of them. */
interface Cleared {
  keys: ReadonlySet<string>;
  count: number;
  upTo: string | undefined;
}
/** When a held row reads as read: the server's own time replaces it once it is written. */
const CLEARED_AT = new Date(0).toISOString();
/** The feed's newest time, in the server's own words. */
const newestOf = (items: readonly UnifiedNotificationItem[]) => items.reduce<string | undefined>((top, i) => (top === undefined || Date.parse(i.created_at) > Date.parse(top) ? i.created_at : top), undefined);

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

/** Older unread not asked for yet. */
const OLDER_IDLE: OlderShown = { state: 'idle', at: null };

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
      chats: badges.messages,
      load: (before?: string) => getUnifiedNotifications(before ? { limit: OLDER_LIMIT, before, details: true } : { limit: FEED_LIMIT, details: true }),
      markRead: (item: UnifiedNotificationItem) =>
        markNotificationRead(item.id, item.source).then((r) => {
          refetch();
          // The action answers { success: false } rather than throwing; the bell needs the answer to put the row back.
          return r;
        }),
      markAll: (upTo?: string) => markAllNotificationsRead(upTo),
      refetchCount: refetch,
    }),
    [badges.notificationsUnread, badges.calendarNotifications, badges.messages, refetch],
  );
}


export { ago };

/** The glass Bell's panel width (top bar SPEC, part D). */
const GLASS_W = 420;

/**
 * The desktop glass Bell (top bar part D). The Bell opens a 420px glass panel
 * whose top right sits under it, over the blurred, dimmed and inert app; the panel holds the phone's one-at-a-time
 * sheet (BellSheet: Focus and All, today's queue, no new kinds) with the desktop's keys. A glass copy of the Bell, with
 * its badge, stays sharp above the blur and closes it. The phone's bell is unchanged.
 */
export function Bell() {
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
  const glassDesk = !phone;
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
  const [attempt, setAttempt] = useState(0);
  // Try again is reading: its button says so until the feed answers.
  const [retrying, setRetrying] = useState(false);
  const load = api.load;
  // Unread behind the listed page, as the last read found it. Zero until this open's own read answers: before that, what the
  // badge counts and the list lacks may be newer, not older.
  const [older, setOlder] = useState(0);
  const [fresh, setFresh] = useState(false);
  // One read of this open has answered. A later one, as the badge moves, leaves what is older named meanwhile.
  const [answered, setAnswered] = useState(false);
  // CH-1307: older unread brought into the list on ask, for this open. They stay through a refresh, which answers with the
  // newest page alone (the badge's count changing reads the feed again), and the next open starts from the feed's own page.
  const [olderShown, setOlderShown] = useState<OlderShown>(OLDER_IDLE);
  const olderKeys = useRef<ReadonlySet<string>>(new Set());
  const olderFrom = useRef<string | undefined>(undefined);
  const olderRun = useRef(0);
  const itemsNow = useRef(items);
  itemsNow.current = items;
  const unreadNow = useRef(api.unread);
  unreadNow.current = api.unread;

  const close = useCallback((focus = true) => {
    setOpen(false);
    setPrimed(false);
    if (!focus) return;
    // The glass Bell's app is inert until this close's effects run (glass-blur.ts lifts it in a passive effect, which a
    // busy main thread can flush after the next frame): focus goes back to the Bell on the first frame it is not inert,
    // trying each frame for about half a second so a slow close never leaves focus on the body.
    let tries = 30;
    const back = () => {
      const b = btn.current;
      if (!b) return;
      if (b.closest('[inert]') && tries-- > 0) {
        requestAnimationFrame(back);
        return;
      }
      b.focus({ preventScroll: true });
    };
    back();
    // A focus the panel queued as it opened (the card's headline, a frame after it shows) can land after an Esc in that
    // first frame: a frame on, focus that sits in the closing panel, or nowhere, comes back to the Bell.
    requestAnimationFrame(() => {
      const a = document.activeElement;
      if (!a || a === document.body || panel.current?.contains(a)) back();
    });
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
    // Closed: a walk still reading has no list to answer to.
    if (!wanted) {
      olderRun.current++;
      return;
    }
    olderFrom.current = undefined;
    setOlderShown(OLDER_IDLE);
    setAnswered(false);
    const was = olderKeys.current;
    if (!was.size) return;
    olderKeys.current = new Set();
    setItems((prev) => prev?.filter((i) => !was.has(notificationKey(i))) ?? prev);
  }, [wanted]);

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    setFresh(false);
    load()
      .then((r) => {
        if (!live) return;
        setRetrying(false);
        if (r && (r.success || r.ok) && r.data) {
          const page = r.data.items;
          const onPage = new Set(page.map(notificationKey));
          const withOlder = (prev: UnifiedNotificationItem[] | null) => {
            const more = prev?.filter((i) => olderKeys.current.has(notificationKey(i)) && !onPage.has(notificationKey(i))) ?? [];
            return more.length ? mergeAndSortNotifications(page, more) : page;
          };
          // The same feed again keeps the same list, so a refresh that lands mid-drop re-renders nothing.
          // Read is compared as read, not by its time: a card cleared here carries this device's time until the server's
          // arrives, and re-rendering the whole feed for that was a long frame after every clear (WebKit, 2026-10-16).
          const same = (prev: UnifiedNotificationItem[] | null, next: UnifiedNotificationItem[]) =>
            !!prev && prev.length === next.length && prev.every((i, k) => i.id === next[k]!.id && i.source === next[k]!.source && !i.read_at === !next[k]!.read_at && i.title === next[k]!.title);
          setItems((prev) => {
            const next = withOlder(prev);
            return same(prev, next) ? prev : next;
          });
          setFailed(false);
          const listed = withOlder(itemsNow.current).filter((i) => badgeCounts(i)).length;
          // The feed's own count was read with its rows. Without one the badge stands in, and only behind a full page: it can
          // trail a short list.
          const total = r.data.unreadCount ?? (rowsOf(page) >= FEED_LIMIT ? unreadNow.current : 0);
          setOlder(Math.max(0, total - listed));
          setAnswered(true);
          setFresh(true);
        } else {
          setFailed(true);
          chReport(new Error(r?.error || 'notifications read failed'), { surface: 'shell.bell', action: 'load', severity: 'low' });
        }
      })
      .catch((err: unknown) => {
        if (!live) return;
        setRetrying(false);
        setFailed(true);
        chReport(err, { surface: 'shell.bell', action: 'load' });
      });
    return () => {
      live = false;
    };
  }, [wanted, load, attempt]);

  useLayoutEffect(() => {
    if (!open || !glassDesk || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      // Its top right under the Bell (the prototype: right 80, top 64, under a Bell at 1314 to 1354, 16 to 56).
      setPos({ left: Math.max(8, Math.min(r.right + 6, window.innerWidth - 8) - GLASS_W), top: r.bottom + 8 });
      setBellAt({ left: r.left, top: r.top, width: r.width, height: r.height });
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
      // The filter menu and a notice portal outside the panel; a pick in one isn't an outside click. Undo on "All
      // notifications marked read" put them back and shut the bell on them.
      if (t instanceof Element && t.closest('.ch-menu, .ch-toasts')) return;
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
        // A card's More view is a dialog over the panel: Tab cycles inside it alone, never to the hidden card or the
        // view switch behind it.
        const scope = panel.current.querySelector<HTMLElement>('.ch-bf-x__panel') ?? panel.current;
        const all = [...scope.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')].filter((el) => el.tabIndex >= 0 && !el.closest('[inert], [aria-hidden="true"]'));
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
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    // The phone's drop takes focus once it is moving (below): until then it is still hidden, and focus would not land.
    const frame = phone ? 0 : requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close, phone, glassDesk]);
  // The phone's drop is shown a painted frame after it opens (`moving`, lib/use-painted.ts); focus goes in once it is.
  // Only if it is not in already: the card's headline (BellFocus) or a control the person reached first keeps it, so this
  // late frame never pulls focus back out to the sheet itself.
  useEffect(() => {
    if (!phone || !open || !moving) return;
    const frame = requestAnimationFrame(() => {
      const p = panel.current;
      if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [phone, open, moving]);

  const toast = useToast();
  /**
   * Mark all read, held behind its Undo: these read as read on screen at once, whatever the feed answers meanwhile, and
   * the write goes when Undo stops being offered. Undo is the write never sent, so it puts every unread mark back.
   */
  const [cleared, setCleared] = useState<Cleared | null>(null);
  const clearing = useRef<(() => void) | null>(null);
  const flushCleared = useCallback(() => clearing.current?.(), []);
  const markAll = useAction(
    'shell.markAllRead',
    async (c: Cleared) => {
      const r = await api.markAll(c.upTo);
      if (r.success || r.ok) {
        setItems((prev) => (prev ? markLocallyRead(prev, c.keys, new Date().toISOString()) : prev));
        // The badge's count comes down before the hold lifts, so it never flashes back up between the two.
        await api.refetchCount();
      }
      return r;
    },
    // The toast said it as it was cleared; only a write that fails has more to say.
    { done: '', failed: 'Couldn’t mark your notifications read', code: 'CH-1001' },
    (result, copy) => (result.success ? { ...copy, quiet: true } : copy),
  );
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
      body: unsaved.length === 1 ? 'It shows as unread again. Try again.' : 'They show as unread again. Try again.',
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
  const golfUser = useGolfUserOptional();
  const activeTeamId = golfUser?.teamId ?? null;
  const markAllNow = () => {
    if (!items) return;
    flushCleared();
    // Older ones still being read in are cleared with the rest: landing after, they would show as unread.
    if (olderShown.state === 'loading') {
      olderRun.current++;
      setOlderShown((o) => ({ state: 'idle', at: o.at }));
    }
    const mine: Cleared = { keys: new Set(items.filter(isUnread).map(notificationKey)), count: api.unread, upTo: newestOf(items) };
    const run = () => {
      clearing.current = null;
      void markAll.run(mine).finally(() => setCleared((c) => (c === mine ? null : c)));
    };
    clearing.current = run;
    setCleared(mine);
    toast({
      title: 'All notifications marked read',
      replace: 'bell-mark-all',
      action: {
        label: 'Undo',
        run: () => {
          if (clearing.current !== run) return;
          clearing.current = null;
          setCleared(null);
          haptic('select');
        },
      },
      onExpire: () => {
        if (clearing.current === run) flushCleared();
      },
    });
  };
  // Leaving the page writes it, and so does a team switch, which takes the toast (and its Undo) away without a word.
  useEffect(() => {
    const leave = () => {
      // Shot entry's own requests on close are held as they are, and this would change them too.
      if (clearing.current && !onShotEntryPage()) deliverAfterLeaving();
      flushCleared();
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      flushCleared();
    };
  }, [flushCleared, activeTeamId]);
  /** The feed as the panel shows it. */
  const shown = useMemo(() => (items && cleared ? markLocallyRead(items, cleared.keys, CLEARED_AT) : items), [items, cleared]);

  const switchable = useMemo(() => (golfUser ? (teamSwitchFor(golfUser)?.choices.map((c) => c.id) ?? []) : []), [golfUser]);
  const activeTeamName = golfUser?.coachTeams?.find((t) => t.id === activeTeamId)?.name ?? golfUser?.teamName ?? 'this team';
  const switchFailed = (teamName: string, body: string) => {
    haptic('error');
    toast({ tone: 'error', title: `Couldn’t switch to ${teamName}`, body, code: 'CH-1003' });
  };

  const [switchingTeam, setSwitching] = useState(false);
  const [arriving, startArriving] = useTransition();
  useSwitchingMark(switchingTeam || arriving);
  /** The team a notice is switching to. Said once it has landed: a team change clears every notice raised before it. */
  const landing = useRef<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!landing.current || landing.current.id !== activeTeamId) return;
    const { name } = landing.current;
    landing.current = null;
    toast({ title: `Switched to ${name}` });
  }, [activeTeamId, toast]);
  /**
   * Opens another team's item on its own team (coach audit 13 Nov 2026, §2: Guilford's Messages opened on Demo
   * University's conversation with nothing in it). The switch writes the active-team cookie and revalidates the dashboard,
   * so the pushed screen renders for that team; the toast says where the coach now is. A refusal says why and opens
   * nothing (CH-1003, the switcher's own failure).
   */
  const openOnTeam = async (url: string, team: { id: string; name: string }) => {
    // From the tap to the new team's page, as the team switcher does: the bell has closed, so without it nothing answers.
    setSwitching(true);
    landing.current = team;
    const res = await setActiveTeam(team.id).catch((err: unknown) => {
      chReport(err, { surface: 'shell.bell', action: 'switchTeam', severity: 'medium', extra: { teamId: team.id } });
      return null;
    });
    setSwitching(false);
    if (!res?.success) {
      landing.current = null;
      switchFailed(team.name, (res && TEAM_SWITCH_REFUSED[res.reason]) || `You’re still on ${activeTeamName}. Try again.`);
      return;
    }
    // The page swaps, never slides: a slide draws a copy of the old team's page, which came back whole under the new one's.
    startArriving(() =>
      chStayTo(() => {
        armRelink(url);
        pushOnce(url);
      }),
    );
  };

  const openItem = (item: UnifiedNotificationItem) => {
    const plan = bellOpenPlan(item, activeTeamId, switchable);
    if (plan.kind === 'refused') {
      // Left unread and the panel stays: nothing was opened.
      switchFailed(plan.team.name, TEAM_SWITCH_REFUSED['switching-not-permitted'] ?? 'You can’t switch teams here.');
      return;
    }
    chTrail('bell open notification', { category: item.category });
    // One Mark all read still holds behind its Undo is written on its own, so an Undo later leaves it read.
    if (isUnread(item) || cleared?.keys.has(notificationKey(item))) {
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

  const unread = cleared ? Math.max(0, api.unread - cleared.count) : api.unread;
  // The count is the badge's. While the list hasn't loaded the panel can't show what it counts, so its head says nothing
  // of it and offers no Mark all read (the button keeps its badge).
  const listFailed = failed && !items?.length;
  // An older list stays when its refresh fails, and says it may be behind.
  const listStale = failed && !!items?.length;
  const retry = () => {
    setRetrying(true);
    setAttempt((x) => x + 1);
  };
  // The badge counts every unread row but new messages, which the Messages tab counts; the list holds the newest FEED_LIMIT.
  // Past that page the panel says how many more are unread, and shows them on ask.
  const missing = shown ? Math.max(0, unread - shown.filter((i) => badgeCounts(i)).length) : 0;
  const olderUnread = !listFailed && answered ? Math.min(older, missing) : 0;
  const behind = !fresh && missing > olderUnread;
  const showOlder = () => {
    if (!items || olderShown.state === 'loading') return;
    const run = ++olderRun.current;
    chTrail('bell show older', { count: olderUnread });
    setOlderShown((o) => ({ ...o, state: 'loading', retrying: o.state === 'failed' }));
    const read = async (before: string) => {
      // Closed, or everything marked read, since it was asked: read no further.
      if (run !== olderRun.current) throw new Error('older notifications read stopped');
      const r = await load(before);
      if (r && (r.success || r.ok) && r.data) return r.data.items;
      throw new Error(r?.error || 'older notifications read failed');
    };
    readOlder({ read, listed: items, want: olderUnread, from: olderFrom.current })
      .then(({ items: found, next }) => {
        if (run !== olderRun.current) return;
        olderFrom.current = next ?? undefined;
        const keys = new Set(found.map(notificationKey));
        olderKeys.current = new Set([...olderKeys.current, ...keys]);
        // A refresh that landed meanwhile may have brought one of them in.
        setItems((prev) => prev && mergeAndSortNotifications(prev, found.filter((f) => !prev.some((i) => notificationKey(i) === notificationKey(f)))));
        setOlder((n) => Math.max(0, n - found.length));
        setOlderShown((o) => ({ state: next ? 'idle' : 'end', at: found[0] ? notificationKey(found[0]) : o.at }));
      })
      .catch((err: unknown) => {
        if (run !== olderRun.current) return;
        setOlderShown((o) => ({ ...o, state: 'failed', retrying: false }));
        chReport(err, { surface: 'shell.bell', action: 'loadOlder', severity: 'low' });
      });
  };
  return (
    <>
      <Tooltip label="Notifications">
        <button data-ctl="CTL-P001-010"
          ref={btn}
          type="button"
          className="ch-btn ch-btn--ghost ch-iconbtn ch-bell"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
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
      </Tooltip>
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
                <BellPane
                  open={open}
                  items={shown}
                  failed={listFailed}
                  stale={listStale}
                  retrying={retrying}
                  expect={unread + (api.chats ?? 0)}
                  behind={behind}
                  olderUnread={olderUnread}
                  olderShown={olderShown}
                  onShowOlder={showOlder}
                  activeTeamId={activeTeamId}
                  markAllPending={markAll.pending}
                  onRetry={retry}
                  onMarkAll={markAllNow}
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
                    <BellPane
                      glass
                      open={open}
                      items={shown}
                      failed={listFailed}
                      stale={listStale}
                      retrying={retrying}
                      expect={unread + (api.chats ?? 0)}
                      behind={behind}
                      olderUnread={olderUnread}
                      olderShown={olderShown}
                      onShowOlder={showOlder}
                      activeTeamId={activeTeamId}
                      markAllPending={markAll.pending}
                      onRetry={retry}
                      onMarkAll={markAllNow}
                      onOpen={openItem}
                      onClear={clearItems}
                    />
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </>,
          document.querySelector('.ch-root') ?? document.body,
        )}
    </>
  );
}
