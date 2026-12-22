'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { CRM_DANGER_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { CrmDialog } from './CrmDialog';

/** Asks once before something that can't be taken back. The title is the question, the note is what it means. */
export function CrmConfirm({ title, note, confirm, keep = 'Cancel', busy, onConfirm, onClose }: {
  title: string;
  note: ReactNode;
  confirm: string;
  keep?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <CrmDialog
      title={title}
      width="sm"
      onClose={onClose}
      locked={busy}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>{keep}</Button>
          <Button variant="ghost" disabled={busy} onClick={onConfirm} className={CRM_DANGER_ACTION_CLASS}>{confirm}</Button>
        </>
      }
    >
      <p className="text-[15px] leading-[22px] text-text-secondary">{note}</p>
    </CrmDialog>
  );
}
