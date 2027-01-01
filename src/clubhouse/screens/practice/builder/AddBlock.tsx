'use client';

import { Coffee, Flag, Plus, Shuffle, Target, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { BlockKind } from '@/lib/coachhelm/v3/practice-plan/model';
import { haptic } from '../../../lib/haptics';
import { ActionSheet } from '../../../ui/FormSheet';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';
import '../../../styles/practice-builder-sheet.css';

/** The five kinds Add a block offers, in this order, each with the one line that says what it is for (spec, Add a block). */
export const ADD_KINDS: ReadonlyArray<{ kind: BlockKind; label: string; line: string }> = [
  { kind: 'team', label: 'Team drill', line: 'Everyone on one drill' },
  { kind: 'stations', label: 'Stations', line: 'Groups rotate through stations' },
  { kind: 'course', label: 'On the course', line: 'Holes and format' },
  { kind: 'break', label: 'Break', line: 'Water, travel or rest' },
  { kind: 'own', label: 'Your own', line: 'Anything else, with your own lines' },
];

/** The same marks the seats use for a block of that kind (AreaSeat). */
const KIND_ICON: Partial<Record<BlockKind, LucideIcon>> = { team: Target, stations: Shuffle, course: Flag, break: Coffee, own: UserRound };

/** A key press that belongs to a field, a button or a dialog is theirs, not a shortcut's. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName) || target.closest('dialog[open], [role="menu"], [role="dialog"]') !== null;
}

export interface AddBlockProps {
  /** Desktop opens a Menu under the row and answers the N key; the phone opens an action sheet. */
  desktop: boolean;
  /** The clock the new block would start at ("5:00 PM", the end of the last block), for the sheet's title. */
  at: string;
  /** At 40 blocks: the row is off and says why. */
  disabled?: boolean;
  /** The choices are open on arrival (a preview of the pressed row). */
  startOpen?: boolean;
  onAdd: (kind: BlockKind) => void;
}

/**
 * The "Add a block" row at the end of the call sheet. It only says which kind was picked; the page adds the block and opens its editor.
 * Opening is silent; picking one is the insert, so its `press` plays then and not before.
 */
export function AddBlock({ desktop, at, disabled, startOpen = false, onAdd }: AddBlockProps) {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const noteId = useId();
  const title = `Add a block at ${at}`;
  const pick = (kind: BlockKind) => {
    setOpen(false);
    haptic('press');
    onAdd(kind);
  };

  // A preview opens the choices once mounted, never in the server render (the menu's layer exists only on the client), with the row in view
  // first on desktop so the menu has room by the card's end (d_add); the phone's sheet covers the page where it stands (p_add).
  useEffect(() => {
    if (!startOpen) return;
    const raf = requestAnimationFrame(() => {
      if (desktop) rowRef.current?.scrollIntoView({ block: 'center' });
      setOpen(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [startOpen, desktop]);

  // N opens the same choices from anywhere on the page that is not a field or an open layer.
  useEffect(() => {
    if (!desktop || disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented || typing(e.target)) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop, disabled]);

  const face = (
    <>
      <Icon icon={Plus} size={16} />
      <span>Add a block</span>
      {desktop && !disabled && (
        <kbd className="ch-prb-card-add__key" aria-hidden="true">
          N
        </kbd>
      )}
    </>
  );

  if (disabled) {
    return (
      <div className="ch-prb-card-addrow">
        <button data-ctl="CTL-P017-175" type="button" className="ch-prb-card-add" disabled aria-describedby={noteId}>
          {face}
        </button>
        <p id={noteId} className="ch-prb-card-addnote">
          A plan holds 40 blocks.
        </p>
      </div>
    );
  }

  if (desktop) {
    const items: MenuItem[] = ADD_KINDS.map((k) => ({ label: k.label, icon: KIND_ICON[k.kind], caption: k.line, onSelect: () => pick(k.kind) }));
    return (
      <div ref={rowRef} className="ch-prb-card-addrow">
        <Menu
          label={title}
          items={items}
          align="start"
          width={320}
          open={open}
          onOpenChange={setOpen}
          trigger={(p) => (
            <button data-ctl="CTL-P017-176" type="button" className="ch-prb-card-add" data-ch="add-block" {...p}>
              {face}
            </button>
          )}
        />
      </div>
    );
  }

  return (
    <div className="ch-prb-card-addrow">
      <button data-ctl="CTL-P017-177" type="button" className="ch-prb-card-add" data-ch="add-block" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {face}
      </button>
      {/* ActionSheet draws a choice as one centred red line; this wrapper is the hook that gives these five their name and their line (practice-builder-sheet.css). */}
      <div className="ch-prb-card-pick">
        <ActionSheet
          open={open}
          onClose={() => setOpen(false)}
          title={title}
          actions={ADD_KINDS.map((k) => ({ label: `${k.label}\n${k.line}`, onClick: () => pick(k.kind) }))}
        />
      </div>
    </div>
  );
}
