'use client';

import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useBackdropDismiss, useDialogLifetime } from '../lib/dialog-lifetime';
import { CH_PALETTE_MS } from '../lib/motion';
import { useSheetKeyboardFit } from './sheet-keyboard';
import { onShotEntryPage } from '../lib/shot-entry-page';
import { useSheetBack } from '../lib/sheet-back';
import { useSheetDrag, useSheetMedium } from '../lib/sheet-drag';
import { useSheetResize } from '../lib/sheet-resize';
import { useSheetTitleFlight } from '../lib/sheet-title-flight';
import { useChPhone } from '../lib/use-phone';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';

/**
 * Dialog on the native <dialog> top layer: focus is trapped and Esc closes
 * for free, focus returns to the opener, and Back closes it (lib/sheet-back.ts). Desktop: a centred sheet (radius
 * 20). Phone: a bottom sheet with a grab handle (see ui-controls.css) that
 * follows the finger down from its grab or header and closes past the
 * threshold (CH-1611). With reduced motion it fades and doesn't drag.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  icon,
  width = 520,
  footer,
  action,
  children,
  code,
  initialFocus,
  className,
  detent,
  atRest = false,
  bare = false,
  variant = 'default',
  id,
  fallbackFocus,
  role = 'dialog',
  pop,
  busy = false,
  mediumDetent = false,
  panelClassName,
  titleFrom,
  head = 'default',
}: {
  /**
   * `large`: the redesign's pop-up head (30 Dec 2026): a 22/28 title, the description full width at the top of the body (15/20, so it scrolls at large text),
   * a filled round Close, and 16px sides on the phone. Every remaining screen's pop-ups take it. It is opt-in so a sheet
   * that has not moved yet keeps its look.
   */
  head?: 'default' | 'large';
  /**
   * Option C (owner pick, 2026-12-16): on the phone, the title of the card that opened this sheet (its
   * `data-ch-sheet-title`, this key) flies into the sheet's title as it rises, and back as it drops
   * (lib/sheet-title-flight.ts). Never on the desk, never under Reduce Motion or Animations off.
   */
  titleFrom?: string;
  /**
   * CB-2 (owner pick, 3 Dec 2026): on the phone the sheet has two detents and opens at medium, showing half the screen with
   * the page above it lightly dimmed; dragging up or focusing a text field takes it to large (lib/sheet-drag.ts,
   * useSheetMedium). Its footer stays at the foot of the screen at either. No sheet turns it on now: Calendar's event
   * editor, its one user, went full-page on 6 Dec 2026 (owner: the half-height sheet was hard to see and jumped on the
   * first tap in a field).
   */
  mediumDetent?: boolean;
  /**
   * Its action is running (a delete, a save): Escape, the dim, Close and a drag leave it where it is until the caller says
   * otherwise, as Radix's AlertDialog does while its action is pending (audit 2026-12-03, D4).
   */
  busy?: boolean;
  /** `quick`: in from .96 over 180ms and out over 110ms (motion spec 15 Nov 3.4), as an alert. `palette`: the ⌘K palette's
   * own beat, in from .98 within 100ms with its dim (`--ch-dur-palette`, CH_PALETTE_MS) and out over 110ms on ease-out
   * (motion audit 2026-12-03, decision 1); its panel alone moves, never its rows. */
  pop?: 'quick' | 'palette';
  /** An extra class on the panel, the element that moves (the palette's `ch-cmd-panel`, which the motion gate knows). */
  panelClassName?: string;
  /** `alertdialog`: a question that interrupts (a delete), read out as an alert; pass `initialFocus` on its safe choice (S3.6). */
  role?: 'dialog' | 'alertdialog';
  /** The dialog's id, for a control's `aria-controls` (the dialog element is always mounted, open or not). */
  id?: string;
  /** Where focus goes on close when the opener has gone or sits in something inert (lib/dialog-lifetime.ts). */
  fallbackFocus?: () => HTMLElement | null;
  /** `messages`: the Messages sheet's drag feel (closes past one third of its height, `sqrt` rubber band). Default: every other sheet as it was. */
  variant?: 'default' | 'messages';
  /** The panel draws its own head and Close: the title stays for assistive tech, and there's no second Close to tab to (TEAM-19). */
  bare?: boolean;
  /** A control in the head beside Close (the course picker's Add a course). */
  action?: ReactNode;
  /** Catalog number (docs/clubhouse/catalog). */
  code?: string;
  /** An extra class on the dialog (a lane's own sheet). */
  className?: string;
  /** A selector inside the sheet that takes focus as it opens instead of the heading (a new item's first field). */
  initialFocus?: string;
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  width?: number;
  footer?: ReactNode;
  children?: ReactNode;
  /** A fixed phone height as a share of the screen (0.9, 0.74, 0.62), capped at 92dvh. Absent: content height, as every other sheet. */
  detent?: number;
  /** Opened by a link: on screen at its resting place with no rise (classes-roster-home 07 M-CRH-46). */
  atRest?: boolean;
}) {
  const titleId = useId();
  useSheetKeyboardFit(open);
  const descriptionId = useId();
  const phone = useChPhone();
  const { ref, reduced, retainContent } = useDialogLifetime(open, {
    direction: phone ? 'bottom' : 'center', surfaceSelector: '.ch-modal__panel',
    // The heading takes focus as the sheet opens, not the Close key: a tap-opened sheet shows no ring on Close, and
    // VoiceOver starts on the title (P001 shared finding). Tab goes on to Close and the rest.
    focusSelector: initialFocus ?? '.ch-modal__titles h2',
    atRest,
    fallbackFocus,
    pop: pop === 'quick' || pop === 'palette' || role === 'alertdialog' ? 'quick' : 'dialog',
    scrimInMs: pop === 'palette' ? CH_PALETTE_MS : undefined,
    // A desk dialog grows out of the key that opened it (lib/dialog-origin.ts); the palette and an alert open from centre.
    grow: !pop && role !== 'alertdialog',
  });
  const drag = useSheetDrag(ref, onClose, { enabled: phone && !busy, reduced, variant });
  useSheetMedium(ref, { open, enabled: phone && mediumDetent, reduced });
  // After useDialogLifetime, so it measures the sheet once it has opened or started to drop. Not gated on `titleFrom`:
  // a caller clears it as the sheet closes (Calendar's selection), and the way back still flies.
  useSheetTitleFlight(ref, open, titleFrom, { enabled: phone && !bare });
  useSheetResize(ref, { open, phone, reduced });
  const close = () => {
    if (!busy) onClose();
  };
  useSheetBack(open, close);
  const dim = useBackdropDismiss(ref, close);

  return (
    // The click is only the backdrop dismiss; the keyboard path is Esc, which <dialog> handles through onCancel.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog data-ctl="CTL-P000-022"
      ref={ref}
      id={id}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      className={'ch-modal' + (head === 'large' ? ' ch-modal--large' : '') + (className ? ` ${className}` : '')}
      data-ch-code={code}
      data-ch-detent={detent ? '' : undefined}
      data-ch-at-rest={atRest ? '' : undefined}
      data-ch-pop={pop}
      style={{ ['--ch-modal-w' as string]: `${width}px`, ...(detent ? { ['--ch-modal-detent' as string]: `${detent * 100}dvh` } : {}) }}
      // Always opened with showModal (dialog-lifetime.ts), which already makes it modal; said outright too, for the readers that
      // only trust the attribute (audit 2026-12-02, finding 7).
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        // React carries a dialog's cancel up its own tree: Escape in a pop-up opened from this one (or a file picker's own
        // cancel) is not for this one. Shot entry keeps today's behavior.
        if (e.target !== e.currentTarget && !onShotEntryPage()) return;
        e.preventDefault();
        close();
      }}
      // Outside dismissal is decided where the press began (useBackdropDismiss).
      onPointerDown={dim.onPointerDown}
      onClick={dim.onClick}
    >
      {retainContent(open && (
        <div className={'ch-modal__panel' + (panelClassName ? ` ${panelClassName}` : '')}>
          <div data-ctl="CTL-P000-023" className="ch-grab" aria-hidden="true" onPointerDown={drag.onPointerDown} />
          {/* A header, so the phone's chrome rules (no text selection under a drag) apply, but no second banner landmark. */}
          {bare ? (
            <h2 id={titleId} tabIndex={-1} className="ch-sr-only">
              {title}
            </h2>
          ) : (
          <header data-ctl="CTL-P000-024" className="ch-modal__head" role="none" onPointerDown={drag.onPointerDown}>
            {icon && (
              <span className="ch-modal__icon ch-well-soft">
                <Icon icon={icon} size={17} />
              </span>
            )}
            <div className="ch-modal__titles">
              <h2 id={titleId} tabIndex={-1}>
                {title}
              </h2>
              {description && head !== 'large' && <p id={descriptionId}>{description}</p>}
            </div>
            {action && <div className="ch-modal__action">{action}</div>}
            <Tooltip label="Close" shortcut={['Esc']}>
              <button data-ctl="CTL-P000-025" type="button" className="ch-btn ch-btn--ghost ch-iconbtn ch-btn--sm ch-modal__close" aria-label="Close" aria-disabled={busy || undefined} onClick={close}>
                <Icon icon={X} size={17} />
              </button>
            </Tooltip>
          </header>
          )}
          {(children || (head === 'large' && !bare && description)) && (
            <div className="ch-modal__body">
              {head === 'large' && !bare && description && (
                <p id={descriptionId} className="ch-modal__desc">
                  {description}
                </p>
              )}
              {children}
            </div>
          )}
          {footer && (
            <footer className="ch-modal__foot" data-ch-sheet-pin={mediumDetent ? '' : undefined}>
              {footer}
            </footer>
          )}
        </div>
      ))}
    </dialog>
  );
}
