'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { morningIn } from '../today/today-plan';
import { morningOf } from './log-contact';

const WHEN = [
  { days: 1, label: 'Tomorrow' },
  { days: 3, label: 'In 3 days' },
  { days: 7, label: 'In a week' },
  { days: 14, label: 'In 2 weeks' },
  { days: 30, label: 'In a month' },
] as const;

/** When to get back to them. The date is the button that moves it. */
export function NextStepFact({ name, at, onChange }: { name: string; at: string | null; onChange: (at: string | null) => void }) {
  const [picking, setPicking] = useState(false);
  const [day, setDay] = useState('');
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" aria-label={`Follow up with ${name}: ${at ? format(new Date(at), 'MMM d, yyyy') : 'no date'}`} className="crm-facts__key">
            {at ? format(new Date(at), 'MMM d') : 'Set a date'} <IconChevronDown size={14} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="crm-menu">
          {WHEN.map((w) => <DropdownMenuItem key={w.days} onSelect={() => onChange(morningIn(w.days))}>{w.label}</DropdownMenuItem>)}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => { setDay(at ? format(new Date(at), 'yyyy-MM-dd') : ''); setPicking(true); }}>Pick a date</DropdownMenuItem>
          {at && <DropdownMenuItem onSelect={() => onChange(null)}>Clear the date</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {picking && (
        <CrmDialog
          title={`Follow up with ${name}`}
          width="sm"
          onClose={() => setPicking(false)}
          onSubmit={() => { if (day) onChange(morningOf(day)); setPicking(false); }}
          footer={<CrmDialogKeys onCancel={() => setPicking(false)} save="Set the date" disabled={!day} />}
        >
          <CrmField label="Date" htmlFor="next-step-date">
            <Input id="next-step-date" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </CrmField>
        </CrmDialog>
      )}
    </>
  );
}
