'use client';

import { useState } from 'react';
import { enrollCoachesInSequence } from '@/app/golf/actions/crm-sequences';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import type { Coach } from '../../crm-config';
import { isSuppressedEmailStatus } from '../../page-contracts';
import { errorText } from '../error-text';
import { count } from '../results/numbers';
import type { CoachList } from '../segments/SavedSegmentsRail';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

/** Someone a sequence could email. The others would only be taken out again when their turn came. */
export const canJoin = (c: Coach) => !!c.email && !isSuppressedEmailStatus(c.email_status) && !c.is_archived && c.status !== 'won' && c.status !== 'lost';

/** Puts everyone on a list into a sequence: the same coaches the list shows on Coaches. People already in it stay where they are. */
export function AddListDialog({ sequenceId, sequenceName, lists, onClose, onAdded }: {
  sequenceId: string;
  sequenceName: string;
  lists: readonly CoachList[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [listId, setListId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = lists.find((l) => l.id === listId);
  const joining = list?.coaches?.filter(canJoin) ?? [];
  const left = (list?.coaches?.length ?? 0) - joining.length;
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const { enrolled, skipped } = await enrollCoachesInSequence({ sequence_id: sequenceId, coach_ids: joining.map((c) => c.id) });
      toast.success(`${count(enrolled, 'coach', 'coaches')} added`, skipped > 0 ? `${count(skipped, 'coach was', 'coaches were')} left out, because they’re already in it, or left it earlier.` : undefined);
      onAdded();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <CrmDialog
      title="Add coaches"
      note={`Everyone on the list joins ${sequenceName}. Nothing is sent yet.`}
      onClose={onClose}
      onSubmit={() => void add()}
      footer={<CrmDialogKeys onCancel={onClose} save={joining.length > 0 ? `Add ${count(joining.length, 'coach', 'coaches')}` : 'Add coaches'} busy={busy} disabled={joining.length === 0} />}
    >
      <div className="space-y-4">
        <CrmField label="List" htmlFor="seq-list">
          <NativeSelect id="seq-list" value={listId} onChange={(e) => setListId(e.target.value)}>
            <option value="">Pick a list</option>
            {lists.map((l) => <option key={l.id} value={l.id} disabled={!l.coaches}>{l.coaches ? `${l.name} (${l.coaches.length.toLocaleString()})` : l.name}</option>)}
          </NativeSelect>
        </CrmField>
        {list?.coaches && (
          <p className="crm-sub">
            {joining.length === 0 ? 'Nobody on it can join. ' : ''}
            {left > 0 && `${count(left, 'coach stays', 'coaches stay')} out: a customer, marked lost, or can’t be emailed.`}
          </p>
        )}
        <p className="crm-sub">For another group, filter Coaches and save it as a list. For a few people, select them there.</p>
        {error && <CrmNotice tone="danger" title="Nobody was added">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
