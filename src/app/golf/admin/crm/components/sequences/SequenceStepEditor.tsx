'use client';

/** One email of a sequence: when it goes, and what it says. */
import { useMemo, useState } from 'react';
import { deleteSequenceStep, upsertSequenceStep, type CrmSequenceStep } from '@/app/golf/actions/crm-sequences';
import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { Words } from '@/lib/crm/compose-email';
import { stepWords } from '@/lib/crm/sequence-step';
import { CRM_DANGER_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { errorText } from '../error-text';
import { CrmConfirm } from '../shell/CrmConfirm';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { outreachAudience } from '../templates/audience';
import { EmailChecks } from '../templates/EmailChecks';
import { EmailPreview } from '../templates/EmailPreview';
import { TemplateOptions } from '../templates/TemplateOptions';
import { waitHours, waitParts } from './sequence-words';
import { CrmNotice } from '../shell/CrmNotice';

/** What the step sends, as it is being edited. */
export function resolveStepPreview(
  overrides: { subjectOverride: string; bodyOverride: string },
  template: CrmEmailTemplate | null,
): Words {
  return stepWords({ subject_override: overrides.subjectOverride, body_override: overrides.bodyOverride }, template);
}

export function SequenceStepEditor({ sequenceId, step, taken, templates, onClose, onSaved }: {
  sequenceId: string;
  /** Left out for a new one. */
  step?: CrmSequenceStep;
  /** The places already in use. A new one goes after the last, and never into one of these. */
  taken: readonly number[];
  templates: readonly CrmEmailTemplate[] | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const wait = waitParts(step?.delay_hours ?? 0);
  const [order, setOrder] = useState(String(step?.step_order ?? Math.max(0, ...taken) + 1));
  const [amount, setAmount] = useState(String(wait.amount));
  const [unit, setUnit] = useState(wait.unit);
  const [templateId, setTemplateId] = useState(step?.template_id ?? '');
  const [subject, setSubject] = useState(step?.subject_override ?? '');
  const [body, setBody] = useState(step?.body_override ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const template = templates?.find((t) => t.id === templateId) ?? null;
  const email = resolveStepPreview({ subjectOverride: subject, bodyOverride: body }, template);
  const { coaches } = useEmailKit();
  const audience = useMemo(() => outreachAudience(coaches), [coaches]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const save = () => {
    const position = Number(order);
    const delay = waitHours(Number(amount), unit);
    if (!Number.isInteger(position) || position < 1) return setError('Its place in the sequence is a number from 1.');
    if (!step && taken.includes(position)) return setError(`There is already a step ${position}. Pick another number.`);
    if (!Number.isInteger(delay) || delay < 0) return setError('The wait is a number of days or hours, from 0.');
    if (!templateId && (!subject.trim() || !body.trim())) return setError('Pick a template, or write a subject and a message.');
    return void run(() => upsertSequenceStep({
      // The id moves this step. Without it, a new place in the order would make a copy.
      ...(step ? { id: step.id } : {}),
      sequence_id: sequenceId,
      step_order: position,
      delay_hours: delay,
      ...(templateId ? { template_id: templateId } : {}),
      ...(subject.trim() ? { subject_override: subject.trim() } : {}),
      ...(body.trim() ? { body_override: body.trim() } : {}),
    }));
  };

  if (deleting && step) {
    return (
      <CrmConfirm
        title={`Delete step ${step.step_order}?`}
        note="Coaches who haven’t had this email yet won’t get it."
        confirm="Delete"
        busy={busy}
        onClose={() => setDeleting(false)}
        onConfirm={() => void run(() => deleteSequenceStep(step.id))}
      />
    );
  }
  return (
    <CrmDialog
      title={step ? `Step ${step.step_order}` : 'New step'}
      width="xl"
      onClose={onClose}
      onSubmit={save}
      start={step && <Button type="button" variant="ghost" disabled={busy} onClick={() => setDeleting(true)} className={CRM_DANGER_ACTION_CLASS}>Delete</Button>}
      footer={<CrmDialogKeys onCancel={onClose} save={step ? 'Save' : 'Add step'} busy={busy} />}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3">
            <CrmField label="Step" htmlFor="step-order"><Input id="step-order" type="number" inputMode="numeric" min={1} value={order} onChange={(e) => setOrder(e.target.value)} /></CrmField>
            <div role="group" aria-labelledby="step-wait">
              <span id="step-wait" className="crm-label">{Number(order) <= 1 ? 'Wait after they join' : 'Wait after the step before'}</span>
              <div className="grid grid-cols-2 gap-2">
                <Input aria-label="How long" type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
                <NativeSelect aria-label="Days or hours" value={unit} onChange={(e) => setUnit(e.target.value as 'days' | 'hours')}>
                  <option value="days">days</option>
                  <option value="hours">hours</option>
                </NativeSelect>
              </div>
            </div>
          </div>
          <CrmField label="Template" htmlFor="step-template">
            <NativeSelect id="step-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">None, I’ll write it here</option>
              <TemplateOptions templates={templates} />
            </NativeSelect>
          </CrmField>
          <CrmField label={template ? 'A different subject' : 'Subject'} optional={!!template} htmlFor="step-subject"><Input id="step-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={template?.subject} /></CrmField>
          <CrmField label={template ? 'A different message' : 'Message'} optional={!!template} htmlFor="step-body"><Textarea id="step-body" rows={template ? 5 : 10} value={body} onChange={(e) => setBody(e.target.value)} className="resize-y" /></CrmField>
          {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
        </div>
        <div className="space-y-5">
          <div>
            <p className="crm-label">What a coach reads</p>
            <EmailPreview words={email} />
          </div>
          {(email.subject || email.body) && (
            // The fix is this step's own: its template stays as it is for everything else that uses it.
            <EmailChecks
              words={email}
              audience={audience}
              onFix={(fix) => {
                if (fix.subject !== undefined && fix.subject !== email.subject) setSubject(fix.subject);
                if (fix.body !== undefined && fix.body !== email.body) setBody(fix.body);
              }}
            />
          )}
        </div>
      </div>
    </CrmDialog>
  );
}
