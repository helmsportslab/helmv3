'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { CRM_DANGER_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { goBack, openedFrom, remember } from './focus-return';

const WIDTH = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-5xl' } as const;

/**
 * Every dialog in the CRM: a title, a body that scrolls, and its keys along the bottom. A phone gets it as a bottom
 * sheet. It is open while it is mounted. Radix owns the focus trap, Escape and a click outside.
 */
export function CrmDialog({ title, note, onClose, children, footer, start, width = 'md', onSubmit, bare, unsaved, locked }: {
  title: ReactNode;
  note?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** The keys. The main one goes last. */
  footer?: ReactNode;
  /** A key on the other side, away from the main one: Delete. */
  start?: ReactNode;
  width?: keyof typeof WIDTH;
  /** Makes the dialog a form, so Return saves it. */
  onSubmit?: () => void;
  /** The body lays itself out, edge to edge. */
  bare?: boolean;
  /** There is something to lose: Escape or a click outside asks first. Cancel still means cancel. */
  unsaved?: boolean;
  /** Work is running that closing would hide. */
  locked?: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  const [from] = useState(openedFrom);
  const box = useCallback((el: HTMLDivElement | null) => remember(el, from), [from]);
  const asking = leaving && !!unsaved;
  const parts = (
    <>
      <div className={bare ? 'min-h-0 flex-auto overflow-hidden' : 'crm-dialog__body'}>{children}</div>
      {asking ? (
        <div className="crm-dialog__foot" role="alert">
          <p className="mr-auto crm-text">Close without saving?</p>
          <Button type="button" variant="ghost" onClick={onClose} className={CRM_DANGER_ACTION_CLASS}>Discard</Button>
          <Button type="button" variant="ghost" onClick={() => setLeaving(false)} className={CRM_SECONDARY_ACTION_CLASS}>Keep editing</Button>
        </div>
      ) : (footer || start) && (
        <div className="crm-dialog__foot">
          {start && <div className="mr-auto">{start}</div>}
          {footer}
        </div>
      )}
    </>
  );
  return (
    <Dialog open onOpenChange={(open) => { if (open || locked) return; if (unsaved && !leaving) setLeaving(true); else onClose(); }}>
      <DialogContent ref={box} onCloseAutoFocus={(e) => { if (goBack(from)) e.preventDefault(); }} className={cn('crm-dialog crm-dialog--parts', WIDTH[width])} {...(note ? {} : { 'aria-describedby': undefined })}>
        <div className="crm-dialog__head">
          <DialogTitle>{title}</DialogTitle>
          {note && <DialogDescription>{note}</DialogDescription>}
        </div>
        {onSubmit ? (
          <form
            className="contents"
            onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit(); }}
          >
            {parts}
          </form>
        ) : parts}
      </DialogContent>
    </Dialog>
  );
}

/** Cancel and the main key, which is what most dialogs end with. */
export function CrmDialogKeys({ onCancel, save, busy, disabled, onSave }: {
  onCancel: () => void;
  save: string;
  busy?: boolean;
  disabled?: boolean;
  /** Left out inside a form: the key submits it. */
  onSave?: () => void;
}) {
  return (
    <>
      <Button variant="ghost" type="button" onClick={onCancel} className={CRM_SECONDARY_ACTION_CLASS}>Cancel</Button>
      <Button variant="primary" type={onSave ? 'button' : 'submit'} onClick={onSave} disabled={busy || disabled} className={CRM_PRIMARY_ACTION_CLASS}>
        {busy ? 'Saving' : save}
      </Button>
    </>
  );
}

/** A label over one field. */
export function CrmField({ label, htmlFor, optional, children, className }: {
  label: string;
  htmlFor: string;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="crm-label">
        {label}{optional && <span className="font-normal text-text-tertiary"> (optional)</span>}
      </label>
      {children}
    </div>
  );
}
