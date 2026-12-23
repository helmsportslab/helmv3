'use client';

import { FileText, Image as ImageIcon, ListChecks, Plus } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { haptic } from '../../lib/haptics';
import { chMenuMotion } from '../../lib/menu-motion';
import { CH_PHONE_QUERY } from '../../lib/phone-query';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { Icon } from '../../ui/Icon';
import type { ChConv } from './model';
import type { ChMessagesApi } from './MessagesView';
import { PollSheet, usePollSeed } from './polls';
import '../../styles/messages-overlays.css';

/**
 * The composer's + (MSG-312, MSG-313): it turns to x and lifts a glass menu of exactly Photos, File and Poll (Nick, 31 Oct: no Camera,
 * no Announcement; Poll is a group's). The menu opens and leaves as every Clubhouse menu does (lib/menu-motion.ts), from the + it
 * belongs to; pressed again while it leaves, the same menu comes back. It closes on an outside press, Escape (focus back on the +),
 * the + itself, Tab, or a pick.
 */
export function ComposerPlusV2({ api, conv, disabled, onPick }: { api: ChMessagesApi; conv: ChConv; disabled?: boolean; onPick: (picked: File[]) => void }) {
  const reduced = useChReducedMotion();
  const [open, setOpen] = useState(false);
  const [polling, setPolling] = useState(false);
  const seedKey = usePollSeed(conv.id, () => setPolling(true));
  const photos = useRef<HTMLInputElement | null>(null);
  const files = useRef<HTMLInputElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const key = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);

  const close = () => setOpen(false);

  // Fresh open: from the keyboard the first row takes focus (not on a phone whose composer has the keyboard up).
  useLayoutEffect(() => {
    if (!open || !menu.current) return;
    const typing = document.activeElement instanceof HTMLTextAreaElement && window.matchMedia(CH_PHONE_QUERY).matches;
    if (!typing) menu.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node)) return;
      // The tap that closes the menu does only that: it doesn't also open or like what's under it.
      close();
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      document.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 400);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        key.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    haptic('select');
    setOpen((v) => !v);
  };
  const take = (input: HTMLInputElement) => {
    const picked = Array.from(input.files ?? []);
    if (picked.length) onPick(picked);
    input.value = '';
  };
  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus({ preventScroll: true });
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      rows[e.key === 'Home' ? 0 : rows.length - 1]?.focus({ preventScroll: true });
    } else if (e.key === 'Tab') {
      e.preventDefault();
      close();
      key.current?.focus({ preventScroll: true });
    }
  };
  const canPoll = conv.group && !!api.polls;
  return (
    <div ref={root} className="ch-msv-plus">
      <button data-ctl="CTL-P007-001" ref={key} type="button" className={'ch-msv-plus__key' + (open ? ' is-open' : '')} aria-label={open ? 'Close' : 'Add a photo, file or poll'} aria-expanded={open} aria-haspopup="menu" disabled={disabled} onClick={toggle}>
        <Icon icon={Plus} size={20} />
      </button>
      <AnimatePresence>
        {open && (
          <m.div ref={menu} key="attach" className="ch-msv-attach" role="menu" tabIndex={-1} aria-label="Add to the message" onKeyDown={onMenuKey} {...chMenuMotion(reduced)}>
          <button data-ctl="CTL-P007-002" type="button" role="menuitem" onClick={() => { photos.current?.click(); close(); }}>
            <span className="ch-msv-attach__ic is-photos"><Icon icon={ImageIcon} size={17} /></span>
            Photos
          </button>
          <button data-ctl="CTL-P007-003" type="button" role="menuitem" onClick={() => { files.current?.click(); close(); }}>
            <span className="ch-msv-attach__ic is-file"><Icon icon={FileText} size={17} /></span>
            File
          </button>
          {canPoll && (
            <button data-ctl="CTL-P007-004" type="button" role="menuitem" onClick={() => { setPolling(true); close(); }}>
              <span className="ch-msv-attach__ic is-poll"><Icon icon={ListChecks} size={17} /></span>
              Poll
            </button>
          )}
          </m.div>
        )}
      </AnimatePresence>
      <input ref={photos} type="file" accept="image/*,video/*" multiple hidden disabled={disabled} onChange={(e) => take(e.target)} />
      <input ref={files} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,application/*" multiple hidden disabled={disabled} onChange={(e) => take(e.target)} />
      {canPoll && <PollSheet key={seedKey} api={api} conv={conv} open={polling} onClose={() => setPolling(false)} />}
    </div>
  );
}
