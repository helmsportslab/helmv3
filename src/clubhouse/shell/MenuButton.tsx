'use client';

import { haptic } from '../lib/haptics';
import { SECTION_MENU_ID, useSectionMenu } from './section-menu-state';

/**
 * The phone top bar's menu button (docs/clubhouse/section-menu/SPEC.md 5): three lines that become an X while the section
 * menu is open, a 44pt target. A dot shows while the menu is shut and anything inside it is waiting (SPEC 4), so the
 * count lives in one place (the row) and the button only says "something inside". Renders nothing outside the menu's provider.
 */
export function MenuButton({ 'data-ctl': ctl }: { 'data-ctl'?: string }) {
  const menu = useSectionMenu();
  if (!menu.enabled) return null;
  const { open } = menu;
  const waiting = menu.model?.waiting ?? false;
  return (
    <button data-ctl={ctl}
      type="button"
      className="ch-menubtn"
      aria-expanded={open}
      aria-controls={SECTION_MENU_ID}
      aria-label={open ? 'Close menu' : waiting ? 'Menu, something new' : 'Menu'}
      onClick={() => {
        haptic('select');
        menu.toggle();
      }}
    >
      <span className="ch-menubtn__lines" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {waiting && !open && <span className="ch-menubtn__dot" aria-hidden="true" data-arrived="true" />}
    </button>
  );
}
