'use client';

import { AnimatePresence, m } from 'motion/react';
import { flushSync } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { Button } from '../../../ui/Button';
import { chHoverCardMotion } from '../../../ui/Peek';
import { useToast } from '../../../ui/Toast';
import { TimeDraftBody, useTimeDraft, type TimeDraftConfig } from './TimeSheet';
import '../../../styles/practice-builder-time.css';

/**
 * The desk's Day and time (RD-001, d_time, Settled "Desktop Day and time is a popover"): under its field inside the inspector, 8px clear of it, with
 * Starts, Ends, the fits line, Players arrive early and Cancel and Save. The date field opens the same popover with the month. It is the sheet's
 * draft in another room (TimeSheet.tsx): nothing is applied live, Save writes the event once, and Cancel and Esc throw the draft
 * away. A press outside never loses a change (PRAC-C41): a new arrival time goes into the plan with an Undo, and a new day or time keeps this
 * open, because saving it tells the players and only Save may do that. Focus goes to the first field on open and back to the field on close.
 *
 * There is no popover in ui/, so this is placed by the page's own box: render it right after the field row, inside a container with the class
 * `TIME_POPOVER_HOST` (position: relative). It never covers the field because it starts at the host's lower edge.
 */
export const TIME_POPOVER_HOST = 'ch-prb-pop-host';

export interface TimePopoverProps extends TimeDraftConfig {
  /** `time`: Starts, Ends, the fits line and arrival. `date`: the month. Both end in Cancel and Save. */
  mode: 'time' | 'date';
  open: boolean;
  /** Cancel, Esc, a press outside with nothing to lose, and a saved Save all end here. */
  onClose: () => void;
  /** The field the popover hangs under: focus returns to it on close, and a press on it is not "outside". */
  anchorRef: RefObject<HTMLElement | null>;
}

export const TIME_NOT_SAVED = 'The new time isn’t saved yet. Press Save to keep it, or Cancel.';

/** The press that found an unsaved time does nothing else: its click never reaches what is under it (another field, a block). */
function swallowClick() {
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('click', stop, { capture: true, once: true });
  document.addEventListener('mouseup', () => window.setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 0), { once: true });
}

export function TimePopover({ mode, open, onClose, anchorRef, ...cfg }: TimePopoverProps) {
  const reduced = useChReducedMotion();
  const root = useRef<HTMLDivElement | null>(null);
  const close = () => {
    onClose();
    anchorRef.current?.focus({ preventScroll: true });
  };
  const draft = useTimeDraft(cfg, open, close);
  const toast = useToast();
  const [held, setHeld] = useState(false);
  if (held && (!open || !draft.edited)) setHeld(false);

  const pressOutside = (e: MouseEvent) => {
    if (draft.edited || draft.busy) {
      e.preventDefault();
      swallowClick();
      setHeld(true);
      return;
    }
    const before = cfg.arrivalBufferMin;
    if (draft.arrive !== before) {
      cfg.onArrive(draft.arrive);
      toast({ title: 'Arrival time saved', action: { label: 'Undo', run: () => cfg.onArrive(before) } });
    }
    onClose();
  };
  const latest = useRef(pressOutside);
  useLayoutEffect(() => {
    latest.current = pressOutside;
  });

  // Focus lands on the first field as it opens (the month's own day for the date popover, which takes it itself).
  useEffect(() => {
    if (!open || mode === 'date') return;
    root.current?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, mode]);

  // The fields' own pickers hang off the page, not off this box, and "Move the calendar event too" is part of what Save does: a press in
  // either is not outside. A time still being typed is taken in first, as it is only read when its field is left.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || root.current?.contains(t) || anchorRef.current?.contains(t) || t.closest?.('.ch-df-pop, .ch-prb-time-move-wrap')) return;
      const typing = document.activeElement;
      if (typing instanceof HTMLElement && root.current?.contains(typing)) flushSync(() => typing.blur());
      latest.current(e);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, anchorRef]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    // The fields stop their own Esc when a picker is open, so this one means the popover.
    e.preventDefault();
    e.stopPropagation();
    close();
  };

  return (
    <AnimatePresence>
      {open && (
        <m.div
          ref={root}
          role="dialog"
          aria-label={mode === 'date' ? 'Day' : 'Day and time'}
          className={`ch-popover ch-prb-pop is-${mode}`}
          data-ui="clubhouse"
          onKeyDown={onKey}
          {...chHoverCardMotion(reduced)}
        >
          <TimeDraftBody draft={draft} parts={mode === 'date' ? { grid: true } : { time: true, arrive: true }} idPrefix={`ch-prb-pop-${mode}`} />
          {held && (
            <p className="ch-prb-time-line" role="status">
              {TIME_NOT_SAVED}
            </p>
          )}
          <div className="ch-prb-pop__acts">
            <Button data-ctl="CTL-P017-216" variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P017-217" variant="primary" size="sm" disabled={!draft.valid} busy={draft.busy} onClick={() => void draft.save()}>
              Save
            </Button>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
