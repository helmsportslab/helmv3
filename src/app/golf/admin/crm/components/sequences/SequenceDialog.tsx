'use client';

import { useState } from 'react';
import { createSequence, updateSequence, type CrmSequence } from '@/app/golf/actions/crm-sequences';
import { Input } from '@/components/ui/input';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

/** Name a sequence, new or not. Its emails are added on the page. */
export function SequenceDialog({ sequence, onClose, onSaved }: { sequence?: CrmSequence; onClose: () => void; onSaved: (saved: CrmSequence) => void }) {
  const [name, setName] = useState(sequence?.name ?? '');
  const [note, setNote] = useState(sequence?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(
        sequence
          ? await updateSequence(sequence.id, { name: name.trim(), description: note.trim() || null })
          : await createSequence({ name: name.trim(), ...(note.trim() ? { description: note.trim() } : {}) }),
      );
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <CrmDialog
      title={sequence ? 'Rename sequence' : 'New sequence'}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save={sequence ? 'Save' : 'Create'} busy={busy} disabled={!name.trim()} />}
    >
      <div className="space-y-4">
        <CrmField label="Name" htmlFor="seq-name"><Input id="seq-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cold outreach, D2 women" /></CrmField>
        <CrmField label="What it’s for" htmlFor="seq-note" optional><Input id="seq-note" value={note} onChange={(e) => setNote(e.target.value)} /></CrmField>
        {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
