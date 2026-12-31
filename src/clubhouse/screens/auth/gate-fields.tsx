'use client';

import { Circle, CircleCheck, Eye, EyeOff } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { useHydrationGuard } from '../../lib/use-hydration-guard';
import { Icon } from '../../ui/Icon';
import { IconSwap } from '../../ui/IconSwap';
import { Input } from '../../ui/Input';
import type { ChInputKind } from '../../ui/keyboard';
import { Tooltip } from '../../ui/Tooltip';
import { passwordRules, passwordScore } from '../onboard/logic';
import { AuthKeyLabel } from './AuthKey';

/**
 * The sign-in panel's field anatomy for the screens beside it (the label over a rounded box, the box ringed when it is
 * the one a refusal names), so a reset password, a staff invitation and the demo entry draw the same field as sign in.
 */
export function GateInput({
  id,
  kind,
  label,
  invalid,
  inputRef,
  trailing,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'inputMode'> & {
  id: string;
  /** The keyboard the field opens (ui/keyboard.ts). */
  kind: ChInputKind;
  label: ReactNode;
  invalid?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Sits inside the box, after the text (the password eye). */
  trailing?: ReactNode;
}) {
  const guard = useHydrationGuard(input.readOnly);
  return (
    <div className="ch-au-field">
      <label className="ch-au-label" htmlFor={id}>
        {label}
      </label>
      <div className="ch-au-input" data-invalid={invalid ? 'true' : undefined}>
        <Input kind={kind} ref={inputRef} id={id} aria-invalid={invalid || undefined} {...input} {...guard} />
        {trailing}
      </div>
    </div>
  );
}

/** A password box with the eye. The two boxes of a new password share one reveal, so `show` is the screen's. */
export function PasswordInput({
  show,
  onToggle,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type' | 'inputMode'> & {
  id: string;
  /** Signing in, or choosing one: the password manager fills the one and offers to make the other. */
  kind: 'password' | 'new-password';
  label: ReactNode;
  invalid?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  show: boolean;
  onToggle: () => void;
}) {
  return (
    <GateInput
      {...props}
      type={show ? 'text' : 'password'}
      trailing={
        <Tooltip>
          <button data-ctl="CTL-P015-044" type="button" className="ch-au-eye" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} aria-controls={props.id} onClick={onToggle}>
            <Icon icon={Eye} size={16} className="ch-au-eye__show" />
            <Icon icon={EyeOff} size={16} className="ch-au-eye__hide" />
          </button>
        </Tooltip>
      }
    />
  );
}

/**
 * What a new password has to be, ticking off as it is typed. The four rules are the server's own (`validatePassword`
 * through `passwordRules`), so a password that ticks every line is never refused for a rule the screen did not show.
 */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  const rules = passwordRules(password);
  return (
    <div className="ch-au-pwrules">
      <div className="ch-au-meter" data-s={passwordScore(password)} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <ul className="ch-au-rules" id={id} aria-label="Password needs">
        {rules.map((r) => (
          <li key={r.label} data-ok={r.ok ? '' : undefined}>
            <IconSwap on={r.ok} off={Circle} onIcon={CircleCheck} size={13} />
            {r.label}
            <span className="ch-au-sr">{r.ok ? ', done' : ', not yet'}</span>
          </li>
        ))}
      </ul>
      {/* One short summary instead of announcing every keystroke. */}
      <p className="ch-au-sr" aria-live="polite">
        {password ? `${rules.filter((r) => r.ok).length} of ${rules.length} requirements met` : ''}
      </p>
    </div>
  );
}

/**
 * The panel's primary key: the label and its working twin in one cell, so going in flight never reflows it. `prehydrate`
 * holds a key only until the page has hydrated and draws it lit meanwhile (ui.css `data-ch-prehydrate`), as Sign in's is:
 * drawn off, it lit itself up a moment after the page appeared.
 */
export function GateKey({ idle, working, busy = false, disabled = false, prehydrate = false, code, onClick, type = 'submit', 'data-ctl': ctl }: { idle: string; working: string; busy?: boolean; disabled?: boolean; prehydrate?: boolean; code?: string; onClick?: () => void; type?: 'submit' | 'button'; 'data-ctl'?: string }) {
  return (
    <div className="ch-au-submit">
      <button data-ctl={ctl ?? 'CTL-P015-045'} type={type} className="ch-btn ch-btn--primary ch-btn--lg" disabled={disabled || prehydrate || busy} data-ch-prehydrate={prehydrate && !disabled && !busy ? '' : undefined} aria-busy={busy || undefined} data-ch-code={busy ? code : undefined} onClick={onClick}>
        <AuthKeyLabel busy={busy} idle={idle} working={working} />
      </button>
    </div>
  );
}

/** A screen waiting on a read: its heading, one line saying what is being checked, and the shape of what is coming so nothing jumps when it arrives. */
export function GateChecking({ title, line, rows = 2, newPassword = false, plate = 0, code }: { title: string; line: string; rows?: number; newPassword?: boolean; plate?: number; code?: string }) {
  return (
    <div className="ch-au-form" role="status" aria-live="polite" data-ch-code={code}>
      <h1>{title}</h1>
      <p className="ch-au-sub">
        {line}
      </p>
      {plate > 0 && (
        <div className="ch-au-plate" aria-hidden="true">
          {Array.from({ length: plate }, (_, i) => (
            <div className="ch-au-plate__row ch-au-ghost__row" key={i}>
              <div>
                {plate > 1 && <span className="ch-au-plate__k">&nbsp;</span>}
                <b>&nbsp;</b>
                <span className="ch-au-plate__s">&nbsp;</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="ch-au-fields ch-au-ghost" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <div className="ch-au-field" key={i}>
            <span className="ch-au-label">&nbsp;</span>
            <div className="ch-au-input" />
            {newPassword && i === (plate ? rows - 1 : 0) && <div className="ch-au-ghost__rules" />}
          </div>
        ))}
        {(rows > 0 || plate > 0) && <div className="ch-au-ghost__key" />}
        {newPassword && <div className="ch-au-ghost__alt" />}
      </div>
    </div>
  );
}
