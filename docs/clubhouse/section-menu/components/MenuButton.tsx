'use client';

/**
 * The top bar's menu button (phone): three lines that become an X while the section menu is open. 44pt target. A dot
 * shows while the menu is shut and anything inside it carries a badge (SPEC 4), so the count lives in one place (the
 * row) and the button only says "something inside". Proposal: lives in shell/TopBar.tsx's phone variant, left slot.
 */
export function MenuButton({ open, onToggle, waiting, controls }: { open: boolean; onToggle: () => void; waiting: boolean; controls: string }) {
  return (
    <button
      type="button"
      className="ch-menubtn"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? 'Close menu' : waiting ? 'Menu, something new' : 'Menu'}
      onClick={onToggle}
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
