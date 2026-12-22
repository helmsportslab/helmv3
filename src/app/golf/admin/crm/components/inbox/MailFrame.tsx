'use client';

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useBackCloses } from '../shell/address';
import { CrmAvatar } from '../shell/parts';
import { usePhoneBar } from '../shell/phone-bar';

/**
 * A list with the open item beside it. On a phone there is room for one of them: the list, or the item, whose name and
 * way back are in the page's bar. `open` only matters there, so a desktop can show the first item without anyone having
 * pressed it.
 */
export function MailFrame({ label, title, open, onClose, list, pane }: {
  label: string;
  /** The open item's name. */
  title: string;
  open: boolean;
  onClose: () => void;
  list: ReactNode;
  pane: ReactNode;
}) {
  const phone = useMediaQuery('(max-width: 1023px)');
  useBackCloses(open && phone, onClose);
  usePhoneBar(open && phone ? title : null, onClose);
  const paneRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!phone) return;
    if (open) {
      window.scrollTo({ top: 0 });
      paneRef.current?.focus({ preventScroll: true });
    } else {
      listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
    }
  }, [open, phone]);
  /** The arrow keys go through the list, as they do in a mail app. */
  const move = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('.crm-mailrow') ?? [])];
    const at = rows.findIndex((row) => row === document.activeElement);
    const next = rows[at + step];
    if (!step || at < 0 || !next) return;
    e.preventDefault();
    next.focus();
    if (!phone) next.click();
  };
  return (
    <div className="crm-mail" data-open={open}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the rows are buttons; this only moves between them */}
      <div ref={listRef} role="region" aria-label={label} className="crm-mail__list" onKeyDown={move}>{list}</div>
      <div ref={paneRef} tabIndex={-1} role="region" aria-label="Open item" className="crm-mail__pane">{pane}</div>
    </div>
  );
}

/** One row of the list: who, when, what happened, and what was said. */
export function MailRow({ name, when, line, waiting, selected, onSelect }: {
  name: string;
  when: string;
  line: ReactNode;
  /** Shows the green dot: this one still needs something from you. */
  waiting?: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <Button variant="ghost" aria-current={selected || undefined} onClick={onSelect} className="crm-mailrow">
        <CrmAvatar name={name} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            {waiting && <span aria-hidden className="crm-dot" />}
            <span className="crm-row-name flex-1">{name}</span>
            <span className="crm-row-when">{when}</span>
          </span>
          <span className="block text-sm font-normal leading-5 text-text-secondary">{line}</span>
        </span>
      </Button>
    </li>
  );
}

export function PaneHead({ name, line, avatar = true, children }: {
  name: string;
  line?: string;
  avatar?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="crm-mail__head">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        {avatar && <CrmAvatar name={name} />}
        <div className="min-w-0">
          {/* Without a face beside it, this only repeats what a phone has in its bar. */}
          <h2 className={cn('crm-card__title', avatar ? 'truncate' : 'line-clamp-2 wrap-anywhere max-lg:sr-only')}>{name}</h2>
          {line && <p className="truncate crm-card__note">{line}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
