'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { completeCrmTask, listCoachTasks } from '@/app/golf/actions/crm-foundations';
import { InlineNotice } from '@/components/fairway';
import { IconPlus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import type { CrmTask } from '../../types/foundations';
import { errorText } from '../error-text';
import { CrmCard } from '../shell/parts';
import { CreateTaskDialog } from './CreateTaskDialog';
import { dueWords, sortOpenTasks, taskLine } from './task-words';

/** What is still to do for one coach. A finished task moves to the history. */
export function ToDoCard({ coachId, onFinished }: { coachId: string; onFinished: () => void }) {
  const [tasks, setTasks] = useState<CrmTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The task being edited, 'new' for a new one. */
  const [editing, setEditing] = useState<CrmTask | 'new' | null>(null);

  const load = useCallback(() => {
    setError(null);
    listCoachTasks(coachId).then(setTasks, (err) => setError(errorText(err)));
  }, [coachId]);
  useEffect(load, [load]);

  const open = useMemo(() => sortOpenTasks(tasks ?? []), [tasks]);
  const put = (next: CrmTask) => setTasks((prev) => [...(prev ?? []).filter((t) => t.id !== next.id), next]);
  const finish = async (task: CrmTask) => {
    setBusy(task.id);
    try {
      put(await completeCrmTask(task.id));
      onFinished();
    } catch (err) {
      toast.error('Couldn’t finish the task', errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const now = new Date();

  return (
    <CrmCard
      title="To do"
      action={
        <Button variant="ghost" onClick={() => setEditing('new')} className={cn(CRM_TERTIARY_ACTION_CLASS, '-my-2 -mr-2 gap-1.5')}>
          <IconPlus size={16} aria-hidden /> Add a task
        </Button>
      }
    >
      {error && (
        <div className="px-4 pb-4">
          <InlineNotice tone="danger" title="Couldn’t load the tasks" action={<Button variant="ghost" onClick={load} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{error}</InlineNotice>
        </div>
      )}
      {!error && open.length === 0 && <p className="crm-card__empty">{tasks ? 'Nothing to do for this coach.' : 'Loading the tasks'}</p>}
      {open.length > 0 && (
        <ul className="crm-rows">
          {open.map((task) => {
            const due = task.due_at ? dueWords(task.due_at, now) : null;
            const line = taskLine(task);
            return (
              <li key={task.id} className="flex items-center pl-2">
                <Button variant="ghost" onClick={() => void finish(task)} disabled={busy === task.id} className="crm-tick"><span className="sr-only">Finish {task.title}</span></Button>
                <Button variant="ghost" onClick={() => setEditing(task)} className="crm-person crm-person--task">
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{task.title}</span>
                    {line && <span className="crm-row-line">{line}</span>}
                  </span>
                  {due && <span className={cn('crm-row-when', due.late && 'crm-late')}>{due.text}</span>}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <CreateTaskDialog
        open={editing !== null}
        onOpenChange={(next) => { if (!next) setEditing(null); }}
        coachId={coachId}
        task={editing === 'new' ? null : editing}
        onCreated={put}
        onUpdated={put}
      />
    </CrmCard>
  );
}
