'use client';

import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { FormSheet, type FormSheetProps } from '../../ui/FormSheet';
import { Modal } from '../../ui/Modal';

/**
 * One form, two rooms. `FormSheet` is the phone's sheet (Cancel, title and the action in its bar) and has no desktop drawing: on a Mac it opened as an
 * unstyled dialog, its three bar items stacked as plain text. On a desk the same form is the shared `Modal`, with Cancel and the action under the fields.
 * Same props either way, so a screen writes the form once: `dirty` asks before anything closes it and `busy` holds it, in both rooms.
 */
export function PracticeSheet(props: FormSheetProps) {
  const phone = useChPhone();
  return phone ? <FormSheet {...props} /> : <DeskForm {...props} />;
}

function DeskForm({ open, onClose, title, actionLabel = 'Save', onAction, actionDisabled, danger, busy = false, dirty = false, full, code, note, fallbackFocus, children }: FormSheetProps) {
  const guard = useDiscardGuard({ open, dirty, busy, onClose });
  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={busy}
      fallbackFocus={fallbackFocus}
      title={title}
      width={full ? 520 : 440}
      code={code}
      footer={
        <>
          <Button data-ctl="CTL-P017-058" variant="ghost" onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P017-059" variant={danger ? 'danger' : 'primary'} busy={busy} disabled={actionDisabled} onClick={onAction}>
            {actionLabel}
          </Button>
        </>
      }
    >
      <div className="ch-prc-sheetform">
        {children}
        {note && (
          <p className="ch-prc-new__err" role="alert">
            {note}
          </p>
        )}
      </div>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}
