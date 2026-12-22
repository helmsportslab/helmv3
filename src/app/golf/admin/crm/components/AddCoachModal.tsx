'use client';

import { useId, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { escapeLikePattern } from '@/lib/utils/escape-like';
import { InlineNotice } from '@/components/fairway';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PRIORITY_CONFIG, STATUS_CONFIG, type CoachStatus } from '../crm-config';
import { clean, CoachFields, orNull, type CoachForm } from './coach/coach-fields';
import { ALL_STAGES } from './coaches/StageMenu';
import { errorText } from './error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from './shell/CrmDialog';

const BLANK: CoachForm = { name: '', title: 'Head Coach', email: '', phone: '', school: '', conference: '', division: 'D3', program: 'both' };

export function AddCoachModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const uid = useId();
  const [form, setForm] = useState(BLANK);
  const [status, setStatus] = useState<CoachStatus>('new_lead');
  const [priority, setPriority] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const coach = clean(form);
    if (busy || !coach.name || !coach.school) return;
    setBusy(true);
    setError(null);
    try {
      const db = createClient();
      if (coach.email) {
        const { data, error: readError } = await db.from('crm_coaches').select('name, school, is_archived').ilike('email', escapeLikePattern(coach.email)).limit(1);
        if (readError) throw readError;
        const same = data[0];
        if (same) {
          setError(`${same.name} at ${same.school} already has this email${same.is_archived ? ', and is archived' : ''}.`);
          return;
        }
      }
      const { error: insertError } = await db.from('crm_coaches').insert({ ...coach, status, priority, notes: orNull(notes) });
      if (insertError) throw insertError;
      onSuccess();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CrmDialog
      title="Add a coach"
      onClose={onClose}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save="Add coach" busy={busy} disabled={!form.name.trim() || !form.school.trim()} />}
    >
      {error && <InlineNotice tone="danger" title="Not added">{error}</InlineNotice>}
      <CoachFields uid={uid} form={form} set={(change) => setForm((f) => ({ ...f, ...change }))} />
      <div className="grid grid-cols-2 gap-3">
        <CrmField label="Stage" htmlFor={`${uid}-stage`}>
          <NativeSelect id={`${uid}-stage`} value={status} onChange={(e) => setStatus(e.target.value as CoachStatus)} className="crm-select w-full">
            {ALL_STAGES.map((s) => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
          </NativeSelect>
        </CrmField>
        <CrmField label="Priority" htmlFor={`${uid}-priority`}>
          <NativeSelect id={`${uid}-priority`} value={priority} onChange={(e) => setPriority(Number(e.target.value))} className="crm-select w-full">
            {[0, 1, 2].map((p) => <option key={p} value={p}>{PRIORITY_CONFIG[p]!.label}</option>)}
          </NativeSelect>
        </CrmField>
      </div>
      <CrmField label="About them" htmlFor={`${uid}-notes`} optional>
        <Textarea id={`${uid}-notes`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </CrmField>
    </CrmDialog>
  );
}
