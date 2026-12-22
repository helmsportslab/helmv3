'use client';

import { useCallback, useState } from 'react';
import { format } from 'date-fns';
import { IconChevronRight } from '@/components/icons';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { getSchoolProof, removeSchoolAnswer } from '@/app/golf/actions/crm-competitors';
import { isGolf, proofDate, teamWords, wordReason, type Proof, type SchoolAnswer, type Use } from '@/lib/crm/competitors';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { useLoad } from '../results/use-load';
import { CrmConfirm } from '../shell/CrmConfirm';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmCard } from '../shell/parts';
import { AnswerDialog } from './AnswerDialog';
import { ProofList, UseWordMark } from './parts';
import type { CompetitorState } from './use-competitors';

/** Something he was told is about golf. Proof has to say so itself. */
const forGolf = (use: Use) => isGolf(use.programs) || use.answer !== null;
const GROUPS: ReadonlyArray<{ label: string; fits: (use: Use) => boolean }> = [
  { label: 'Golf apps', fits: (u) => forGolf(u) && u.product.kind === 'app' },
  { label: 'Recruiting and office', fits: (u) => forGolf(u) && (u.product.kind === 'office' || u.product.kind === 'board') },
  { label: 'Gear', fits: (u) => forGolf(u) && u.product.kind === 'gear' },
  { label: 'Athletics department, not golf', fits: (u) => !forGolf(u) },
];

/** "What they use" on a school: every product, how sure it is, and the proof under each. */
export function SchoolUses({ school, competitors }: { school: string; competitors: CompetitorState }) {
  const { index } = competitors;
  const proof = useLoad(useCallback(() => getSchoolProof([school]), [school]));
  const [adding, setAdding] = useState(false);
  const uses = index?.bySchool.get(index.keyOf(school)) ?? [];
  const again = () => { competitors.reload(); proof.reload(); };
  const error = index ? proof.error ?? competitors.error : competitors.error;
  const retry = <Button variant="ghost" onClick={again} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>;

  return (
    <CrmCard
      title="What they use"
      action={index && <Button variant="ghost" onClick={() => setAdding(true)} className={CRM_TERTIARY_ACTION_CLASS} aria-label="Add what a coach told you">Add</Button>}
    >
      {error && (
        <div className="px-4 pb-4">
          <CrmNotice tone="danger" title={index ? 'Couldn’t load the proof' : 'Couldn’t load what they use'} action={retry}>{error}</CrmNotice>
        </div>
      )}
      {!index && !error && <div className="px-4 pb-4"><SkeletonList rows={3} label="Loading what they use" /></div>}
      {index && uses.length === 0 && !error && <p className="crm-card__empty">Nothing found yet. That doesn’t mean they use nothing.</p>}
      {index && GROUPS.map(({ label, fits }) => {
        const some = uses.filter(fits);
        return some.length > 0 && (
          <section key={label} aria-label={label} className="crm-uses">
            <h3 className="crm-uses__group">{label}</h3>
            <ul className="crm-rows">
              {some.map((use) => (
                <UseRow
                  key={use.productId}
                  use={use}
                  proofs={proof.data?.proofs.filter((p) => p.productId === use.productId)}
                  answer={proof.data?.answers.find((a) => a.productId === use.productId)}
                  loading={proof.loading}
                  onChanged={again}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {adding && index && <AnswerDialog school={school} index={index} onClose={() => setAdding(false)} onSaved={again} />}
    </CrmCard>
  );
}

function summary(use: Use): string {
  const team = teamWords(use.programs, use.answerProgram);
  if (use.proofs === 0) return `${team}. No proof found, only what you were told`;
  const newest = proofDate(use.newestOn, use.newestExact).replace(/^(Seen|No)/, (word) => word.toLowerCase());
  return `${team}. ${use.proofs} proof${use.proofs === 1 ? '' : 's'}, newest: ${newest}`;
}

function UseRow({ use, proofs, answer, loading, onChanged }: {
  use: Use;
  /** Undefined until the school's proof is in. */
  proofs: Proof[] | undefined;
  answer: SchoolAnswer | undefined;
  loading: boolean;
  onChanged: () => void;
}) {
  return (
    <li>
      <details className="crm-use">
        <summary>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-3">
              <span className="crm-row-name flex-1">{use.product.shortName}</span>
              <UseWordMark word={use.word} className="shrink-0" />
            </span>
            <span className="crm-row-line whitespace-normal!">{summary(use)}</span>
          </span>
          <IconChevronRight size={16} aria-hidden className="shrink-0 text-text-tertiary" />
        </summary>
        <div className="crm-use__proof">
          {answer && <Told answer={answer} use={use} onChanged={onChanged} />}
          <p className="text-sm font-medium leading-5 text-text-primary">{wordReason(use, answer ?? null)}</p>
          {proofs ? <ProofList proofs={proofs} /> : loading && <div className="pt-3"><SkeletonList rows={2} label="Loading the proof" /></div>}
        </div>
      </details>
    </li>
  );
}

/** What he was told comes first, with its own way out. */
function Told({ answer, use, onChanged }: { answer: SchoolAnswer; use: Use; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      const { error } = await removeSchoolAnswer(use.school, use.productId);
      if (error) return void toast.error(error);
      setAsking(false);
      onChanged();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-3 border-b border-border-subtle pb-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm leading-5 text-text-secondary">
          <strong className="font-semibold text-text-primary">{answer.cameFrom === 'coach' ? 'A coach told you' : 'You said'}</strong>
          {' '}{answer.answer === 'stopped' ? 'they stopped' : 'they use it'}, {format(new Date(answer.answeredAt), 'MMM d, yyyy')}
        </p>
        <Button variant="ghost" onClick={() => setAsking(true)} className="crm-plain shrink-0 text-sm!" aria-label={`Remove your answer about ${use.product.shortName}`}>Remove</Button>
      </div>
      {answer.said && <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-sm leading-5 text-text-primary">{answer.said}</p>}
      {asking && (
        <CrmConfirm
          title="Remove your answer?"
          note={use.proofs > 0 ? `${use.product.shortName} goes back to what research says.` : `There is no proof for ${use.product.shortName}, so it leaves this school.`}
          confirm="Remove"
          busy={busy}
          onConfirm={() => { void remove(); }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
