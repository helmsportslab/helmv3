'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ChShellData } from '../data/shell';
import { haptic } from '../lib/haptics';
import { phoneSectionFor, phoneSectionsFor, type ChNavItem, type ChRole } from './nav';

/**
 * What a phone section switch shares across the shell (owner, 13 Dec 2026: the section menu, docs/clubhouse/section-menu,
 * is the phone's one switcher; the strip is retired):
 *
 *   shown      the section just chosen (a tile or row in the menu) until its page arrives, else the address's, so the
 *              bar knows the switch from the tap, not after the network.
 *   switching  a section was chosen and its page hasn't arrived: the bar's buttons (the old section's) step back.
 *   arrived    a switch has just landed: the bar settles into the new page's layout with motion.
 *
 * `open` and `setOpen` are kept for the shell pieces that close anything open as they open (the bell) and mark the root;
 * nothing opens it since the strip went, so it stays false. The account sheet's state lives here too.
 */
export interface ChSectionSwitch {
  /** False outside the provider (the dev preview's bare pieces, tests). */
  enabled: boolean;
  sections: readonly ChNavItem[];
  /** The address's section. */
  current: ChNavItem | undefined;
  /** A section just chosen, else the address's. */
  shown: ChNavItem | undefined;
  /** A section was chosen and its page hasn't arrived: the bar's buttons (the old section's) step back until the new
   *  page brings its own (phone test 2026-10-13). */
  switching: boolean;
  /** A section switch has just landed (a moment after its page arrives): the bar can settle into the new page's layout
   *  with motion instead of jumping to it. */
  arrived: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** A section was chosen: it is shown now (with the selection tick when it is another one), and the caller navigates. */
  choose: (item: ChNavItem) => void;
  accountOpen: boolean;
  setAccountOpen: (open: boolean) => void;
}

const Ctx = createContext<ChSectionSwitch | null>(null);

export function useSectionSwitch(): ChSectionSwitch | null {
  return useContext(Ctx);
}

/** The phone's section switcher that is visible now (the top bar's menu button), for focus to return to. */
export function sectionTitle(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>('.ch-root .ch-menubtn'));
  return all.find((b) => b.offsetParent !== null) ?? all[0] ?? null;
}

export function SectionSwitchProvider({
  pathname,
  role,
  children,
}: {
  pathname: string;
  role: ChRole;
  /** Read by the shell's other providers; kept so the frame's call stays as it is. */
  shell?: ChShellData;
  children: ReactNode;
}) {
  const sections = useMemo(() => phoneSectionsFor(role), [role]);
  const path = pathname.replace(/\/$/, '') || '/';
  const current = phoneSectionFor(path, role);
  const [pending, setPending] = useState<ChNavItem | null>(null);
  const shown = pending ?? current;
  const switching = !!pending && pending.id !== current?.id;
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [arrived, setArrived] = useState(false);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const choose = useCallback((item: ChNavItem) => {
    if (shownRef.current?.id !== item.id) {
      haptic('select');
      setPending(item);
    }
    setOpen(false);
  }, []);

  // A new address settles on its own section.
  useEffect(() => {
    const switched = pendingRef.current !== null;
    setPending(null);
    setOpen(false);
    // Reached another way (Back, a link): nothing of a switch is left standing, even one cut short.
    if (!switched) {
      setArrived(false);
      return;
    }
    setArrived(true);
    const id = window.setTimeout(() => setArrived(false), 600);
    return () => window.clearTimeout(id);
  }, [pathname]);

  const value = useMemo<ChSectionSwitch>(
    () => ({ enabled: true, sections, current, shown, switching, arrived, open, setOpen, choose, accountOpen, setAccountOpen }),
    [sections, current, shown, switching, arrived, open, choose, accountOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
