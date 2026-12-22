'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { findCoaches } from '../CrmCommandPalette';
import { CrmAvatar } from './parts';

export interface PickableCoach { id: string; name: string; school: string; email?: string | null }

/** Type a name, a school or an address, and pick the coach. */
export function CoachPicker<C extends PickableCoach>({ id, coaches, suggested = [], verb, disabled, onPick, className }: {
  /** The search box, for its label. */
  id: string;
  coaches: readonly C[];
  /** Shown until something is typed. */
  suggested?: readonly PickableCoach[];
  /** What picking does, at the end of each row: "File". */
  verb?: string;
  disabled?: boolean;
  onPick: (coach: PickableCoach) => void;
  className?: string;
}) {
  const [typed, setTyped] = useState('');
  const found = useMemo(() => findCoaches(coaches, typed, 6), [coaches, typed]);
  const shown = typed.trim() ? found : suggested;
  return (
    <div className={cn('space-y-2', className)}>
      <Input id={id} type="search" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, school or email" />
      {shown.length > 0 ? (
        <ul className="crm-rows -mx-4">
          {shown.map((c) => (
            <li key={c.id}>
              <Button type="button" variant="ghost" disabled={disabled} onClick={() => onPick(c)} aria-label={[verb, `${c.name}, ${c.school}`].filter(Boolean).join(' ')} className="crm-person">
                <CrmAvatar name={c.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="crm-row-name">{c.name}</span>
                  <span className="crm-row-line">{c.school}</span>
                </span>
                {verb && <span className="text-sm font-semibold text-accent-700">{verb}</span>}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        typed.trim() && <p className="crm-sub">No coach matches.</p>
      )}
    </div>
  );
}
