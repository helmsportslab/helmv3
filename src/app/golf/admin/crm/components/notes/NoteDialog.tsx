'use client';

import { useId, useState } from 'react';
import { updateCoachNote } from '@/app/golf/actions/crm-foundations';
import { InlineNotice } from '@/components/fairway';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { NoteKind, TimelineItem } from '../../types/foundations';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmCheck } from '../shell/parts';

const KINDS: ReadonlyArray<[NoteKind, string]> = [
  ['note', 'Note'],
  ['call_log', 'Call'],
  ['meeting_summary', 'Meeting'],
  ['internal', 'Internal'],
];

/** The note behind a history row. */
export const noteId = (item: TimelineItem) => item.id.replace(/^note-/, '');

export function NoteDialog({ item, onClose, onSaved }: { item: TimelineItem; onClose: () => void; onSaved: () => void }) {
  const uid = useId();
  const [body, setBody] = useState(item.body ?? '');
  const [kind, setKind] = useState(item.type as NoteKind);
  const [pinned, setPinned] = useState(item.metadata.is_pinned === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateCoachNote(noteId(item), { body: body.trim(), kind, is_pinned: pinned });
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <CrmDialog
      title="Edit note"
      onClose={onClose}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save="Save" busy={busy} disabled={!body.trim()} />}
    >
      {error && <InlineNotice tone="danger" title="That didn’t save">{error}</InlineNotice>}
      <CrmField label="Note" htmlFor={`${uid}-body`}>
        <Textarea id={`${uid}-body`} rows={6} maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} />
      </CrmField>
      <CrmField label="Kind" htmlFor={`${uid}-kind`}>
        <NativeSelect id={`${uid}-kind`} value={kind} onChange={(e) => setKind(e.target.value as NoteKind)} className="crm-select">
          {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </CrmField>
      <CrmCheck label="Keep it at the top" checked={pinned} onChange={setPinned} />
    </CrmDialog>
  );
}
