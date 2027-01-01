'use client';

import { ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react';
import { useId, useState, type ComponentProps, type InputHTMLAttributes, type ReactNode } from 'react';
import { openInAppBrowser } from '../../../lib/in-app-browser';
import { BrassSeat } from '../../../ui/Brass';
import { groupIcon } from '../section-look';
import { Icon } from '../../../ui/Icon';
import { Input } from '../../../ui/Input';
import type { ChInputKind } from '../../../ui/keyboard';
import { PresenceRow } from '../../../ui/ListPresence';
import { Slider } from '../../../ui/Slider';
import type { ChProblem } from '../model';
import { useHydrationGuard } from '../../../lib/use-hydration-guard';
import { SavedMark, SettingSwitch } from '../parts';
import { PickerSheet } from './sheets';

/**
 * The parts of the phone's grouped list (docs/clubhouse/phone/settings.md): on the page a group is coach Home's card (its
 * white head, its rows, its footnote); in a sheet it is a small heading over an inset card of rows.
 */

/** A group of rows: heading, card, footnote. */
export function Group({ id: anchor, title, note, code, saved, busy, children }: { /** For a link that brings the group into view (reveal.ts). */ id?: string; title?: string; note?: ReactNode; code?: string; /** Its rows are still being read. */ busy?: boolean; /** Sliders in it just saved: the heading says so (their own rows are full). */ saved?: boolean; children: ReactNode }) {
  const id = useId();
  const GroupMark = title ? groupIcon(title) : undefined;
  return (
    <PresenceRow as="section" className="ch-setm-group" aria-labelledby={title ? id : undefined} aria-busy={busy || undefined} data-ch-code={code}>
      {title && (
        <div className="ch-setm-ghead">
          {GroupMark && <BrassSeat icon={GroupMark} />}
          <h2 id={id} className="ch-setm-gh">
            {title}
          </h2>
          {saved !== undefined && <SavedMark show={saved} />}
        </div>
      )}
      <div id={anchor} className="ch-setm-card">{children}</div>
      {note && <p className="ch-setm-note">{note}</p>}
    </PresenceRow>
  );
}

/** A value with a word too long to hold whole at large text (an email address): it may break inside the word. */
const valueClass = (value: ReactNode) => 'ch-setm-row__v' + (typeof value === 'string' && value.split(/\s+/).some((w) => w.length > 14) ? ' is-long' : '');

/** A row that opens something: label, what it holds now, a chevron. A destructive one is red and centred, with no chevron. */
export function NavRow({
  label,
  value,
  icon,
  dark,
  chevron = true,
  danger,
  disabled,
  onClick,
  code,
  ariaLabel,
  saved,
  'data-ctl': ctl,
}: {
  label: string;
  value?: ReactNode;
  icon?: LucideIcon;
  /** The dark-green tile (CoachHelm). */
  dark?: boolean;
  chevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  code?: string;
  ariaLabel?: string;
  /** The choice it holds just saved. */
  saved?: boolean;
  'data-ctl'?: string;
}) {
  return (
    // Inside a ListPresence (a term, a reminder time) the row comes and goes in place; anywhere else it is a plain button.
    <PresenceRow as="button" data-ctl={ctl ?? 'CTL-P008-094'}
      type="button"
      className={'ch-setm-row is-nav' + (danger ? ' is-danger' : '') + (icon ? ' has-tile' : '')}
      {...{ disabled }}
      aria-label={ariaLabel}
      data-ch-code={code}
      onClick={onClick}
    >
      {icon && (
        <span className={'ch-setm-tile' + (dark ? ' is-dark' : '')} aria-hidden="true">
          <Icon icon={icon} size={17} />
        </span>
      )}
      <span className="ch-setm-row__l">{label}</span>
      {/* A space, so a screen reader reads "Handicap system USGA Handicap" and not one run-on word. */}
      {value != null && value !== '' && (
        <>
          {' '}
          <span className={valueClass(value)}>{value}</span>
        </>
      )}
      {saved !== undefined && <SavedMark show={saved} />}
      {chevron && !danger && <Icon icon={ChevronRight} size={16} className="ch-setm-chev" />}
    </PresenceRow>
  );
}

/** A row that only tells (Text size follows the iPhone): a label, its value and a line of help. */
export function InfoRow({ label, value, help }: { label: string; value: ReactNode; help?: ReactNode }) {
  return (
    <div className={'ch-setm-row is-info' + (help ? ' has-help' : '')}>
      <span className="ch-setm-row__l">{label}</span> <span className={valueClass(value)}>{value}</span>
      {/* The chevron's slot, empty: a read-only value lines up with its tappable siblings (L-039). */}
      <span className="ch-setm-chev" aria-hidden="true" style={{ width: 16, height: 16 }} />
      {help && <span className="ch-setm-help">{help}</span>}
    </div>
  );
}

/** A row that is a link (Privacy policy, Terms of service). */
export function LinkRow({ label, href, 'data-ctl': ctl }: { label: string; href: string; 'data-ctl'?: string }) {
  return (
    <a data-ctl={ctl ?? 'CTL-P008-095'} className="ch-setm-row is-plain" href={href} target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
      <span className="ch-setm-row__l">{label}</span>
      {/* It leaves the app: the outward arrow in the chevron's place says so before the tap (iPhone pass, 12 Dec 2026). */}
      <Icon icon={ArrowUpRight} size={16} className="ch-setm-chev" />
    </a>
  );
}

/** A row that does something now, with no chevron (Report a problem). */
export function ActionRow({ label, onClick, disabled, 'data-ctl': ctl }: { label: string; onClick: () => void; disabled?: boolean; 'data-ctl'?: string }) {
  return (
    <button data-ctl={ctl ?? 'CTL-P008-096'} type="button" className="ch-setm-row is-plain" disabled={disabled} onClick={onClick}>
      <span className="ch-setm-row__l">{label}</span>
    </button>
  );
}

/**
 * A switch row: the whole row is the switch (tap anywhere toggles). The switch is the design system's, so it keeps the
 * selection tick, `role="switch"`, and the busy and disabled states; a second line explains a state the person needs.
 */
export function SwitchRow({ label, help, saved, ...switchProps }: { label: string; help?: ReactNode; /** It just saved (the quiet Saved by the switch, as on the desk). */ saved?: boolean } & Omit<ComponentProps<typeof SettingSwitch>, 'label' | 'hideLabel'>) {
  return (
    <div className={'ch-setm-row is-sw' + (help ? ' has-help' : '') + (switchProps.disabled ? ' is-dim' : '')}>
      <SettingSwitch label={label} {...switchProps} />
      {saved !== undefined && <SavedMark show={saved} />}
      {help && <span className="ch-setm-help">{help}</span>}
    </div>
  );
}

/** A slider row: the slider keeps the full width under its label and value. */
export function SliderRow(props: ComponentProps<typeof Slider>) {
  return (
    <div className="ch-setm-row is-slider">
      <Slider {...props} />
    </div>
  );
}

/** A row that opens a bottom sheet of choices; choosing one calls `onPick` and closes the sheet. */
export function PickerRow<V extends string>({
  label,
  value,
  options,
  onPick,
  disabled,
  saved,
}: {
  label: string;
  value: V;
  options: ReadonlyArray<{ value: V; label: string }>;
  onPick: (v: V) => void;
  disabled?: boolean;
  /** The choice just saved. */
  saved?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavRow data-ctl="CTL-P008-097" label={label} value={options.find((o) => o.value === value)?.label ?? ''} disabled={disabled} saved={saved} onClick={() => setOpen(true)} />
      <PickerSheet
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        options={options}
        value={value}
        onPick={(v) => {
          setOpen(false);
          if (v !== value) onPick(v);
        }}
      />
    </>
  );
}

/**
 * A field inside a sheet. `inline` puts the label beside the value (a name); otherwise the label sits above it, which
 * fits the longer ones ("Confirm new password"). An error is read with the field.
 */
export function FieldRow({
  id,
  kind,
  label,
  inline,
  error,
  help,
  ...input
}: {
  id: string;
  label: string;
  inline?: boolean;
  error?: ChProblem | null;
  help?: string;
  /** The keyboard the field opens (ui/keyboard.ts). */
  kind: ChInputKind;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'inputMode'>) {
  const described = error || help ? `${id}-h` : undefined;
  // Read-only until hydrated, so text typed into the server markup is never wiped (see Field in ../parts).
  const guard = useHydrationGuard(input.readOnly);
  return (
    <div className="ch-setm-fieldwrap">
      <label className={'ch-setm-row is-field' + (inline ? ' is-inline' : '')} htmlFor={id}>
        <span className="ch-setm-field__l">{label}</span>
        <Input kind={kind} id={id} className="ch-setm-field__i" aria-invalid={error ? true : undefined} aria-describedby={described} {...input} {...guard} />
      </label>
      {(error || help) && (
        <span id={`${id}-h`} className={'ch-setm-field__h' + (error ? ' is-error' : '')} role={error ? 'alert' : undefined} data-ch-code={error?.code}>
          {error?.text || help}
        </span>
      )}
    </div>
  );
}

/** A problem with a form, in the sheet's footnote slot: read as an alert, with its catalog number. */
export function Problem({ problem }: { problem: ChProblem }) {
  return (
    <p className="ch-setm-problem is-error" role="alert" data-ch-code={problem.code}>
      {problem.text}
    </p>
  );
}
