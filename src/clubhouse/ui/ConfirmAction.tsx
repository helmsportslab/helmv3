'use client';

import type { ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

/**
 * A question before an action that can't be undone (premium plan batch 5), as iOS's destructive alert and Radix's
 * AlertDialog: an alert dialog, Cancel first and focused as it opens (the safe choice), the action named by its verb
 * ("Delete round", never "OK"), and a warning haptic as the destructive key is pressed (Button's danger feel). The
 * dialog stays up while the action runs (`busy`): Escape, the dim and Close leave it there, and Cancel stays focusable
 * but does nothing, so focus is never dropped mid-delete. It closes when the caller says so.
 */
export function ConfirmAction({
  open,
  onClose,
  title,
  body,
  confirm,
  onConfirm,
  busy = false,
  destructive = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  /** The action's own words: "Delete round", "Remove player". */
  confirm: string;
  onConfirm: () => void;
  busy?: boolean;
  destructive?: boolean;
}) {
  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      busy={busy}
      role="alertdialog"
      title={title}
      initialFocus="[data-ch-confirm-cancel]"
      footer={
        <>
          <Button data-ctl="CTL-P000-003" variant="secondary" onClick={onClose} data={{ 'data-ch-confirm-cancel': '' }} disabled={busy} accessibleWhenDisabled>
            Cancel
          </Button>
          <Button data-ctl="CTL-P000-004" variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} busy={busy}>
            {confirm}
          </Button>
        </>
      }
    >
      {body && <div className="ch-confirm__body">{body}</div>}
    </Modal>
  );
}
