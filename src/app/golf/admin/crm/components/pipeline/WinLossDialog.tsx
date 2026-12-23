'use client';

import { useId, useState } from 'react';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import type { CompetitorIndex } from '@/lib/crm/competitors';
import type { Coach, CoachStatus } from '../../crm-config';
import { ProductOptions } from '../competitors/AnswerDialog';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

export type WinLossReason =
  | 'price'
  | 'timing'
  | 'competitor'
  | 'no_response'
  | 'budget'
  | 'feature_gap'
  | 'success'
  | 'long_term'
  | 'other';

export interface WinLossSubmission {
  status: CoachStatus;
  reason: WinLossReason;
  /** The reason as it reads on screen, for the coach's history. */
  reasonWords: string;
  /** Which product, when the reason is a competitor and it is known. */
  competitorId: string | null;
  notes: string | null;
}

export type ClosingStatus = 'won' | 'lost' | 'nurture';
/** The stages that ask why before they are saved. */
export const isClosing = (status: CoachStatus | undefined): status is ClosingStatus => status === 'won' || status === 'lost' || status === 'nurture';

const REASONS: Record<ClosingStatus, ReadonlyArray<{ value: WinLossReason; label: string }>> = {
  won: [
    { value: 'success', label: 'Closed via outreach' },
    { value: 'competitor', label: 'Switched from a competitor' },
    { value: 'other', label: 'Other' },
  ],
  lost: [
    { value: 'price', label: 'Price' },
    { value: 'timing', label: 'Bad timing' },
    { value: 'competitor', label: 'Chose a competitor' },
    { value: 'budget', label: 'Budget' },
    { value: 'feature_gap', label: 'Feature gap' },
    { value: 'no_response', label: 'No response' },
    { value: 'other', label: 'Other' },
  ],
  nurture: [
    { value: 'long_term', label: 'Long-term opportunity' },
    { value: 'timing', label: 'Bad timing, ask again later' },
    { value: 'no_response', label: 'No response, keep warm' },
    { value: 'other', label: 'Other' },
  ],
};

const WORDS: Record<ClosingStatus, { title: string; save: string }> = {
  won: { title: 'Mark as Customer', save: 'Mark won' },
  lost: { title: 'Mark as Lost', save: 'Mark lost' },
  nurture: { title: 'Move to Nurture', save: 'Move to nurture' },
};

/** Asks why when a coach is won, lost or put in nurture. Nothing changes until it is saved: Cancel leaves the stage as it was. */
export function WinLossDialog({ coach, newStatus, index, onClose, onSubmit }: {
  coach: Pick<Coach, 'name' | 'school'>;
  newStatus: ClosingStatus;
  /** Null while what schools use isn't known. Then it can't ask which competitor. */
  index?: CompetitorIndex | null;
  onClose: () => void;
  /** Throws words for the screen when it didn't save. */
  onSubmit: (input: WinLossSubmission) => Promise<void> | void;
}) {
  const uid = useId();
  const reasons = REASONS[newStatus];
  // The one golf app this school has now, so nobody has to pick it again.
  const apps = index?.bySchool.get(index.keyOf(coach.school))?.filter((u) => u.product.kind === 'app' && u.word !== 'past') ?? [];
  const only = apps.length === 1 ? apps[0]! : null;
  const known = only?.productId ?? '';
  const [reason, setReason] = useState<WinLossReason>(reasons[0]!.value);
  // Null until he picks one, so what the school uses still fills in when it loads after the dialog opened.
  const [picked, setPicked] = useState<string | null>(null);
  const competitorId = picked ?? known;
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        status: newStatus,
        reason,
        reasonWords: reasons.find((r) => r.value === reason)!.label,
        competitorId: reason === 'competitor' ? competitorId || null : null,
        notes: notes.trim() || null,
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CrmDialog
      title={WORDS[newStatus].title}
      note={`${coach.name}, ${coach.school}`}
      onClose={onClose}
      onSubmit={() => { void submit(); }}
      unsaved={Boolean(notes.trim()) || reason !== reasons[0]!.value || (picked !== null && picked !== known)}
      locked={busy}
      footer={<CrmDialogKeys onCancel={onClose} save={WORDS[newStatus].save} busy={busy} />}
    >
      <div className="space-y-4">
        <CrmField label="Reason" htmlFor={`${uid}-reason`}>
          <NativeSelect id={`${uid}-reason`} value={reason} onChange={(e) => setReason(e.target.value as WinLossReason)} disabled={busy} className="crm-select w-full">
            {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </NativeSelect>
        </CrmField>
        {reason === 'competitor' && index && (
          <CrmField label="Which one?" htmlFor={`${uid}-competitor`} optional>
            <NativeSelect id={`${uid}-competitor`} value={competitorId} onChange={(e) => setPicked(e.target.value)} disabled={busy} className="crm-select w-full">
              <option value="">Not known</option>
              <ProductOptions products={[...index.products.values()]} />
            </NativeSelect>
            {only && competitorId === known && (
              <p className="mt-1.5 text-sm leading-5 text-text-secondary">
                {only.word === 'confirmed' ? 'Already on this school’s profile, so it’s filled in for you.' : `Filled in from this school’s profile, where it’s only ${only.word}. Saving ${newStatus === 'won' ? 'says they stopped' : 'makes it confirmed'}.`}
              </p>
            )}
          </CrmField>
        )}
        <CrmField label="Notes" htmlFor={`${uid}-notes`} optional>
          <Textarea id={`${uid}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} disabled={busy} />
        </CrmField>
        {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
