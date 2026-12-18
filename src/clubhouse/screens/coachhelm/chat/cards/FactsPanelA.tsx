'use client';

import type { ReactNode } from 'react';

/**
 * Option A's facts panel (design "Asks to add an event"): the four things a coach checks before an event is added, each on its
 * own ruled row with the label at the left, the value in the middle, and a green Edit where the row can be changed. Whatever
 * else the card shows (the week, the notice each player gets) waits behind Details.
 */
export interface PanelRow {
  label: string;
  value: ReactNode;
  /** Present when the row can be changed: the key's own handler (a time sheet, or the edit form). */
  onEdit?: () => void;
  /** What the Edit key says to a screen reader ("Edit when"). */
  editLabel?: string;
  ctl?: string;
}

export function FactsPanelA({ rows }: { rows: readonly PanelRow[] }) {
  return (
    <dl className="ch-akc-panel">
      {rows.map((r) => (
        <div key={r.label} className="ch-akc-panel__row">
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
          {r.onEdit && (
            <button data-ctl={r.ctl} type="button" className="ch-akc-panel__edit" aria-label={r.editLabel ?? `Edit ${r.label.toLowerCase()}`} onClick={r.onEdit}>
              Edit
            </button>
          )}
        </div>
      ))}
    </dl>
  );
}
