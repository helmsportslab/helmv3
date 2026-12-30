'use client';

import { useEffect, useState } from 'react';
import { SECTION_MENU_ID, useSectionMenu } from './section-menu-state';
import { HelmGlyph } from '../ui/HelmGlyph';

/**
 * The phone top bar's menu button (docs/clubhouse/section-menu/SPEC.md 5): three lines that become an X while the section
 * menu is open, a 44pt target. A dot shows while the menu is shut and anything inside it is waiting (SPEC 4), so the
 * count lives in one place (the row) and the button only says "something inside". Renders nothing outside the menu's provider.
 */
export function MenuButton({ 'data-ctl': ctl }: { 'data-ctl'?: string }) {
  const menu = useSectionMenu();
  const waiting = menu.model?.waiting ?? false;
  // The dot pops in only when something new arrives while the person is here. One that was already waiting as the page
  // opened is simply there: nothing moves as a screen opens (DESIGN_RULES motion, no first-paint entrances).
  const known = menu.model != null;
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (known && !waiting) setClear(true);
  }, [known, waiting]);
  if (!menu.enabled) return null;
  const { open } = menu;
  return (
    <button data-ctl={ctl}
      type="button"
      // The top bar package's lead group (docs/clubhouse/top-bar SPEC 2): the lines and
      // the brass Glyph in one capsule, one button, so the whole group opens the menu and is named once.
      className="ch-menubtn ch-topbar__group ch-topbar__group--lead"
      aria-expanded={open}
      aria-controls={SECTION_MENU_ID}
      aria-label={open ? 'Close menu' : waiting ? 'Menu, something new' : 'Menu'}
      // Press-down starts the menu's reads a beat before the open, when its copy is stale (PLACEMENT.md step 4).
      onPointerDown={() => menu.warm()}
      onClick={() => menu.toggle()}
    >
      <span className="ch-menubtn__slice">
        <span className="ch-menubtn__lines" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {waiting && !open && <span className="ch-menubtn__dot" aria-hidden="true" data-arrived={clear || undefined} />}
      </span>
      <span className="ch-menubtn__slice ch-topbar__glyph" aria-hidden="true">
        <HelmGlyph size={26} />
      </span>
    </button>
  );
}
