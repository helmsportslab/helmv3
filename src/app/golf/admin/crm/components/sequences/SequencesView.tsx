'use client';

/** Emails in steps: the list, and the open one beside it. */
import { useCallback, useState } from 'react';
import { listSequencesWithCounts } from '@/app/golf/actions/crm-sequences';
import { SkeletonList } from '@/components/fairway';
import { IconPlus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { MailFrame } from '../inbox/MailFrame';
import { count } from '../results/numbers';
import { useLoad } from '../results/use-load';
import type { CoachList } from '../segments/SavedSegmentsRail';
import { CrmCard } from '../shell/parts';
import { SequenceDialog } from './SequenceDialog';
import { SequencePane } from './SequencePane';
import { CrmNotice } from '../shell/CrmNotice';

export function SequencesView({ lists }: { lists: readonly CoachList[] }) {
  const list = useLoad(useCallback(() => listSequencesWithCounts(), []));
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  if (list.error && !list.data) {
    return <CrmNotice tone="danger" title="Couldn’t load the sequences" action={<Button variant="ghost" onClick={list.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{list.error}</CrmNotice>;
  }
  if (!list.data) return <SkeletonList rows={5} label="Loading the sequences" />;

  const found = list.data.find((s) => s.id === chosen);
  const shown = found ?? list.data[0];
  const add = (
    <Button variant={shown ? 'ghost' : 'primary'} onClick={() => setAdding(true)} className={shown ? CRM_SECONDARY_ACTION_CLASS : CRM_PRIMARY_ACTION_CLASS}>
      <IconPlus size={16} aria-hidden /> New sequence
    </Button>
  );
  return (
    <div className="space-y-4">
      <div className="crm-inbox-tools flex items-center justify-between gap-3">
        <p className="crm-sub">{count(list.data.length, 'sequence')}</p>
        {shown && add}
      </div>
      {!shown ? (
        <CrmCard title="No sequences yet" note="A sequence is a few emails with days between them, for a list of coaches. It stops for anyone who replies.">
          <div className="px-4 pb-4 pt-1">{add}</div>
        </CrmCard>
      ) : (
        <MailFrame
          label="Sequences"
          title={shown.name}
          onClose={() => setOpen(false)}
          open={open && found !== undefined}
          list={
            <ul>
              {list.data.map((s) => (
                <li key={s.id}>
                  <Button variant="ghost" aria-current={s === shown || undefined} onClick={() => { setChosen(s.id); setOpen(true); }} className="crm-mailrow crm-mailrow--short">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="crm-row-name flex-1">{s.name}</span>
                        {!s.is_active && <span className="crm-row-when">Off</span>}
                      </span>
                      <span className="crm-row-line">{count(s.steps, 'email')}, {s.counts.due > 0 ? `${s.counts.due.toLocaleString()} due one` : `${s.counts.active.toLocaleString()} in it now`}</span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          }
          pane={<SequencePane key={shown.id} sequence={shown} lists={lists} onChanged={list.reload} onDeleted={() => { setChosen(null); setOpen(false); list.reload(); }} />}
        />
      )}
      {adding && <SequenceDialog onClose={() => setAdding(false)} onSaved={(saved) => { setAdding(false); setChosen(saved.id); setOpen(true); list.reload(); }} />}
    </div>
  );
}
