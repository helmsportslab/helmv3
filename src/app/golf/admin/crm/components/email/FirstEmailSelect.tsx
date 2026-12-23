'use client';

import { NativeSelect } from '@/components/ui/native-select';
import { starterById } from '@/lib/crm/starter-templates';
import { TemplateOptions } from '../templates/TemplateOptions';
import { useEmailKit } from './email-kit';

/** The email a coach nobody has written to gets, unless you pick another as you write. Remembered on this device. */
export function FirstEmailSelect() {
  const { templates, first, setFirst } = useEmailKit();
  return (
    <NativeSelect aria-label="First email to use" value={first ?? ''} onChange={(e) => setFirst(e.target.value || null)} className="crm-select max-w-[240px]">
      <option value="">{starterById('first-email')!.name}, ready-written</option>
      <TemplateOptions templates={templates.data} />
    </NativeSelect>
  );
}
