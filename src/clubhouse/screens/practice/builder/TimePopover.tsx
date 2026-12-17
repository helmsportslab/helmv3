'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { Button } from '../../../ui/Button';
import { chHoverCardMotion } from '../../../ui/Peek';
import { TimeDraftBody, useTimeDraft, type TimeDraftConfig } from './TimeSheet';
import '../../../styles/practice-builder-time.css';

/**
 * The desk's Day and time (RD-001, d_time, Settled "Desktop Day and time is a popover"): under its field inside the inspector, 8px clear of it, with
 * Starts, Ends, the fits line, Players arrive early and Cancel and Save. The date field opens the same popover with the month. It is the sheet's
 * draft in another room (TimeSheet.tsx): nothing is applied live, Save writes the event once, Cancel, Esc and a press outside throw the draft
 * away, and focus goes to the first field on open and back to the field on close.
 *
 * There is no popover in ui/, so this is placed by the page's own box: render it right after the field row, inside a container with the class
 * `TIME_POPOVER_HOST` (position: relative). It never covers the field because it starts at the host's lower edge.
 */
export const TIME_POPOVER_HOST = 'ch-prb-pop-host';

export interface TimePopoverProps extends TimeDraftConfig {
  /** `time`: Starts, Ends, the fits line and arrival. `date`: the month. Both end in Cancel and Save. */
  mode: 'time' | 'date';
  open: boolean;
  /** Cancel, Esc, a press outside and a saved Save all end here. */
  onClose: () => void;
  /** The field the popover hangs under: focus returns to it on close, and a press on it is not "outside". */
  anchorRef: RefObject<HTMLElement | null>;
}

export function TimePopover({ mode, open, onClose, anchorRef, ...cfg }: TimePopoverProps) {
  const reduced = useChReducedMotion();
  const root = useRef<HTMLDivElement | null>(null);
  const close = () => {
    onClose();
    anchorRef.current?.focus({ preventScroll: true });
  };
  const draft = useTimeDraft(cfg, open, close);

  // Focus lands on the first field as it opens (the month's own day for the date popover, which takes it itself).
  useEffect(() => {
    if (!open || mode === 'date') return;
    root.current?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, mode]);

  // A press outside is Cancel. The fields' own pickers hang off the page, not off this box, so a press in one is not outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || root.current?.contains(t) || anchorRef.current?.contains(t) || t.closest?.('.ch-df-pop')) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose, anchorRef]);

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
