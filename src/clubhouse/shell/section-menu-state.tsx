'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import { CH_PHONE_QUERY } from '@/clubhouse/lib/phone-query';
import { CH_SWIPE } from '../lib/motion';
import { haptic } from '../lib/haptics';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import type { ChShellData } from '../data/shell';
import { getSectionMenuExtra } from '../data/section-menu';
import { chReport } from '../lib/track';
import { useChClock } from '../lib/use-clock';
import { useHydrated } from '../lib/use-hydrated';
import { holdLastGood, menuItems, menuRows, menuTiles, menuUpNext, menuWaiting, type MenuExtra, type MenuRow, type MenuTile, type MenuUpNext } from './menu-data';
import { phoneSectionsFor, type ChNavItem, type ChRole } from './nav';

/**
 * The phone section menu's state (docs/clubhouse/section-menu), shared by the top bar's menu button and the panel: open
 * or shut, and what the menu shows (menu-data.ts), built once here so the button's dot and the panel agree. `enabled`
 * is false only outside the provider (the dev preview's bare pieces, tests): the menu is the phone's one section
 * switcher. The menu closes on any route change (SPEC 5).
 */
export interface ChSectionMenuModel {
  upNext: MenuUpNext;
  tiles: MenuTile[];
  rows: MenuRow[];
  folded: MenuRow[];
  items: Record<string, ChNavItem>;
  /** Something inside is badged or hot: the shut button carries a dot. */
  waiting: boolean;
}

export interface ChSectionMenu {
  enabled: boolean;
  /** The signed-in role and the address, for the panel's links and the sections it keeps warm. */
  role: ChRole;
  pathname: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  /** Start the menu's reads now if its copy is stale (the button's press-down, a beat before the open). */
  warm: () => void;
  model: ChSectionMenuModel | null;
  /** A page's own way back, drawn as the menu's first row (useSectionMenuBack); null on every page that registers none. */
  back: ChMenuBack | null;
  setBack: Dispatch<SetStateAction<ChMenuBack | null>>;
}

/** The menu's first row on a page that has a way back of its own: its words ("Back to Team") and what a tap does. */
export interface ChMenuBack {
  label: string;
  onBack: () => void;
}

const Ctx = createContext<ChSectionMenu>({ enabled: false, role: 'coach', pathname: '', open: false, setOpen: () => {}, toggle: () => {}, warm: () => {}, model: null, back: null, setBack: () => {} });

export function useSectionMenu(): ChSectionMenu {
  return useContext(Ctx);
}

/**
 * Put a page's way back at the top of the menu while the page is up (RD-010: the phone's Ask has the menu button where its back
 * arrow was, and its own address is the CoachHelm page's, so the CoachHelm tile cannot leave it). Cleared when the page unmounts.
 */
export function useSectionMenuBack(label: string, onBack: () => void): void {
  const { setBack } = useSectionMenu();
  const act = useRef(onBack);
  act.current = onBack;
  useEffect(() => {
    const entry: ChMenuBack = { label, onBack: () => act.current() };
    setBack(entry);
    return () => setBack((now) => (now === entry ? null : now));
  }, [label, setBack]);
}

/**
 * Pull the bar down to open the menu (OPEN-DECISIONS 3: the menu replaces the strip, and "pull the bar down" stays as
 * a second way in). Phone only; the left edge stays the back swipe's, and the bar's own buttons keep their taps. The
 * menu slides in from the left, so the pull is a trigger, not a follow: 40 px down, or a downward flick, opens it.
 */
export function useSectionMenuPull(bar: RefObject<HTMLElement | null>, on: boolean): void {
  const menu = useSectionMenu();
  const menuRef = useRef(menu);
  menuRef.current = menu;
  useEffect(() => {
    const el = bar.current;
    if (!el || !on || !menuRef.current.enabled) return;
    let d: { id: number; x: number; y: number; t: number } | null = null;
    const down = (e: PointerEvent) => {
      if (!window.matchMedia(CH_PHONE_QUERY).matches || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.clientX < CH_SWIPE.edge || menuRef.current.open) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('button, a, .ch-topbar__actions')) return;
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const up = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      const v = dy / Math.max(1, e.timeStamp - d.t);
      d = null;
      if (dy > Math.abs(dx) && (dy >= 40 || (dy >= 12 && v > 0.45))) {
        haptic('threshold'); // a pull passing its trigger (CH_HAPTICS)
        menuRef.current.setOpen(true);
      }
    };
    const cancel = () => {
      d = null;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [bar, on]);
}

/** The id the button's aria-controls names. */
export const SECTION_MENU_ID = 'ch-smenu';

/** How long the menu's reads stay good before an open asks again (the polled badges keep their own clock). */
export const SECTION_MENU_STALE_MS = 60_000;

/**
 * The menu's reads (data/section-menu.ts): never with the page. On a phone they start once the shell is idle, so the button's
 * dot and the first open already have them; an open (or the button's press-down) on a copy older than SECTION_MENU_STALE_MS
 * asks again, and the menu holds what it had meanwhile (SPEC 3.1: never a skeleton after the first open). Each field keeps
 * its last good value when a later read of it fails (`holdLastGood`). A fixture's `extra` (the preview) is drawn as given.
 */
function useMenuExtra(scope: string, fixed: MenuExtra | undefined, skip: boolean, open: boolean, load: () => Promise<MenuExtra | null>): { extra: MenuExtra; warm: () => void } {
  const [read, setRead] = useState<{ scope: string; extra: MenuExtra; at: number } | null>(null);
  const readRef = useRef(read);
  readRef.current = read;
  const inflight = useRef<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const off = skip || !!fixed;
  const warm = useCallback(() => {
    if (off || inflight.current === scope) return;
    const have = readRef.current;
    if (have && have.scope === scope && Date.now() - have.at < SECTION_MENU_STALE_MS) return;
    inflight.current = scope;
    const done = (next: MenuExtra | null) => {
      if (inflight.current === scope) inflight.current = null;
      // An answer for the team switched away from is dropped.
      if (scopeRef.current !== scope) return;
      setRead((prev) => {
        const mine = prev && prev.scope === scope ? prev.extra : undefined;
        // A failed answer is stale at once, so the next open asks again.
        return { scope, extra: holdLastGood(mine, next ?? {}, Date.now()), at: next ? Date.now() : 0 };
      });
    };
    loadRef.current().then(done, (err: unknown) => {
      chReport(err, { surface: 'sectionMenu', action: 'load menu reads', severity: 'low' });
      done(null);
    });
  }, [off, scope]);
  // Pre-warm on a phone, once the shell has painted and gone quiet; a team switch (a new scope) reads again.
  useEffect(() => {
    if (off || typeof window === 'undefined' || !window.matchMedia?.(CH_PHONE_QUERY).matches) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warm, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(id);
  }, [off, warm]);
  useEffect(() => {
    if (open) warm();
  }, [open, warm]);
  // A fixture with no `extra` reads nothing: it draws SPEC 3's fallbacks, never a read on its way.
  const extra = useMemo<MenuExtra>(() => fixed ?? (skip ? {} : read && read.scope === scope ? read.extra : { loading: true }), [fixed, skip, read, scope]);
  return { extra, warm };
}

export function SectionMenuProvider({
  role,
  shell,
  pathname,
  teamId = null,
  loadExtra = getSectionMenuExtra,
  children,
}: {
  role: ChRole;
  shell: ChShellData;
  pathname: string;
  /** The team the reads are for: switching teams reads again. */
  teamId?: string | null;
  /** The menu's reads; injected in tests. */
  loadExtra?: () => Promise<MenuExtra | null>;
  children: ReactNode;
}) {
  // The menu is the phone's section switcher (owner, 13 Dec 2026: no flag); the CSS draws it below 820px only.
  const enabled = true;
  const [open, setOpenState] = useState(false);
  const [back, setBack] = useState<ChMenuBack | null>(null);
  const setOpen = useCallback((next: boolean) => setOpenState(enabled && next), [enabled]);
  const toggle = useCallback(() => setOpenState((o) => enabled && !o), [enabled]);
  useEffect(() => setOpenState(false), [pathname]);
  const badges = useNotificationBadges();
  const clock = useChClock();
  const hydrated = useHydrated();
  const items = useMemo(() => menuItems(phoneSectionsFor(role)), [role]);
  const { extra, warm } = useMenuExtra(`${role}\u0000${teamId ?? ''}`, shell.sectionMenu?.extra, shell.fixture === true, open, loadExtra);
  const model = useMemo<ChSectionMenuModel | null>(() => {
    if (!enabled) return null;
    // The clock is read per open (and per change to what the menu shows), not per frame; the countdown keeps its own.
    const now = hydrated ? new Date() : null;
    const tiles = menuTiles(role, items, shell, badges, extra, now, clock);
    const rows = menuRows(role, items, shell, badges, extra);
    return { upNext: menuUpNext(role, extra, now, shell.timezone, clock), tiles, rows: rows.visible, folded: rows.folded, items, waiting: menuWaiting(tiles, rows) };
  }, [enabled, role, items, shell, badges, extra, open, clock, hydrated]); // eslint-disable-line react-hooks/exhaustive-deps -- `open` refreshes the clock
  const value = useMemo(() => ({ enabled, role, pathname, open: enabled && open, setOpen, toggle, warm, model, back, setBack }), [enabled, role, pathname, open, setOpen, toggle, warm, model, back]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
