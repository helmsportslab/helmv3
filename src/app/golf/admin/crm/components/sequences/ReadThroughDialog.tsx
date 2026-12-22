'use client';

import type { CrmSequenceStep } from '@/app/golf/actions/crm-sequences';
import { Button } from '@/components/ui/button';
import { stepWords } from '@/lib/crm/sequence-step';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { CrmDialog } from '../shell/CrmDialog';
import { EmailPreview } from '../templates/EmailPreview';
import { waitWords } from './sequence-words';

/** Every email of a sequence in order, as one coach would read them. */
export function ReadThroughDialog({ name, steps, onClose }: { name: string; steps: readonly CrmSequenceStep[]; onClose: () => void }) {
  const { templates } = useEmailKit();
  return (
    <CrmDialog title={name} note="What one coach reads, first to last." width="lg" onClose={onClose} footer={<Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Close</Button>}>
      <ol className="space-y-6">
        {steps.map((step, i) => (
          <li key={step.id}>
            <p className="crm-label">Email {step.step_order}. {waitWords(step.delay_hours, i === 0)}</p>
            <EmailPreview words={stepWords(step, templates.data?.find((t) => t.id === step.template_id))} />
          </li>
        ))}
      </ol>
    </CrmDialog>
  );
}
