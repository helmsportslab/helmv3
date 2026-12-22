'use client';

/**
 * The three DNS records that let other mail servers trust what is sent from Gmail in Helm's name. It runs whether or not
 * sending through Gmail is switched on (getDomainAuthStatus checks for an admin itself).
 */
import { useEffect, useState } from 'react';
import { getDomainAuthStatus } from '@/app/golf/actions/crm-gmail-send';
import type { DomainAuthResult } from '@/lib/crm/domain-auth-check';
import { cn } from '@/lib/utils';
import { CrmCard } from '../shell/parts';

export function DomainAuthCard() {
  const [status, setStatus] = useState<{ checked: boolean; result?: DomainAuthResult } | null>(null);
  useEffect(() => {
    let live = true;
    getDomainAuthStatus()
      .then((r) => { if (live) setStatus(r); })
      .catch(() => { if (live) setStatus({ checked: false }); });
    return () => { live = false; };
  }, []);

  // Nothing to say without a domain to check.
  if (!status?.checked || !status.result) return null;
  const { domain, spf, dkim, dmarc, ok } = status.result;
  const rows = [
    { label: 'SPF', does: 'Says who may send', check: spf },
    { label: 'DKIM', does: 'Signs each email', check: dkim },
    { label: 'DMARC', does: 'Says what to do with fakes', check: dmarc },
  ];
  return (
    <CrmCard
      title="Sender checks"
      note={`For ${domain}, when you send from Gmail. Resend checks its own domain in the Resend dashboard.`}
      action={<span className={cn('text-sm font-semibold', ok ? 'text-accent-700' : 'text-fw-warning-ink')}>{ok ? 'Authenticated' : 'Needs attention'}</span>}
    >
      <ul className="crm-rows">
        {rows.map(({ label, does, check }) => (
          <li key={label} className="flex min-h-14 items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold leading-5 text-text-primary">{label}</span>
              <span className="crm-row-line whitespace-normal">{does}. <span>{check.detail}</span></span>
            </span>
            <span className={cn('crm-row-when self-center', !check.ok && 'crm-late')}>{check.ok ? 'Set up' : 'Missing or wrong'}</span>
          </li>
        ))}
      </ul>
    </CrmCard>
  );
}
