'use client';

import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

/**
 * "Discard your changes?" for a form in a `Modal` (CH-8509), the question the phone's edit sheets ask through
 * `FormSheet` and Add a class asks on its own (CH-12502). The form's Modal opens with `guard.formOpen` and closes with
 * `guard.requestClose`, so Cancel, the X, Esc, a swipe down and a press outside all ask while `dirty`. One dialog at a
 * time: the form steps aside for the question and comes back with what was typed. A form whose text is kept for the next
 * opening (New announcement, Add a prospect) loses nothing, so it doesn't use this.
 */
export interface ChDiscardGuard {
  /** The form is up: open, and not standing aside for the question. */
  formOpen: boolean;
  asking: boolean;
  requestClose: () => void;
  keep: () => void;
  discard: () => void;
}

export function useDiscardGuard({
  open,
  dirty,
  busy = false,
  onClose,
}: {
  open: boolean;
  /** What is in the form differs from what it opened with. */
  dirty: boolean;
  /** A save is in flight: nothing closes the form, and nothing asks. */
  busy?: boolean;
  /** Closes the form for good. A landed save calls this itself, so it never asks. */
  onClose: () => void;
}): ChDiscardGuard {
  const [asked, setAsked] = useState(false);
  // Closed from elsewhere (a save's Retry landed behind the question): the next opening starts with the form.
  if (!open && asked) setAsked(false);
  const asking = open && asked;
  return {
    formOpen: open && !asking,
    asking,
    requestClose: () => {
      if (busy) return;
      if (dirty) setAsked(true);
      else onClose();
    },
    keep: () => setAsked(false),
    discard: () => {
      setAsked(false);
      onClose();
    },
  };
}

/** The question itself, drawn beside the form's Modal. */
export function DiscardAsk({ guard }: { guard: ChDiscardGuard }) {
  return (
    <Modal
      head="large"
      open={guard.asking}
      onClose={guard.keep}
      icon={TriangleAlert}
      code="CH-8509"
      title="Discard your changes?"
      description="What you typed here isn’t saved."
      footer={
        <>
          <Button data-ctl="CTL-P000-061" variant="ghost" onClick={guard.keep}>
            Keep editing
          </Button>
          <Button data-ctl="CTL-P000-062" variant="danger" feel="warning" onClick={guard.discard}>
            Discard
          </Button>
        </>
      }
    />
  );
}
