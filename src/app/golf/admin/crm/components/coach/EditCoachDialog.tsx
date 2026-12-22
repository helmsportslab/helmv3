'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Coach } from '../../crm-config';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { clean, CoachFields, formOf, orNull } from './coach-fields';

const MORE = [
  ['current_software', 'Software they use'],
  ['decision_timeline', 'When they’ll decide'],
  ['budget_range', 'Budget'],
  ['best_contact_method', 'Best way to reach them'],
  ['best_contact_time', 'Best time'],
  ['timezone', 'Time zone'],
] as const;

/** Everything on file about a coach that isn't their stage, owner or history. */
export function EditCoachDialog({ coach, onClose, onSave }: { coach: Coach; onClose: () => void; onSave: (updates: Partial<Coach>) => void }) {
  const uid = useId();
  const [form, setForm] = useState(() => formOf(coach));
  const [more, setMore] = useState(() => Object.fromEntries(MORE.map(([key]) => [key, coach[key] ?? ''])) as Record<(typeof MORE)[number][0], string>);
  const [teamSize, setTeamSize] = useState(coach.team_size?.toString() ?? '');
  const [notes, setNotes] = useState(coach.notes ?? '');
  const [internal, setInternal] = useState(coach.internal_comments ?? '');
  const ready = form.name.trim() !== '' && form.school.trim() !== '';

  const save = () => {
    if (!ready) return;
    const size = Number.parseInt(teamSize, 10);
    onSave({
      ...clean(form),
      ...(Object.fromEntries(MORE.map(([key]) => [key, orNull(more[key])])) as Partial<Coach>),
      team_size: Number.isFinite(size) ? size : null,
      notes: orNull(notes),
      internal_comments: orNull(internal),
    });
    onClose();
  };

  return (
    <CrmDialog title="Edit coach" onClose={onClose} onSubmit={save} footer={<CrmDialogKeys onCancel={onClose} save="Save" disabled={!ready} />}>
      <CoachFields uid={uid} form={form} set={(change) => setForm((f) => ({ ...f, ...change }))} />
      <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
        <CrmField label="Players on the team" htmlFor={`${uid}-size`} optional>
          <Input id={`${uid}-size`} type="number" min={0} inputMode="numeric" value={teamSize} onChange={(e) => setTeamSize(e.target.value)} />
        </CrmField>
        {MORE.map(([key, label]) => (
          <CrmField key={key} label={label} htmlFor={`${uid}-${key}`} optional>
            <Input id={`${uid}-${key}`} value={more[key]} onChange={(e) => setMore((m) => ({ ...m, [key]: e.target.value }))} />
          </CrmField>
        ))}
      </div>
      <CrmField label="About them" htmlFor={`${uid}-notes`} optional>
        <Textarea id={`${uid}-notes`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </CrmField>
      <CrmField label="Internal comments" htmlFor={`${uid}-internal`} optional>
        <Textarea id={`${uid}-internal`} rows={2} value={internal} onChange={(e) => setInternal(e.target.value)} />
      </CrmField>
    </CrmDialog>
  );
}
