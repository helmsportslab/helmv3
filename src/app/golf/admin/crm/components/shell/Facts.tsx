import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
  /** The exact date, or what it was. */
  note?: ReactNode;
}

/** Two or three facts side by side on one card, split by hairlines, with whatever else is worth knowing under them. */
export function Facts({ facts, more }: { facts: Fact[]; more?: ReactNode }) {
  const row = (
    <dl className={more ? 'crm-facts' : 'crm-card crm-facts'}>
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd className="crm-facts__value">{fact.value}</dd>
          {fact.note && <dd className="crm-facts__note">{fact.note}</dd>}
        </div>
      ))}
    </dl>
  );
  return more ? <div className="crm-card">{row}{more}</div> : row;
}
