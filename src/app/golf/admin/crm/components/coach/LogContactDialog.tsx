'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/sonner';
import type { Coach } from '../../crm-config';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmSegmented } from '../shell/CrmSegmented';
import { CrmCheck } from '../shell/parts';
import { CONTACT_KINDS, logContact, newDraft, type ContactDraft, type ContactKind } from './log-contact';

/** What happened, and what comes next. One form, whether it is opened from a row or from the coach. */
export function LogContactDialog({ coach, kind = 'email', onClose, onLogged }: {
  coach: Pick<Coach, 'id' | 'name' | 'school' | 'status'>;
  kind?: ContactKind;
  onClose: () => void;
  onLogged: (updates: Partial<Coach>) => void;
}) {
  const uid = useId();
  const [draft, setDraft] = useState<ContactDraft>(() => newDraft(kind));
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<ContactDraft>) => setDraft((d) => ({ ...d, ...change }));
  const note = draft.kind === 'note';

  const save = async () => {
    if (busy || (note && !draft.text.trim())) return;
    setBusy(true);
    try {
      const updates = await logContact(coach, draft);
      toast.success(note ? 'Note saved' : 'Logged');
      onLogged(updates);
      onClose();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
      setBusy(false);
    }
  };

  return (
    <CrmDialog
      title={note ? 'Add a note' : 'Log a contact'}
      note={[coach.name, coach.school].filter(Boolean).join(', ')}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save="Save" busy={busy} disabled={note && !draft.text.trim()} />}
    >
      <CrmSegmented kind="choice" label="What was it?" value={draft.kind} options={CONTACT_KINDS} onChange={(next) => set({ kind: next })} className="justify-self-start" />
      <CrmField label={note ? 'Note' : 'What happened'} htmlFor={`${uid}-text`} optional={!note}>
        <Textarea id={`${uid}-text`} rows={4} maxLength={8000} value={draft.text} onChange={(e) => set({ text: e.target.value })} />
      </CrmField>
      {note ? (
        <CrmCheck label="Keep it at the top" checked={draft.pinned} onChange={(pinned) => set({ pinned })} />
      ) : (
        <CrmField label="Next step" htmlFor={`${uid}-next`} optional>
          <Input id={`${uid}-next`} maxLength={200} value={draft.nextStep} onChange={(e) => set({ nextStep: e.target.value })} placeholder="Send pricing" />
        </CrmField>
      )}
      <CrmField label="Follow up on" htmlFor={`${uid}-date`} optional>
        <Input id={`${uid}-date`} type="date" value={draft.followUp} onChange={(e) => set({ followUp: e.target.value })} />
      </CrmField>
    </CrmDialog>
  );
}
