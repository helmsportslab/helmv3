'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Coach } from '../../crm-config';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { clean, CoachFields, formOf, orNull, type CoachForm } from './coach-fields';

const MORE = [
  ['cell_phone', 'Cell phone'],
  ['current_software', 'Software they use'],
  ['decision_timeline', 'When they’ll decide'],
  ['budget_range', 'Budget'],
  ['best_contact_method', 'Best way to reach them'],
  ['best_contact_time', 'Best time'],
  ['timezone', 'Time zone'],
] as const;

interface Form extends CoachForm, Record<(typeof MORE)[number][0], string> {
  team_size: string;
  notes: string;
  internal_comments: string;
}

/** Fields the coach list leaves out, so they arrive after the panel opens. */
const LATE: ReadonlySet<keyof Form> = new Set<keyof Form>(['cell_phone', 'budget_range', 'best_contact_method', 'best_contact_time', 'timezone', 'internal_comments']);

export type DetailsState = 'loading' | 'ready' | 'failed';

const formFor = (coach: Coach): Form => ({
  ...formOf(coach),
  ...(Object.fromEntries(MORE.map(([key]) => [key, coach[key] ?? ''])) as Pick<Form, (typeof MORE)[number][0]>),
  team_size: coach.team_size?.toString() ?? '',
  notes: coach.notes ?? '',
  internal_comments: coach.internal_comments ?? '',
});

/**
 * Everything on file about a coach that isn't their stage, owner or history. It holds only what was typed, over the
 * live record, and saves only what changed: a field that hasn't loaded can be neither shown as empty nor emptied.
 */
export function EditCoachDialog({ coach, details, onClose, onSave }: { coach: Coach; details: DetailsState; onClose: () => void; onSave: (updates: Partial<Coach>) => void }) {
  const uid = useId();
  const [typed, setTyped] = useState<Partial<Form>>({});
  const saved = formFor(coach);
  const form: Form = { ...saved, ...typed };
  const set = (change: Partial<Form>) => setTyped((t) => ({ ...t, ...change }));
  const ready = form.name.trim() !== '' && form.school.trim() !== '';

  const save = () => {
    if (!ready) return;
    const size = Number.parseInt(form.team_size, 10);
    const all: Partial<Coach> = {
      ...clean(form),
      ...(Object.fromEntries(MORE.map(([key]) => [key, orNull(form[key])])) as Partial<Coach>),
      team_size: Number.isFinite(size) ? size : null,
      notes: orNull(form.notes),
      internal_comments: orNull(form.internal_comments),
    };
    const changed = Object.fromEntries(Object.entries(all).filter(([key]) => form[key as keyof Form] !== saved[key as keyof Form])) as Partial<Coach>;
    if (Object.keys(changed).length > 0) onSave(changed);
    onClose();
  };

  /** A field with no value yet says so, and can't be typed in. */
  const late = (key: keyof Form) => (LATE.has(key) && details !== 'ready' ? { disabled: true, placeholder: details === 'loading' ? 'Loading' : 'Didn’t load' } : {});

  return (
    <CrmDialog title="Edit coach" onClose={onClose} onSubmit={save} footer={<CrmDialogKeys onCancel={onClose} save="Save" disabled={!ready} />}>
      <CoachFields uid={uid} form={form} set={set} />
      <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
        <CrmField label="Players on the team" htmlFor={`${uid}-size`} optional>
          <Input id={`${uid}-size`} type="number" min={0} inputMode="numeric" value={form.team_size} onChange={(e) => set({ team_size: e.target.value })} />
        </CrmField>
        {MORE.map(([key, label]) => (
          <CrmField key={key} label={label} htmlFor={`${uid}-${key}`} optional>
            <Input id={`${uid}-${key}`} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...late(key)} />
          </CrmField>
        ))}
      </div>
      <CrmField label="About them" htmlFor={`${uid}-notes`} optional>
        <Textarea id={`${uid}-notes`} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </CrmField>
      <CrmField label="Internal comments" htmlFor={`${uid}-internal`} optional>
        <Textarea id={`${uid}-internal`} rows={2} value={form.internal_comments} onChange={(e) => set({ internal_comments: e.target.value })} {...late('internal_comments')} />
      </CrmField>
    </CrmDialog>
  );
}
