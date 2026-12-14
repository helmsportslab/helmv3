'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CH_PHONE_QUERY } from '@/clubhouse/lib/phone-query';
import { CH_SWIPE } from '../lib/motion';
import { haptic } from '../lib/haptics';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import type { ChShellData } from '../data/shell';
import { menuItems, menuRows, menuTiles, menuUpNext, menuWaiting, type MenuRow, type MenuTile, type MenuUpNext } from './menu-data';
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
  model: ChSectionMenuModel | null;
}

const Ctx = createContext<ChSectionMenu>({ enabled: false, role: 'coach', pathname: '', open: false, setOpen: () => {}, toggle: () => {}, model: null });

export function useSectionMenu(): ChSectionMenu {
  return useContext(Ctx);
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

export function SectionMenuProvider({ role, shell, pathname, children }: { role: ChRole; shell: ChShellData; pathname: string; children: ReactNode }) {
  // The menu is the phone's section switcher (owner, 13 Dec 2026: no flag); the CSS draws it below 820px only.
  const enabled = true;
  const [open, setOpenState] = useState(false);
  const setOpen = useCallback((next: boolean) => setOpenState(enabled && next), [enabled]);
  const toggle = useCallback(() => setOpenState((o) => enabled && !o), [enabled]);
  useEffect(() => setOpenState(false), [pathname]);
  const badges = useNotificationBadges();
  const items = useMemo(() => menuItems(phoneSectionsFor(role)), [role]);
  const model = useMemo<ChSectionMenuModel | null>(() => {
    if (!enabled) return null;
    // The clock is read per open (and per change to what the menu shows), not per frame; the countdown keeps its own.
    const now = new Date();
    const extra = shell.sectionMenu?.extra ?? {};
    const tiles = menuTiles(role, items, shell, badges, extra, now);
    const rows = menuRows(role, items, shell, badges, extra);
    return { upNext: menuUpNext(role, extra, now, shell.timezone), tiles, rows: rows.visible, folded: rows.folded, items, waiting: menuWaiting(tiles, rows) };
  }, [enabled, role, items, shell, badges, open]); // eslint-disable-line react-hooks/exhaustive-deps -- `open` refreshes the clock
  const value = useMemo(() => ({ enabled, role, pathname, open: enabled && open, setOpen, toggle, model }), [enabled, role, pathname, open, setOpen, toggle, model]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
