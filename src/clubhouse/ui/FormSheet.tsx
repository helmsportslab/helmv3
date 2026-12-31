'use client';

import { useSheetKeyboardFit } from './sheet-keyboard';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { haptic } from '../lib/haptics';
import { onShotEntryPage } from '../lib/shot-entry-page';
import { useBackdropDismiss, useDialogLifetime } from '../lib/dialog-lifetime';
import { useSheetBack } from '../lib/sheet-back';
import { useSheetDrag } from '../lib/sheet-drag';
import { useChPhone } from '../lib/use-phone';

/**
 * The phone's bottom sheets (CONS-23), on the native <dialog> top layer like `Modal`: focus is trapped, Esc closes,
 * focus returns to what opened it, and a toast raised while one is open renders inside it (CH-1812). One bar for all
 * of them (controls.css .ch-fsheet-bar): Cancel, a title and Save (FormSheet); a title and Done (ListSheet); and the
 * iOS action sheet, its destructive choice in red (ActionSheet). Settings and Recruiting build on these. On a desktop
 * (CoachHelm's plan, Practice) the same sheet is a centred card that pops and fades as `Modal` does, with no drag (OVL-04).
 */

/**
 * An open edit sheet, as a phone stack sees it: whether it holds something (unsaved edits, a save in flight), and its
 * own close request (the discard question when dirty, nothing while busy). The stack asks the topmost held sheet before
 * the browser's Back or the iOS edge swipe pops the page under it (CH-8509). Inside a stack the stack answers Back;
 * everywhere else each open sheet is a step of its own in the history (lib/sheet-back.ts).
 */
export interface ChHeldSheet {
  held: () => boolean;
  requestClose: () => void;
}
/** Registers an open sheet with a phone stack; the returned function takes it off. No provider: nothing registers. */
export const HeldSheetsContext = createContext<((sheet: ChHeldSheet) => () => void) | null>(null);

/** Opens and closes a <dialog> with `open`, follows the finger down (CH-1611), and sends Esc and the backdrop the same way. */
function useSheetDialog(open: boolean, onClose: () => void, guard?: { busy?: boolean; dirty?: boolean; ask?: () => void }, fallbackFocus?: () => HTMLElement | null) {
  const phone = useChPhone();
  const { ref, reduced, retainContent } = useDialogLifetime(open, { surfaceSelector: '.ch-fsheet', focusSelector: 'h2', direction: phone ? 'bottom' : 'center', fallbackFocus, grow: true });
  // A drag that is refused (unsaved changes, a save in flight) must not leave the sheet half way down.
  const springBack = () => {
    const d = ref.current;
    if (!d) return;
    d.style.transition = 'translate var(--ch-dur-base) var(--ch-ease-out)';
    d.style.translate = '';
  };
  const requestClose = () => {
    if (guard?.busy) return springBack();
    if (guard?.dirty && guard.ask) {
      springBack();
      return guard.ask();
    }
    onClose();
  };
  const inStack = useContext(HeldSheetsContext) !== null;
  useSheetBack(open && !inStack, requestClose);
  const drag = useSheetDrag(ref, requestClose, { enabled: phone, reduced });
  // The click is only the backdrop dismiss, and only for a press that began on the dim (useBackdropDismiss): a text
  // selection dragged out of a field and let go over the dim leaves the sheet open. The keyboard path is Esc (onCancel).
  const dim = useBackdropDismiss(ref, requestClose);
  const dialogProps = {
    ref,
    onCancel: (e: SyntheticEvent) => {
      // Not a pop-up's own opened from this one, nor a file picker's (as ActionSheet below).
      if (e.target !== e.currentTarget && !onShotEntryPage()) return;
      e.preventDefault();
      requestClose();
    },
    onPointerDown: dim.onPointerDown,
    onClick: dim.onClick,
  };
  return { dialogProps, drag, requestClose, retainContent };
}

export interface FormSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  actionLabel?: string;
  onAction: () => void;
  /** Save stays off until something changes (and while what is there is invalid). */
  actionDisabled?: boolean;
  danger?: boolean;
  /** A save is in flight: nothing closes the sheet. */
  busy?: boolean;
  /** Unsaved changes: closing asks first. */
  dirty?: boolean;
  /** Full height (an edit sheet), not the height of its content. */
  full?: boolean;
  code?: string;
  note?: ReactNode;
  /** Where focus goes on close when what opened it has gone (a menu or another sheet that shut as this one opened). */
  fallbackFocus?: () => HTMLElement | null;
  children: ReactNode;
}

/**
 * A sheet with Cancel, a title and a Save-type action. The action is a submit button, so Enter in a field sends it.
 * Cancel, a drag down, Esc, the backdrop, and the browser's Back or the iOS edge swipe all
 * ask first when `dirty` (CH-8509) and do nothing while `busy`.
 */
export function FormSheet({ open, onClose, title, actionLabel = 'Save', onAction, actionDisabled, danger, busy, dirty, full, code, note, fallbackFocus, children }: FormSheetProps) {
  const titleId = useId();
  useSheetKeyboardFit(open);
  const [asking, setAsking] = useState(false);
  const { dialogProps, drag, requestClose, retainContent } = useSheetDialog(open, onClose, { busy, dirty, ask: () => setAsking(true) }, fallbackFocus);
  // In a phone stack, a Back that would pop the page under this sheet asks it first, through the same close as Cancel.
  const register = useContext(HeldSheetsContext);
  const latest = useRef({ held: false, requestClose });
  useEffect(() => {
    latest.current = { held: !!(busy || dirty), requestClose };
  });
  useEffect(() => {
    if (!open || !register) return;
    return register({ held: () => latest.current.held, requestClose: () => latest.current.requestClose() });
  }, [open, register]);
  return (
    <>
      <dialog {...dialogProps} className={'ch-fsheet-dlg' + (full ? ' is-full' : '')} aria-labelledby={titleId} data-ch-code={code}>
        {retainContent(open && (
          <form
            className="ch-fsheet"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!actionDisabled && !busy) onAction();
            }}
          >
            <div data-ctl="CTL-P000-010" className="ch-grab ch-grab--hit" aria-hidden="true" onPointerDown={drag.onPointerDown} />
            <header data-ctl="CTL-P000-011" className="ch-fsheet-bar" onPointerDown={drag.onPointerDown}>
              <button data-ctl="CTL-P000-012" type="button" className="ch-fsheet-bar__b" onClick={requestClose}>
                Cancel
              </button>
              <h2 id={titleId} className="ch-fsheet-bar__t" tabIndex={-1}>
                {title}
              </h2>
              <button data-ctl="CTL-P000-013"
                type="submit"
                className={'ch-fsheet-bar__b is-action' + (danger ? ' is-danger' : '')}
                // While it saves it keeps the focus (aria-disabled, not disabled) and the form's submit does nothing (B1).
                disabled={!!actionDisabled && !busy}
                aria-disabled={busy || undefined}
                aria-busy={busy || undefined}
                data-ch-code={busy ? 'CH-8402' : undefined}
              >
                {actionLabel}
              </button>
            </header>
            <div className="ch-fsheet__body">{children}</div>
            {note && <p className="ch-fsheet__note">{note}</p>}
          </form>
        ))}
      </dialog>
      <ActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        code="CH-8509"
        title="Discard your changes?"
        message="What you changed hasn’t been saved."
        cancelLabel="Keep editing"
        actions={[
          {
            label: 'Discard changes',
            onClick: () => {
              // The confirmed discard: its warning plays now, never as the question opened (Article XX).
              haptic('warning');
              setAsking(false);
              onClose();
            },
          },
        ]}
      />
    </>
  );
}

/** A sheet with a title, a line under it and Done: every control in it saves as it changes (a picker, a list of switches). */
export function ListSheet({
  open,
  onClose,
  title,
  subtitle,
  code,
  note,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  code?: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  useSheetKeyboardFit(open);
  const { dialogProps, drag, retainContent } = useSheetDialog(open, onClose);
  return (
    <dialog {...dialogProps} className="ch-fsheet-dlg" aria-labelledby={titleId} data-ch-code={code}>
      {retainContent(open && (
        <div className="ch-fsheet">
          <div data-ctl="CTL-P000-014" className="ch-grab ch-grab--hit" aria-hidden="true" onPointerDown={drag.onPointerDown} />
          <header data-ctl="CTL-P000-015" className="ch-fsheet-lbar" onPointerDown={drag.onPointerDown}>
            <div className="ch-fsheet-lbar__t">
              <h2 id={titleId} tabIndex={-1}>{title}</h2>
              {subtitle && <span>{subtitle}</span>}
            </div>
            <button data-ctl="CTL-P000-016" type="button" className="ch-fsheet-bar__b is-action" onClick={onClose}>
              Done
            </button>
          </header>
          <div className="ch-fsheet__body">{children}</div>
          {note && <p className="ch-fsheet__note">{note}</p>}
        </div>
      ))}
    </dialog>
  );
}

/**
 * The iOS action sheet: a card with what is about to happen and the destructive choice in red, and Cancel in a card of
 * its own. It opens silent: the destructive write's own `warning` plays once it is confirmed (Article XX; a useAction
 * with `destructive`), never as the question opens. Focus starts on Cancel, so Enter never confirms by accident. While `busy` (the
 * choice is running) nothing in it answers and nothing closes it.
 */
export function ActionSheet({
  open,
  onClose,
  title,
  message,
  actions,
  cancelLabel = 'Cancel',
  busy,
  code,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  message?: string;
  actions: ReadonlyArray<{ label: string; onClick: () => void; disabled?: boolean }>;
  cancelLabel?: string;
  busy?: boolean;
  code?: string;
}) {
  const titleId = useId();
  const messageId = useId();
  const phone = useChPhone();
  useSheetKeyboardFit(open);
  const { ref, retainContent } = useDialogLifetime(open, { focusSelector: '.ch-fsheet-act__cancel', direction: phone ? 'bottom' : 'center', grow: true });
  const close = () => {
    if (!busy) onClose();
  };
  const inStack = useContext(HeldSheetsContext) !== null;
  useSheetBack(open && !inStack, close);
  const dim = useBackdropDismiss(ref, close);
  return (
    // The click is only the backdrop dismiss, for a press that began on the dim; the keyboard path is Esc (onCancel).
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog data-ctl="CTL-P000-017"
      ref={ref}
      role="alertdialog"
      className="ch-fsheet-act"
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
      data-ch-code={code}
      onCancel={(e) => {
        // React carries a dialog's cancel up its own tree: Escape in a pop-up opened from this one (or a file picker's own
        // cancel) is not for this one. Shot entry keeps today's behavior.
        if (e.target !== e.currentTarget && !onShotEntryPage()) return;
        e.preventDefault();
        close();
      }}
      onPointerDown={dim.onPointerDown}
      onClick={dim.onClick}
    >
      {retainContent(open && (
        <>
          <div className="ch-fsheet-act__card">
            <div className="ch-fsheet-act__msg">
              <b id={titleId}>{title}</b>
              {message && <span id={messageId}>{message}</span>}
            </div>
            {actions.map((a) => (
              <button
                data-ctl="CTL-P000-018"
                key={a.label}
                type="button"
                className="ch-fsheet-act__btn is-danger"
                // While its action runs the pressed choice keeps the focus: aria-disabled, and a second press does nothing (B1).
                disabled={a.disabled && !busy}
                aria-disabled={busy || undefined}
                aria-busy={busy || undefined}
                onClick={() => {
                  if (!busy) a.onClick();
                }}
              >
                {a.label}
              </button>
            ))}
          </div>
          <button data-ctl="CTL-P000-019" type="button" className="ch-fsheet-act__cancel" aria-disabled={busy || undefined} onClick={close}>
            {cancelLabel}
          </button>
        </>
      ))}
    </dialog>
  );
}

/** The draft of a sheet's fields: it starts from what is saved every time the sheet opens, and is dirty while it differs. */
export function useSheetDraft<T>(saved: T, open: boolean) {
  const [draft, setDraft] = useState(saved);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(saved);
  }
  const dirty = open && JSON.stringify(draft) !== JSON.stringify(saved);
  return { draft, setDraft, dirty };
}
