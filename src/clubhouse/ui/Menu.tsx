'use client';

import { useBackCloses } from '../lib/back-closes';
import { chFocusQuietly } from '../lib/focus-quietly';
import { useChPhone } from '../lib/use-phone';
import { AnimatePresence, m } from 'motion/react';
import { Check, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CountPill } from './CountPill';
import { Icon } from './Icon';
import { haptic } from '../lib/haptics';
import { chMenuMotion } from '../lib/menu-motion';
import { useChReducedMotion } from '../lib/reduced-motion';
import { chTrail } from '../lib/track';

export type MenuItem =
  | {
      kind?: 'item';
      label: string;
      icon?: LucideIcon;
      onSelect?: () => void;
      href?: string;
      danger?: boolean;
      checked?: boolean;
      /**
       * The haptic a pick fires (the haptic map, `CH_HAPTICS`): a choice (a row with `checked`) ticks `select`; `warning` for a
       * remove that asks nothing first (P-5's Remove R3); any other pick is an ordinary tap and silent.
       */
      feel?: 'select' | 'warning';
      /** A second, quieter line under the label (the row grows to fit it). */
      caption?: string;
      /** A keyboard shortcut, right-aligned. */
      shortcut?: string;
      /** A small count at the row's end (CountPill): a team's unread messages. */
      count?: { shown: string; said: string };
      /** Shown but not pickable, dimmed; its caption says why. Absent elsewhere: every other menu is as it was. */
      disabled?: boolean;
    }
  | { kind: 'separator' };

const W = 232;

/**
 * Popover menu: fixed-positioned in a portal so it never clips inside a
 * scrolling canvas, flips up near the bottom edge, and closes on pick, Esc,
 * outside click or scroll. Full keyboard: arrows, Home/End, Enter, Esc
 * (focus returns to the trigger).
 */
export function Menu({
  trigger,
  items,
  align = 'end',
  keepFocus = false,
  label,
  width = W,
  open: controlledOpen,
  onOpenChange,
  className,
  head,
}: {
  trigger: (props: { ref: (el: HTMLButtonElement | null) => void; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu'; 'aria-controls': string | undefined }) => ReactNode;
  items: MenuItem[];
  align?: 'start' | 'end';
  /** On touch, don't move focus into the menu: a composer behind it keeps its keyboard (MOB-ASK-11). */
  keepFocus?: boolean;
  label: string;
  /** The list's width in pixels (232 by default). */
  width?: number;
  /** Controlled: the caller opens it (a long press) and hears when it closes. Left out, the trigger's click toggles it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** A screen's own class on the list: it is portaled out of the screen, so no ancestor of the screen's reaches it. */
  className?: string;
  /**
   * Drawn above the rows, outside the menu a screen reader hears (an identity card). It is a picture of what the rows are
   * about: put nothing pressable in it, since the keys move between the rows.
   */
  head?: ReactNode;
}) {
  const id = useId();
  const reduced = useChReducedMotion();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      setInnerOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number; origin: string } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  // With a head the popover holds it over the menu; without one the popover is the menu.
  const rows = useRef<HTMLDivElement | null>(null);

  // Focus handed back to the trigger is code's, not the person arriving on it: no tooltip for it (audit 2026-11-18).
  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus && btn.current) chFocusQuietly(btn.current);
  }, [setOpen]);
  // On the phone, Back (the browser's, the edge swipe) closes the menu before it leaves the page (audit 2026-11-18).
  const phone = useChPhone();
  const backEntry = useBackCloses(open && phone, () => close(false));

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const keyboard = document.body.classList.contains('keyboard-open')
        ? Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--keyboard-height')) || 0 : 0;
      const viewport = window.visualViewport;
      const bottom = Math.min(window.innerHeight - keyboard, viewport ? viewport.offsetTop + viewport.height : window.innerHeight);
      const h = list.current?.scrollHeight || list.current?.offsetHeight || 200;
      let left = align === 'end' ? r.right - width : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      const above = Math.max(0, Math.min(r.top, bottom - 8) - 14);
      const below = Math.max(0, bottom - Math.max(8, r.bottom) - 14);
      const up = h > below && above > below;
      const maxHeight = up ? above : below;
      const top = Math.max(8, Math.min(up ? r.top - Math.min(h, maxHeight) - 6 : r.bottom + 6, bottom - 8 - Math.min(h, maxHeight)));
      // B16: it grows out of its trigger, so from the corner nearest it: the bottom when it opened upward.
      setPos({ left, top, maxHeight, origin: `${up ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}` });
    };
    place();
    // Where the trigger stood when the list opened: only a scroll that moved it closes the list (F-0009).
    const anchor = btn.current?.getBoundingClientRect() ?? null;
    const onScroll = (e: Event) => {
      // Native fields may horizontally scroll their text on blur without moving the anchor.
      if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) return;
      if (list.current && e.target instanceof Node && list.current.contains(e.target)) return;
      // Any other scroll (a smooth scroll still settling, a tab strip, a list elsewhere) that left the trigger where it
      // was keeps the list open, placed again; it opened and shut in one frame on a first click (F-0009).
      const now = btn.current?.getBoundingClientRect();
      if (anchor && now && Math.abs(now.top - anchor.top) <= 1 && Math.abs(now.left - anchor.left) <= 1) {
        place();
        return;
      }
      chTrail('menu close: scroll');
      // A scroll that closes the list while focus is in it would drop focus to <body>: hand it back to the trigger.
      if (list.current?.contains(document.activeElement)) btn.current?.focus({ preventScroll: true });
      close(false);
    };
    const keyboardChanges = new MutationObserver(place);
    keyboardChanges.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    keyboardChanges.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    window.visualViewport?.addEventListener('resize', place);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      keyboardChanges.disconnect();
      window.visualViewport?.removeEventListener('resize', place);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open, align, width, close]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    // MENU-01 (S3.5): focus lands on the menu itself, never on an item, so a menu that opens on Delete can't start it on a
    // stray Enter; the arrows (or Home, End) step into the rows from there.
    const frame = requestAnimationFrame(() => (keepFocus && !window.matchMedia('(pointer: fine)').matches ? null : (rows.current ?? list.current))?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, close, keepFocus]);

  const onKey = (e: React.KeyboardEvent) =>
    menuKeyDown(e, list.current, {
      onEscape: () => close(),
      // The list is portaled to the end of the page, so Tab from it fell to <body> as it closed (audit A-27): put focus
      // back on the trigger first, and the key's own move carries on from there in the page's order.
      onTab: () => {
        btn.current?.focus({ preventScroll: true });
        close(false);
      },
    });

  const menu = { id, role: 'menu', 'aria-label': label, tabIndex: -1 } as const;
  const menuRows = <MenuItems items={items} onClose={close} replace={backEntry.replaces()} onFollow={backEntry.forget} run={backEntry.release} />;

  return (
    <>
      {trigger({
        ref: (el) => {
          btn.current = el;
        },
        onClick: () => setOpen(!open),
        'aria-expanded': open,
        'aria-haspopup': 'menu',
        // Only while the menu is there to point at: a closed menu is not mounted (PMAC-13).
        'aria-controls': open ? id : undefined,
      })}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <m.div
                ref={list}
                {...(head == null ? menu : {})}
                // A press on the head picks nothing, and must not take the focus (so the arrows and Escape) from the rows.
                onMouseDown={head == null ? undefined : (e) => {
                  if (!rows.current?.contains(e.target as Node)) e.preventDefault();
                }}
                className={className ? `ch-menu ch-popover ${className}` : 'ch-menu ch-popover'}
                data-ui="clubhouse"
                style={{ left: pos?.left ?? -9999, top: pos?.top, maxHeight: pos?.maxHeight, width, transformOrigin: pos?.origin }}
                {...chMenuMotion(reduced)}
                onKeyDown={onKey}
              >
                {head == null ? (
                  menuRows
                ) : (
                  <>
                    {head}
                    <div ref={rows} className="ch-menu__rows" {...menu}>
                      {menuRows}
                    </div>
                  </>
                )}
              </m.div>
            )}
          </AnimatePresence>,
          btn.current?.closest('dialog[open]') ?? document.querySelector('.ch-root') ?? document.body,
        )}
    </>
  );
}

/** The keys a menu list answers to: arrows, Home and End move between rows, Escape and Tab hand back to the opener. */
export function menuKeyDown(e: React.KeyboardEvent, list: HTMLElement | null, on: { onEscape: () => void; onTab: () => void }): void {
  const els = Array.from(list?.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"]') ?? []);
  const i = els.indexOf(document.activeElement as HTMLElement);
  // A disabled row is read (its caption says why) but the keys step over it, as React Aria's menu and type-ahead do: a
  // disabled <button> cannot take focus, so landing on one left the arrows stuck (audit 2026-12-03, M1-M3).
  const live = els.filter(canPick);
  const j = live.indexOf(document.activeElement as HTMLElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    on.onEscape();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    // From the menu itself (it takes focus as it opens, MENU-01), down is the first row and up the last.
    const at = j < 0 ? (e.key === 'ArrowDown' ? -1 : 0) : j;
    live[(at + (e.key === 'ArrowDown' ? 1 : -1) + live.length) % live.length]?.focus();
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    live[e.key === 'Home' ? 0 : live.length - 1]?.focus();
  } else if (e.key === 'Tab') {
    on.onTab();
  } else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && list) {
    // S7 type-ahead (WAI-ARIA APG menu; macOS): typed letters move to the next row whose label starts with them. Letters
    // typed within half a second build one prefix; one letter again steps through the rows that start with it.
    const to = typeAhead(list, els, i, e.key);
    if (to) {
      e.preventDefault();
      to.focus();
    }
  }
}

/** A row the keys can land on: not disabled, by the attribute or by aria-disabled. */
const canPick = (el: HTMLElement) => !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true';

const TYPE_AHEAD_MS = 500;
const typed = new WeakMap<HTMLElement, { text: string; at: number }>();

/** A row’s own label: its first line, not a caption or a shortcut. */
function rowLabel(el: HTMLElement): string {
  const text = el.querySelector('.ch-menu__text > span')?.textContent ?? el.querySelector(':scope > span:not(.ch-menu__shortcut)')?.textContent ?? el.textContent ?? '';
  return text.trim().toLowerCase();
}

/** The row type-ahead lands on, or null. Disabled rows are skipped. Exported for its test. */
export function typeAhead(list: HTMLElement, els: HTMLElement[], at: number, key: string, now = Date.now()): HTMLElement | null {
  const last = typed.get(list);
  const fresh = last && now - last.at <= TYPE_AHEAD_MS;
  const k = key.toLowerCase();
  const text = fresh && last.text !== k ? last.text + k : k;
  typed.set(list, { text, at: now });
  const live = els.filter(canPick);
  // From the menu itself (nothing lit yet) the search starts at the top.
  const cur = at >= 0 ? live.indexOf(els[at] as HTMLElement) : -1;
  const from = Math.max(0, cur);
  // A longer prefix may stay on the current row; a single letter starts from the next one.
  const order = text.length > 1 ? [...live.slice(from), ...live.slice(0, from)] : [...live.slice(cur + 1), ...live.slice(0, cur + 1)];
  return order.find((el) => rowLabel(el).startsWith(text)) ?? null;
}

/**
 * The rows of a menu, shared by the button's Menu and the right-click ContextMenu so they cannot drift: a link closes the
 * list without taking focus (the page is changing), a button closes it, gives focus back and runs its action.
 */
export function MenuItems({
  items,
  onClose,
  replace = false,
  onFollow,
  run = (fn) => fn(),
}: {
  items: MenuItem[];
  onClose: (focus?: boolean) => void;
  /** The menu owns the top history entry (useBackCloses): a link picked replaces it, so Back skips no duplicate page. */
  replace?: boolean;
  /** A link was followed: the menu's entry is the link's now. */
  onFollow?: () => void;
  /** Runs a picked action once the menu's own history entry is off the stack (useBackCloses().release). */
  run?: (fn: () => void) => void;
}) {
  // The one Tab stop is the first row that can be picked (a disabled first row cannot hold focus).
  const pickable = items.findIndex((item) => item.kind !== 'separator' && !item.disabled);
  const first = pickable >= 0 ? pickable : items.findIndex((item) => item.kind !== 'separator');
  return (
    <>
      {items.map((it, i) => {
        if (it.kind === 'separator') return <div key={`s${i}`} className="ch-menu__sep" role="separator" />;
        const content = (
          <>
            {it.icon && <Icon icon={it.icon} size={15} />}
            {it.caption ? (
              <span className="ch-menu__text">
                <span>{it.label}</span>
                <span className="ch-menu__caption">{it.caption}</span>
              </span>
            ) : (
              <span>{it.label}</span>
            )}
            {it.count && <CountPill {...it.count} />}
            {it.shortcut && <span className="ch-menu__shortcut">{it.shortcut}</span>}
            {/* A chosen row with no icon of its own says so with a tick at its end, not by weight alone. */}
            {it.checked && !it.icon && (
              <span className="ch-menu__tick">
                <Icon icon={Check} size={15} />
              </span>
            )}
          </>
        );
        const cls = 'ch-menu__item' + (it.danger ? ' is-danger' : '') + (it.caption ? ' has-caption' : '');
        const role = it.checked !== undefined ? 'menuitemradio' : 'menuitem';
        if (it.href) {
          return (
            <Link data-ctl="CTL-P000-020" key={it.label} href={it.href} replace={replace || undefined} role={role} aria-checked={it.checked} className={cls} tabIndex={i === first ? 0 : -1} onClick={() => {
              // A link item can also note something as it opens (the rounds library notes the round, so the review's Back is a step back).
              it.onSelect?.();
              onFollow?.();
              onClose(false);
            }}>
              {content}
            </Link>
          );
        }
        return (
          <button data-ctl="CTL-P000-021"
            disabled={it.disabled}
            key={it.label}
            type="button"
            role={role}
            aria-checked={it.checked}
            className={cls}
            tabIndex={i === first ? 0 : -1}
            onClick={() => {
              // The map (motion audit 2026-12-03): a choice ticks, a remove warns, every other pick is silent.
              const feel = it.feel ?? (it.checked !== undefined ? 'select' : null);
              if (feel) haptic(feel);
              const select = it.onSelect;
              // The menu's own Back entry comes off first, then the action runs: an action that navigates (Calendar's
              // Practice hours) is never undone by that Back landing after its push. Without an entry it runs at once.
              run(() => select?.());
              onClose();
            }}
          >
            {content}
          </button>
        );
      })}
    </>
  );
}
