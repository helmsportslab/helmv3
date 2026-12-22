'use client';

import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import type { Coach, Division, ProgramType } from '../../crm-config';
import { divisionWords } from '../coaches/coach-words';
import { CrmField } from '../shell/CrmDialog';

/** What both "Add a coach" and "Edit coach" ask for. Text is kept as typed; `clean` trims it on the way out. */
export interface CoachForm {
  name: string;
  title: string;
  email: string;
  phone: string;
  school: string;
  conference: string;
  division: string;
  program: string;
}

export const formOf = (coach: Coach): CoachForm => ({
  name: coach.name,
  title: coach.title ?? '',
  email: coach.email ?? '',
  phone: coach.phone ?? '',
  school: coach.school,
  conference: coach.conference ?? '',
  division: coach.division,
  program: coach.program,
});

export const orNull = (text: string) => text.trim() || null;

export const clean = (form: CoachForm) => ({
  name: form.name.trim(),
  title: orNull(form.title),
  email: orNull(form.email),
  phone: orNull(form.phone),
  school: form.school.trim(),
  conference: form.conference.trim(),
  division: form.division as Division,
  program: form.program as ProgramType,
});

/** The ncaa_division values. A sub-division is offered only to a coach who already has one. */
const DIVISIONS = ['D1', 'D2', 'D3', 'NAIA', 'JUCO'];
const PROGRAMS: ReadonlyArray<[ProgramType, string]> = [['both', 'Men’s and women’s'], ['mens', 'Men’s'], ['womens', 'Women’s']];

export function CoachFields({ uid, form, set }: { uid: string; form: CoachForm; set: (change: Partial<CoachForm>) => void }) {
  const text = (key: keyof CoachForm, label: string, extra: { type?: string; required?: boolean; placeholder?: string; optional?: boolean } = {}): ReactNode => (
    <CrmField label={label} htmlFor={`${uid}-${key}`} optional={extra.optional}>
      <Input id={`${uid}-${key}`} type={extra.type ?? 'text'} required={extra.required} placeholder={extra.placeholder} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </CrmField>
  );
  return (
    <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
      {text('name', 'Name', { required: true })}
      {text('title', 'Title', { optional: true })}
      {text('email', 'Email', { type: 'email', optional: true })}
      {text('phone', 'Office phone', { type: 'tel', optional: true })}
      {text('school', 'School', { required: true })}
      {text('conference', 'Conference', { optional: true })}
      <CrmField label="Division" htmlFor={`${uid}-division`}>
        <NativeSelect id={`${uid}-division`} value={form.division} onChange={(e) => set({ division: e.target.value })} className="crm-select w-full">
          {[...new Set([...DIVISIONS, form.division])].map((d) => <option key={d} value={d}>{divisionWords(d)}</option>)}
        </NativeSelect>
      </CrmField>
      <CrmField label="Program" htmlFor={`${uid}-program`}>
        <NativeSelect id={`${uid}-program`} value={form.program} onChange={(e) => set({ program: e.target.value })} className="crm-select w-full">
          {PROGRAMS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </CrmField>
    </div>
  );
}
