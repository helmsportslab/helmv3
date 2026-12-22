import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
  /** The exact date, or what it was. */
  note?: ReactNode;
}

/** Two or three facts side by side on one card, split by hairlines. */
export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="crm-card crm-facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd className="crm-facts__value">{fact.value}</dd>
          {fact.note && <dd className="crm-facts__note">{fact.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
