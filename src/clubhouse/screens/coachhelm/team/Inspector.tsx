'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { chFocusQuietly } from '../../../lib/focus-quietly';

/** The desktop panel: non-modal, no scrim, the board behind stays usable. Focus to its heading, Esc closes, focus back to the opener (AC-INSP). */
export function Inspector({ open, onClose, children, label, at }: { /** Which item it shows, so one opened from inside the panel starts at its own top. */ at?: string; open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const panel = useRef<HTMLElement | null>(null);
  // The last panel stays while it slides out, so it doesn't leave empty (MOT-12).
  const last = useRef<ReactNode>(children);
  if (open) last.current = children;
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    opener.current = (document.activeElement as HTMLElement | null) ?? null;
    const heading = panel.current?.querySelector<HTMLElement>('h3, h2, b');
    if (heading) {
      heading.tabIndex = -1;
      chFocusQuietly(heading);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener.current?.isConnected) chFocusQuietly(opener.current);
    };
  }, [open, onClose]);
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    const before = shown.current;
    shown.current = open ? at : undefined;
    if (!open || before == null || before === at) return;
    const el = panel.current;
    if (!el) return;
    el.scrollTop = 0;
    const heading = el.querySelector<HTMLElement>('h3, h2, b');
    if (!heading) return;
    heading.tabIndex = -1;
    chFocusQuietly(heading);
  }, [open, at]);
  return (
    <aside ref={panel} className={'insp' + (open ? ' on' : '')} aria-label={label} aria-hidden={!open} inert={!open || undefined}>
      <div className="ins">{open ? children : last.current}</div>
    </aside>
  );
}
