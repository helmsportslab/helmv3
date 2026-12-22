'use client';

import { useCallback, useMemo } from 'react';
import { sendSequenceEmail } from '@/app/golf/actions/crm-gmail-send';
import { listDueEmails, type CrmSequenceStep } from '@/app/golf/actions/crm-sequences';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { stepWords } from '@/lib/crm/sequence-step';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { GMAIL_BATCH, missingFor, SendBatchDialog } from '../email/GmailBatchDialog';
import { count } from '../results/numbers';
import { useLoad } from '../results/use-load';
import { CrmDialog } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';

/** More than one batch, so a few coaches with a detail missing can't hold up everyone behind them. */
const LOOK_AHEAD = 60;

/** Sends the next few emails a sequence owes, each to its own coach with the words of their own step. */
export function SequenceSendDialog({ sequenceId, steps, onClose }: { sequenceId: string; steps: readonly CrmSequenceStep[]; onClose: () => void }) {
  const { coaches, templates } = useEmailKit();
  const due = useLoad(useCallback(() => listDueEmails(sequenceId, LOOK_AHEAD), [sequenceId]));
  // Read once. The page reloads behind this window while it sends, and the ten people must not change under it.
  const batch = useMemo(() => {
    if (!due.data || !templates.data) return null;
    const byId = new Map(coaches.map((c) => [c.id, c]));
    const found = due.data.flatMap((d) => {
      const coach = byId.get(d.coach_id);
      const step = steps.find((s) => s.step_order === d.current_step + 1);
      return coach && step ? [{ id: d.id, coach, templateId: step.template_id, words: stepWords(step, templates.data!.find((t) => t.id === step.template_id)) }] : [];
    });
    const whole = found.filter((f) => missingFor(f.words, f.coach).length === 0);
    return { people: whole.slice(0, GMAIL_BATCH), incomplete: found.filter((f) => !whole.includes(f)).map((f) => f.coach.name), byCoach: new Map(found.map((f) => [f.coach.id, f])) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due.data, templates.data]);

  const error = due.error ?? templates.error;
  if (error || !batch || batch.people.length === 0) {
    return (
      <CrmDialog title="Send the next emails" onClose={onClose} footer={<Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Close</Button>}>
        {error ? <CrmNotice tone="danger" title="Couldn’t load who is next">{error}</CrmNotice>
          : !batch ? <SkeletonList rows={5} label="Loading who is next" />
          : <p className="crm-sub">{batch.incomplete.length > 0 ? 'The email uses a detail that none of the next coaches have. Change the email, or fill it in on Coaches.' : 'Nobody is due an email.'}</p>}
      </CrmDialog>
    );
  }
  const { people, incomplete, byCoach } = batch;
  return (
    <SendBatchDialog
      people={people.map((p) => p.coach)}
      wordsTo={(coach) => byCoach.get(coach.id)!.words}
      templateFor={(coach) => byCoach.get(coach.id)!.templateId}
      send={(coach) => sendSequenceEmail(byCoach.get(coach.id)!.id)}
      note={incomplete.length > 0 && <p className="crm-sub">Passed over: {incomplete[0]}{incomplete.length > 1 && ` and ${count(incomplete.length - 1, 'other')}`}. The email uses a detail they don&rsquo;t have.</p>}
      onClose={onClose}
    />
  );
}
