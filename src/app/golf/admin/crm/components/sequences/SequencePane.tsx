'use client';

/** The open sequence: how it's doing, the emails in it, and the coaches in it. */
import { useCallback, useEffect, useState } from 'react';
import {
  deleteSequence,
  getSequence,
  getSequencePerformance,
  listEnrollments,
  pauseEnrollment,
  resumeEnrollment,
  stopEnrollment,
  updateSequence,
  type CrmSequenceEnrollment,
  type CrmSequenceStep,
  type SequencePerformanceStep,
  type SequenceSummary,
} from '@/app/golf/actions/crm-sequences';
import { listTemplates } from '@/app/golf/actions/crm-templates';
import { SkeletonList } from '@/components/fairway';
import { IconMoreHorizontal } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { CRM_ICON_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { STALLED_AFTER_DAYS } from '../enrollment-state';
import { errorText } from '../error-text';
import { PaneHead } from '../inbox/MailFrame';
import { count, share } from '../results/numbers';
import { Fold } from '../results/parts';
import { useLoad } from '../results/use-load';
import { CrmConfirm } from '../shell/CrmConfirm';
import { Facts } from '../shell/Facts';
import { AddListDialog } from './AddListDialog';
import { SequenceDialog } from './SequenceDialog';
import { SequenceStepEditor } from './SequenceStepEditor';
import { JOINS, progressWords, waitWords } from './sequence-words';
import { CrmNotice } from '../shell/CrmNotice';

/** The newest people in the sequence. The counts above the list are of everyone. */
const PEOPLE = 200;
/** Past this share, mail providers start to refuse the sender. */
const BOUNCES_HURT = 0.04;

type Person = CrmSequenceEnrollment & { name: string; email: string | null };

async function loadPeople(sequenceId: string): Promise<Person[]> {
  const rows = await listEnrollments(sequenceId, { limit: PEOPLE });
  if (rows.length === 0) return [];
  const { data, error } = await createClient().from('crm_coaches').select('id, name, email').in('id', [...new Set(rows.map((r) => r.coach_id))]);
  if (error) throw error;
  const coaches = new Map(data.map((c) => [c.id, c]));
  return rows.map((r) => ({ ...r, name: coaches.get(r.coach_id)?.name ?? 'A coach who was removed', email: coaches.get(r.coach_id)?.email ?? null }));
}

export function SequencePane({ sequence, onChanged, onDeleted }: {
  sequence: SequenceSummary;
  /** Something the list shows has changed. */
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const { id, counts } = sequence;
  const steps = useLoad(useCallback(async () => (await getSequence(id)).steps, [id]));
  const people = useLoad(useCallback(() => loadPeople(id), [id]));
  const performance = useLoad(useCallback(() => getSequencePerformance(id), [id]));
  const templates = useLoad(useCallback(() => listTemplates(), []));
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete' | { step?: CrmSequenceStep } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      onChanged();
      return true;
    } catch (err) {
      toast.error(failed, errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const totals = performance.data?.totals;
  return (
    <article>
      <PaneHead name={sequence.name} avatar={false} line={[sequence.description ?? JOINS[sequence.trigger_kind], !sequence.is_active && 'off'].filter(Boolean).join(', ')}>
        <Button variant="ghost" onClick={() => setDialog('add')} className={CRM_SECONDARY_ACTION_CLASS}>Add coaches</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton variant="default" disabled={busy} aria-label={`More for ${sequence.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="crm-menu">
            <DropdownMenuItem onSelect={() => void run(() => updateSequence(id, { is_active: !sequence.is_active }), sequence.is_active ? 'Sequence turned off' : 'Sequence turned on', 'That didn’t save')}>{sequence.is_active ? 'Turn off' : 'Turn on'}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog('rename')}>Rename</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog('delete')} className="text-fw-danger-ink">Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PaneHead>
      <div className="crm-mail__body">
        {counts.stalled > 0 && (
          <CrmNotice tone="warning" title={`${count(counts.stalled, 'coach is', 'coaches are')} due an email that never went`}>
            It was due more than {STALLED_AFTER_DAYS} days ago. Sequences don&rsquo;t send by themselves, and nothing sends from this page.
          </CrmNotice>
        )}
        <Facts
          facts={[
            { label: 'In it now', value: counts.active.toLocaleString(), note: counts.paused > 0 ? `and ${counts.paused.toLocaleString()} paused` : undefined },
            { label: 'Finished', value: counts.completed.toLocaleString(), note: counts.stopped > 0 ? `${counts.stopped.toLocaleString()} stopped early` : undefined },
            { label: 'Replied', value: totals ? (totals.delivered > 0 ? share(totals.replied, totals.delivered) : 'None yet') : performance.error ? 'Unknown' : '…', note: totals ? (totals.delivered > 0 ? `${totals.replied} of ${totals.delivered.toLocaleString()}` : 'nothing sent') : undefined },
          ]}
        />
        {totals && totals.sent > 0 && totals.bounced / totals.sent > BOUNCES_HURT && (
          <CrmNotice tone="warning" title={`${share(totals.bounced, totals.sent)} of its emails bounced`}>Over 4%, mail providers start to block the sender. Clean the list before you send more.</CrmNotice>
        )}

        <section aria-label="Emails">
          <div className="flex items-center justify-between gap-3">
            <h3 className="crm-card__title">Emails</h3>
            {/* Its place is counted from the steps, so it waits for them. */}
            <Button variant="ghost" disabled={!steps.data || steps.loading || !!steps.error} onClick={() => setDialog({})} className={cn(CRM_TERTIARY_ACTION_CLASS, '-mr-3')}>Add a step</Button>
          </div>
          {steps.error ? (
            <CrmNotice tone="danger" title="Couldn’t load the emails" action={<Button variant="ghost" onClick={steps.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{steps.error}</CrmNotice>
          ) : !steps.data ? (
            <SkeletonList rows={3} label="Loading the emails" />
          ) : steps.data.length === 0 ? (
            <p className="crm-sub">No emails in it yet. Add the first one.</p>
          ) : (
            <ol className="crm-steps">
              {steps.data.map((step, i) => {
                const template = templates.data?.find((t) => t.id === step.template_id);
                return (
                  <li key={step.id}>
                    <Button variant="ghost" aria-label={`Edit step ${step.step_order}`} onClick={() => setDialog({ step })} className="crm-steps__row">
                      <span aria-hidden className="crm-steps__n">{step.step_order}</span>
                      <span className="min-w-0 flex-1">
                        <span className="crm-row-name">{step.subject_override || template?.subject || (step.template_id ? 'From a template' : 'No subject')}</span>
                        <span className="crm-row-line">{[waitWords(step.delay_hours, i === 0), template?.name].filter(Boolean).join(', ')}</span>
                        <StepResult result={performance.data?.steps.find((p) => p.step_order === step.step_order)} />
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-label="Coaches in it">
          <h3 className="crm-card__title">Coaches in it</h3>
          {people.error && !people.data ? (
            <CrmNotice tone="danger" title="Couldn’t load the coaches" action={<Button variant="ghost" onClick={people.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{people.error}</CrmNotice>
          ) : !people.data ? (
            <SkeletonList rows={4} label="Loading the coaches" />
          ) : people.data.length === 0 ? (
            <p className="crm-sub">Nobody yet. Add a saved list, or pick coaches on the Coaches page.</p>
          ) : (
            <>
              {counts.total > people.data.length && <p className="crm-sub">The newest {people.data.length} of {counts.total.toLocaleString()}.</p>}
              <Fold rows={people.data} first={8}>
                {(shown) => <ul className="crm-rows">{shown.map((p) => <PersonRow key={p.id} person={p} onChanged={() => { people.reload(); onChanged(); }} />)}</ul>}
              </Fold>
            </>
          )}
        </section>
      </div>

      {dialog === 'add' && <AddListDialog sequenceId={id} sequenceName={sequence.name} onClose={() => setDialog(null)} onAdded={() => { setDialog(null); people.reload(); onChanged(); }} />}
      {dialog === 'rename' && <SequenceDialog sequence={sequence} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); onChanged(); }} />}
      {dialog === 'delete' && (
        <CrmConfirm
          title={`Delete “${sequence.name}”?`}
          note="Its emails go too, and every coach in it stops. What was already sent stays in their history."
          confirm="Delete"
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => void run(() => deleteSequence(id), 'Sequence deleted', 'Couldn’t delete it').then((ok) => { if (ok) onDeleted(); })}
        />
      )}
      {dialog !== null && typeof dialog === 'object' && (
        <SequenceStepEditor
          sequenceId={id}
          step={dialog.step}
          taken={(steps.data ?? []).map((s) => s.step_order)}
          templates={templates.data}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); steps.reload(); onChanged(); }}
        />
      )}
    </article>
  );
}

function StepResult({ result }: { result: SequencePerformanceStep | undefined }) {
  if (!result || result.sent === 0) return null;
  return (
    <span className="crm-row-line tabular-nums">
      {[`${result.sent.toLocaleString()} sent`, `${share(result.replied, result.delivered)} replied`, result.bounced > 0 && `${result.bounced} bounced`].filter(Boolean).join(', ')}
    </span>
  );
}

function PersonRow({ person, onChanged }: { person: Person; onChanged: () => void }) {
  const [now, setNow] = useState<CrmSequenceEnrollment>(person);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  useEffect(() => setNow(person), [person]);
  const { text, late } = progressWords(now);
  const run = async (work: () => Promise<CrmSequenceEnrollment>) => {
    setBusy(true);
    try {
      setNow(await work());
      setStopping(false);
      onChanged();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="crm-row-name">{person.name}</span>
        <span className="crm-row-line max-md:hidden!">{person.email ?? 'No email address'}</span>
        <span className={cn('crm-row-line md:hidden!', late && 'crm-late')}>{text}</span>
      </span>
      <span className={cn('crm-row-when max-md:hidden', late && 'crm-late')}>{text}</span>
      {now.status === 'active' || now.status === 'paused' ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton variant="default" disabled={busy} aria-label={`More for ${person.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="crm-menu">
            {now.status === 'active'
              ? <DropdownMenuItem onSelect={() => void run(() => pauseEnrollment(now.id))}>Pause for this coach</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => void run(() => resumeEnrollment(now.id))}>Carry on for this coach</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setStopping(true)} className="text-fw-danger-ink">Stop for this coach</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : <span aria-hidden className="w-9 max-lg:w-11" />}
      {stopping && (
        <CrmConfirm title={`Stop for ${person.name}?`} note="They won’t get the rest of these emails." confirm="Stop" busy={busy} onClose={() => setStopping(false)} onConfirm={() => void run(() => stopEnrollment(now.id, 'manual'))} />
      )}
    </li>
  );
}
