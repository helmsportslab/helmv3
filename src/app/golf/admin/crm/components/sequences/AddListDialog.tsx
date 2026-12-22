'use client';

import { useCallback, useState } from 'react';
import { listSegments } from '@/app/golf/actions/crm-foundations';
import { enrollSegmentInSequence } from '@/app/golf/actions/crm-sequences';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { errorText } from '../error-text';
import { count } from '../results/parts';
import { useLoad } from '../results/use-load';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

/** Puts everyone on a saved list into a sequence. People already in it stay where they are. */
export function AddListDialog({ sequenceId, sequenceName, onClose, onAdded }: { sequenceId: string; sequenceName: string; onClose: () => void; onAdded: () => void }) {
  const lists = useLoad(useCallback(() => listSegments(), []));
  const [listId, setListId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const { enrolled, skipped } = await enrollSegmentInSequence({ sequence_id: sequenceId, segment_id: listId });
      toast.success(`${count(enrolled, 'coach', 'coaches')} added`, skipped > 0 ? `${count(skipped, 'coach was', 'coaches were')} left out, because they’re already in it or can’t be emailed.` : undefined);
      onAdded();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const none = lists.data?.length === 0;
  return (
    <CrmDialog
      title="Add a saved list"
      note={`Everyone on the list joins ${sequenceName}. Nothing is sent yet.`}
      onClose={onClose}
      onSubmit={() => void add()}
      footer={<CrmDialogKeys onCancel={onClose} save="Add coaches" busy={busy} disabled={!listId} />}
    >
      <div className="space-y-4">
        {none ? (
          <p className="text-[15px] leading-[22px] text-text-secondary">You have no saved lists yet. Filter Coaches, press + beside Saved lists, then come back.</p>
        ) : (
          <CrmField label="Saved list" htmlFor="seq-list">
            <NativeSelect id="seq-list" value={listId} disabled={!lists.data} onChange={(e) => setListId(e.target.value)}>
              <option value="">{lists.data ? 'Pick a list' : 'Loading'}</option>
              {lists.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </NativeSelect>
          </CrmField>
        )}
        {(error ?? lists.error) && <CrmNotice tone="danger" title={error ? 'Nobody was added' : 'Couldn’t load your lists'}>{error ?? lists.error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
