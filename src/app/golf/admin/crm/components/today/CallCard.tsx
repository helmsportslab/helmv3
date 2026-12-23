'use client';

import { useState } from 'react';
import { parseISO, format } from 'date-fns';
import { IconMoreHorizontal } from '@/components/icons';
import { SkeletonList } from '@/components/fairway';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import type { Coach } from '../../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { logContact, newDraft } from '../coach/log-contact';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { dialable, numberFor, workday, type CallRow } from './call-list';

interface CallCardProps {
  rows: readonly CallRow[];
  /** The coaches, or what they did, aren't in yet. */
  loading: boolean;
  /** What they did couldn't be read, so nobody knows who to call. */
  failed?: boolean;
  onRetry?: () => void;
  onOpenCoach: (coachId: string) => void;
  /** What a logged call changes on the coach. */
  onLogged: (coachId: string, updates: Partial<Coach>) => void;
  /** Opens the form to write down what was said. */
  onTalked: (coach: Coach) => void;
  /** Opens the calendar to put the time in. */
  onBook: (coach: Coach) => void;
}

/** Who to ring today, and one press for what came of it. */
export function CallCard({ rows, loading, failed = false, onRetry, onOpenCoach, onLogged, onTalked, onBook }: CallCardProps) {
  /** Whose number was pressed last: their answers show under them. */
  const [rang, setRang] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const log = async (coach: Coach, text: string, again?: number): Promise<boolean> => {
    setBusy(true);
    try {
      const followUp = again ? workday(again) : '';
      onLogged(coach.id, await logContact(coach, { ...newDraft('call'), text, followUp }));
      setRang(null);
      if (followUp) toast.success('Call logged', `${coach.name} is back on Today on ${format(parseISO(followUp), 'EEEE')}.`);
      return true;
    } catch (err) {
      toast.error('That call wasn’t logged', errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const outcomes = (coach: Coach): ReadonlyArray<{ label: string; run: () => void }> => [
    { label: 'No answer', run: () => void log(coach, 'No answer', 2) },
    { label: 'Left a message', run: () => void log(coach, 'Left a message', 3) },
    { label: 'We talked', run: () => { setRang(null); onTalked(coach); } },
    { label: 'Booked a time', run: () => void log(coach, 'Booked a time').then((saved) => { if (saved) onBook(coach); }) },
  ];

  if (failed && !loading) {
    return (
      <CrmCard title="Call today">
        <div className="flex flex-wrap items-center gap-3 px-4 pb-4">
          <p className="crm-card__note">Who to call couldn’t be worked out.</p>
          <Button variant="ghost" onClick={onRetry} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>
        </div>
      </CrmCard>
    );
  }
  if (rows.length === 0 && !loading) return null;
  return (
    <CrmCard title="Call today" note={rows.length > 0 ? 'Coaches an email didn’t reach, or who showed interest' : undefined}>
      {rows.length === 0 ? (
        <div className="px-4 pb-4"><SkeletonList rows={4} label="Loading who to call" /></div>
      ) : (
        <ul className="crm-rows">
          {rows.map(({ coach, why }) => (
            <li key={coach.id}>
              <div className="crm-person-row">
                <Button variant="ghost" onClick={() => onOpenCoach(coach.id)} className="crm-person">
                  <CrmAvatar name={coach.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{coach.name}</span>
                    <span className="crm-row-line">{coach.school}</span>
                    <span className="crm-row-line whitespace-normal!">{why}</span>
                  </span>
                  <span className="crm-row-when self-center! tabular-nums max-md:hidden">{numberFor(coach)}</span>
                </Button>
                <Button asChild variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3')}>
                  <a href={`tel:+1${dialable(numberFor(coach))}`} aria-label={`Call ${coach.name} on ${numberFor(coach)}`} onClick={() => setRang(coach.id)}>Call</a>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="default" disabled={busy} aria-label={`What came of calling ${coach.name}`} className={cn(CRM_ICON_ACTION_CLASS, 'shrink-0')}>
                      <IconMoreHorizontal size={18} aria-hidden />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="crm-menu">
                    <DropdownMenuLabel>What came of it?</DropdownMenuLabel>
                    {outcomes(coach).map((o) => <DropdownMenuItem key={o.label} onSelect={o.run}>{o.label}</DropdownMenuItem>)}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {rang === coach.id && (
                <div role="group" aria-label={`What came of calling ${coach.name}?`} className="grid grid-cols-2 gap-2 px-4 pb-3 md:flex md:pl-15">
                  {outcomes(coach).map((o) => (
                    <Button key={o.label} variant="ghost" disabled={busy} onClick={o.run} className={cn(CRM_SECONDARY_ACTION_CLASS, 'px-3')}>{o.label}</Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </CrmCard>
  );
}
