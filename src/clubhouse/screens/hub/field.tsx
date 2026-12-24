'use client';

import type { ReactNode } from 'react';

/** A labelled field. `optional` adds the shared Optional tag (controls.css); a refused save's message is read out at once. */
export function Field({
  label,
  error,
  errorCode,
  children,
  id,
  optional = false,
}: {
  label: string;
  error?: string | null;
  errorCode?: string;
  children: ReactNode;
  id: string;
  optional?: boolean;
}) {
  return (
    <div className="ch-field">
      <label className="ch-field__label" htmlFor={id}>
        {label}
        {optional && (
          <>
            {' '}
            <span className="ch-field__opt">Optional</span>
          </>
        )}
      </label>
      {children}
      {error && (
        <span className="ch-field__help is-error" id={`${id}-err`} role="alert" data-ch-code={errorCode}>
          {error}
        </span>
      )}
    </div>
  );
}
