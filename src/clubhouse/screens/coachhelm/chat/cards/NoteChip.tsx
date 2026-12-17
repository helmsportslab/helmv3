'use client';

import { useState } from 'react';
import { deleteCoachFact } from '@/app/golf/actions/coachhelm-ask';
import { haptic } from '../../../../lib/haptics';
import { useToast } from '../../../../ui/Toast';
import { CoachNoteChip, type CoachNote } from './answers';

/**
 * The note CoachHelm saved in this answer, with its Undo (decision C5). Undo removes the note on the server (the coach's own,
 * idempotent) and the chip then says it was removed; a removal that fails leaves the note saved and says so. A player's
 * thread never carries one: the player's Ask cannot write.
 */
export function NoteChip({ note }: { note: CoachNote }) {
  const [op, setOp] = useState(note.op);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  // The coach's Undo is a write: the success once the server removed it, the error beside the toast when it didn't (Article XX).
  const failed = () => {
    haptic('error');
    toast({ title: 'That note wasn’t removed', body: 'It is still saved. Try Undo again in a moment.', tone: 'error', code: 'CH-13940' });
  };
  const undo = (id: string) => {
    setBusy(true);
    void deleteCoachFact(id)
      .then((r) => {
        if (!r.success) return failed();
        haptic('success');
        setOp('removed');
      })
      .catch(failed)
      .finally(() => setBusy(false));
  };
  return <CoachNoteChip note={{ ...note, op }} onRemove={op === 'saved' ? undo : undefined} busy={busy} />;
}
