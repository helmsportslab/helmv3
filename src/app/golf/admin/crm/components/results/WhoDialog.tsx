'use client';

import { Button } from '@/components/ui/button';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, isSuppressedEmailStatus } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { CrmDialog } from '../shell/CrmDialog';
import { CrmAvatar } from '../shell/parts';
import { count } from './numbers';
import { Fold } from './parts';
import type { OutreachCoach } from './outreach-math';

/** The coaches behind a number, to open or to write to. `look` when writing to them is the last thing to do. */
export function WhoDialog({ title, coaches, look, onOpenCoach, onClose }: { title: string; coaches: readonly OutreachCoach[]; look?: boolean; onOpenCoach: (coachId: string) => void; onClose: () => void }) {
  const { coaches: active, write } = useEmailKit();
  const byId = new Map(active.map((c) => [c.id, c]));
  /** An archived coach is in no list, and a customer isn't sold to. */
  const open = look ? [] : coaches.filter((c) => { const coach = byId.get(c.id); return coach?.email && coach.status !== 'won' && !isSuppressedEmailStatus(coach.email_status); });
  return (
    <CrmDialog
      title={title}
      note={count(coaches.length, 'coach', 'coaches')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Close</Button>
          {open.length > 0 && (
            <Button variant="primary" onClick={() => { onClose(); write(open.map((c) => ({ coachId: c.id }))); }} className={CRM_PRIMARY_ACTION_CLASS}>
              {open.length === 1 ? `Write to ${open[0]!.name}` : `Write to ${open.length.toLocaleString()}, one by one`}
            </Button>
          )}
        </>
      }
    >
      <div className="-mx-4">
        <Fold rows={coaches} first={50}>
          {(shown) => (
            <ul className="crm-rows">
              {shown.map((c) => (
                <li key={c.id}>
                  <Button variant="ghost" onClick={() => { onClose(); onOpenCoach(c.id); }} className="crm-person">
                    <CrmAvatar name={c.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name">{c.name}</span>
                      <span className="crm-row-line">{c.school}</span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Fold>
      </div>
    </CrmDialog>
  );
}
