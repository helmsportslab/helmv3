'use client';

/** Everyone the CRM must not email: they unsubscribed, bounced, or marked us as spam. */
import { useCallback, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { addSuppression, getSuppressions, removeSuppression } from '@/app/golf/actions/crm-foundations';
import type { EmailSuppression, SuppressionReason } from '@/app/golf/admin/crm/types/foundations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { count } from '../results/numbers';
import { Fold, LoadCard } from '../results/parts';
import { useLoad } from '../results/use-load';
import { CrmConfirm } from '../shell/CrmConfirm';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

const REASONS: ReadonlyArray<{ id: SuppressionReason; label: string }> = [
  { id: 'unsubscribed', label: 'Unsubscribed' },
  { id: 'hard_bounce', label: 'Bounced' },
  { id: 'complained', label: 'Marked us as spam' },
  { id: 'manual', label: 'Added by hand' },
  { id: 'invalid', label: 'Not a real address' },
];
const reasonWords = (id: string) => REASONS.find((r) => r.id === id)?.label ?? id;

export function SuppressionsAdminPanel({ onChanged }: { onChanged?: () => void }) {
  const list = useLoad(useCallback(() => getSuppressions(), []));
  const changed = () => { list.reload(); onChanged?.(); };
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState<SuppressionReason | ''>('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<EmailSuppression | null>(null);
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => new Map(REASONS.map((r) => [r.id, (list.data ?? []).filter((row) => row.reason === r.id).length])), [list.data]);
  const alsoFor = removing && (list.data ?? []).find((row) => row.id !== removing.id && row.email.toLowerCase() === removing.email.toLowerCase());
  const remove = async (row: EmailSuppression) => {
    setBusy(true);
    try {
      const { still } = await removeSuppression(row.id);
      if (still) toast.info('Still blocked', `${row.email}: ${reasonWords(still).toLowerCase()}. That entry is off the list.`);
      else toast.success('They can get email again', row.email);
      setRemoving(null);
      changed();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <LoadCard
        title="Do not email"
        note={list.data ? `${count(list.data.length, 'address', 'addresses')}. No email from the CRM goes to them.` : 'No email from the CRM goes to them.'}
        action={<Button variant="ghost" onClick={() => setAdding(true)} className={CRM_TERTIARY_ACTION_CLASS}>Add</Button>}
        from={list}
        empty="Nobody yet. Anyone who unsubscribes, bounces or marks us as spam is added by itself."
        isEmpty={(all) => all.length === 0}
      >
        {(all) => {
          const wanted = search.trim().toLowerCase();
          const shown = all.filter((row) => (!reason || row.reason === reason) && row.email.toLowerCase().includes(wanted));
          return (
            <>
              <div className="flex flex-wrap gap-2 px-4 pb-3">
                <Input type="search" aria-label="Search addresses" placeholder="Search addresses" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-0 flex-1 basis-48" />
                <NativeSelect aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value as SuppressionReason | '')} className="crm-select">
                  <option value="">Every reason</option>
                  {REASONS.map((r) => <option key={r.id} value={r.id}>{r.label} ({counts.get(r.id) ?? 0})</option>)}
                </NativeSelect>
              </div>
              {shown.length === 0 ? (
                <p className="crm-card__empty">Nobody matches.</p>
              ) : (
                <Fold key={`${wanted}|${reason}`} rows={shown} first={8}>
                  {(rows) => (
                    <ul className="crm-rows crm-rows--under">
                      {rows.map((row) => (
                        <li key={row.id} className="crm-setting flex-nowrap!">
                          <div className="min-w-0 flex-1">
                            <p className="crm-row-name">{row.email}</p>
                            <p className="crm-row-line">{reasonWords(row.reason)}, {format(new Date(row.suppressed_at), 'MMM d, yyyy')}</p>
                          </div>
                          <Button variant="ghost" aria-label={`Allow email to ${row.email}`} onClick={() => setRemoving(row)} className={CRM_TERTIARY_ACTION_CLASS}>Allow</Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Fold>
              )}
            </>
          );
        }}
      </LoadCard>
      {adding && <AddAddress onClose={() => setAdding(false)} onAdded={() => { setAdding(false); changed(); }} />}
      {removing && (
        <CrmConfirm
          title="Allow email again?"
          note={
            <>
              {alsoFor ? `${removing.email} is on the list twice. They stay blocked by the other entry: ${reasonWords(alsoFor.reason).toLowerCase()}.` : `${removing.email} goes back to getting email from the CRM.`}
              {removing.reason === 'unsubscribed' || removing.reason === 'complained' ? ' They asked us to stop, so only do this if they asked to start again.' : removing.reason === 'hard_bounce' ? ' Their address refused the last email, so check it first.' : ''}
            </>
          }
          confirm="Allow"
          busy={busy}
          onClose={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        />
      )}
    </>
  );
}

function AddAddress({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState<SuppressionReason>('manual');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    const address = email.trim().toLowerCase();
    if (!/^[^\s@*%]+@[^\s@*%]+\.[^\s@*%]+$/.test(address)) return setError('Enter one full email address. A whole school can’t be blocked at once.');
    setBusy(true);
    setError(null);
    try {
      await addSuppression({ email: address, reason });
      toast.success('No more email to them', address);
      onAdded();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
    return undefined;
  };
  return (
    <CrmDialog title="Stop emailing someone" onClose={onClose} onSubmit={() => void add()} footer={<CrmDialogKeys onCancel={onClose} save="Stop emailing" busy={busy} disabled={!email.trim()} />}>
      <div className="space-y-4">
        <CrmField label="Email address" htmlFor="stop-email"><Input id="stop-email" type="text" inputMode="email" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="coach@school.edu" /></CrmField>
        <CrmField label="Why" htmlFor="stop-reason">
          <NativeSelect id="stop-reason" value={reason} onChange={(e) => setReason(e.target.value as SuppressionReason)}>
            {REASONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </NativeSelect>
        </CrmField>
        {error && <CrmNotice tone="danger" title="Not added">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
