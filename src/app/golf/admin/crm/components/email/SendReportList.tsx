'use client';

import { Fold } from '../results/parts';
import type { SendReport } from './send-mail';

const WORDS = { failed: 'Failed', skipped: 'Skipped', sent: 'Sent' } as const;
const ORDER = { failed: 0, skipped: 1, sent: 2 } as const;

/** What happened to each email, the ones that didn't go first. */
export function SendReportList({ report }: { report: SendReport }) {
  const rows = [...report.details].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  if (rows.length === 0) return null;
  return (
    <Fold rows={rows} first={8}>
      {(shown) => (
        <ul className="divide-y divide-border-subtle">
          {shown.map((d, i) => (
            <li key={`${d.email}-${i}`} className="flex items-baseline gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="crm-row-name block">{d.name}</span>
                <span className="crm-row-line">{d.reason && d.status !== 'sent' ? d.reason : d.email}</span>
              </span>
              <span className={d.status === 'sent' ? 'crm-row-when' : 'crm-row-when crm-late'}>{WORDS[d.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </Fold>
  );
}
