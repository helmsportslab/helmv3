'use client';

import { useState } from 'react';
import { IconCheck, IconChevronDown, IconMoreHorizontal } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import { setNextFollowUp } from '@/app/golf/actions/crm-signals';
import { completeCrmTask } from '@/app/golf/actions/crm-foundations';
import type { Coach } from '../../crm-config';
import type { CrmTask } from '../../types/foundations';
import { CRM_SECONDARY_ACTION_CLASS, isSuppressedEmailStatus } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { errorText } from '../error-text';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { lateness, morningIn } from './today-plan';
import { CrmNotice } from '../shell/CrmNotice';

const SHOWN = 5;
const canEmail = (c: Coach) => !!c.email && !isSuppressedEmailStatus(c.email_status);
const WHEN = [
  { days: 3, label: 'In 3 days' },
  { days: 7, label: 'In a week' },
  { days: 14, label: 'In 2 weeks' },
] as const;

interface FollowUpCardProps {
  tasks: CrmTask[] | null;
  tasksError: string | null;
  onTaskDone: (id: string) => void;
  followUps: Coach[];
  noNextStep: Coach[];
  coachById: ReadonlyMap<string, Coach>;
  loading: boolean;
  onOpenCoach: (coachId: string) => void;
  onFollowUpSet: (coachId: string, followUpAt: string) => void;
  onRetryTasks: () => void;
}

/** What you said you would do: tasks due today and follow-ups that came due. Coaches with no date at all fold in below. */
export function FollowUpCard(props: FollowUpCardProps) {
  const { tasks, tasksError, followUps, noNextStep, coachById, loading, onOpenCoach, onFollowUpSet } = props;
  const { write } = useEmailKit();
  const [all, setAll] = useState(false);
  const [undated, setUndated] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const now = new Date();

  const save = async (id: string, work: () => Promise<void>, failed: string) => {
    setBusy(id);
    try {
      await work();
    } catch (err) {
      toast.error(failed, errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const setDate = (coach: Coach, days: number) =>
    save(coach.id, async () => {
      const at = morningIn(days);
      await setNextFollowUp(coach.id, at);
      onFollowUpSet(coach.id, at);
    }, `Couldn’t set the follow-up for ${coach.name}`);

  const whenMenu = (coach: Coach, label: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" disabled={busy === coach.id} aria-label={`${label} for ${coach.name}`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 gap-1 px-3')}>
          {/* A phone keeps the room for their name. */}
          <span className="max-md:hidden">{label}</span>
          <IconChevronDown size={14} aria-hidden className="max-md:hidden" />
          <IconMoreHorizontal size={18} aria-hidden className="md:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="crm-menu">
        {WHEN.map((w) => (
          <DropdownMenuItem key={w.days} onSelect={() => void setDate(coach, w.days)}>{w.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const person = (coach: Coach, line: string, late: string | null, label: string) => (
    <li key={coach.id} className="crm-person-row">
      <Button variant="ghost" onClick={() => onOpenCoach(coach.id)} className="crm-person">
        <CrmAvatar name={coach.name} size={32} />
        <span className="min-w-0 flex-1">
          <span className="crm-row-name">{coach.name}</span>
          <span className="crm-row-line">{line}</span>
          {late && <span className="crm-row-line crm-late md:hidden!">{late}</span>}
        </span>
        {late && <span className="crm-row-when crm-late max-md:hidden">{late}</span>}
      </Button>
      {canEmail(coach) && <Button variant="ghost" onClick={() => write({ coachId: coach.id })} aria-label={`Write to ${coach.name}`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3')}>Write</Button>}
      {whenMenu(coach, label)}
    </li>
  );

  const taskRows = (tasks ?? []).map((task) => {
    const coach = coachById.get(task.coach_id);
    return (
      <li key={task.id} className="crm-person-row">
        <Button variant="ghost" onClick={() => onOpenCoach(task.coach_id)} className="crm-person">
          <CrmAvatar name={coach?.name ?? task.title} size={32} />
          <span className="min-w-0 flex-1">
            <span className="crm-row-name">{task.title}</span>
            <span className="crm-row-line">{[coach && `${coach.name}, ${coach.school}`, task.description].filter(Boolean).join(' · ')}</span>
            {task.due_at && <span className="crm-row-line crm-late md:hidden!">{lateness(task.due_at, now)}</span>}
          </span>
          {task.due_at && <span className="crm-row-when crm-late max-md:hidden">{lateness(task.due_at, now)}</span>}
        </Button>
        <Button
          variant="ghost"
          disabled={busy === task.id}
          onClick={() => save(task.id, async () => { await completeCrmTask(task.id); props.onTaskDone(task.id); }, 'Couldn’t finish the task')}
          className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 gap-1 px-3')}
        >
          <IconCheck size={14} aria-hidden /> Done
        </Button>
      </li>
    );
  });
  const toWrite = followUps.filter(canEmail);
  const rows = [
    ...taskRows,
    ...followUps.map((c) => person(c, c.school, lateness(c.next_follow_up_at!, now), 'Move')),
  ];

  return (
    <CrmCard
      title="Follow up"
      note={rows.length > 0 ? `${rows.length} due` : undefined}
      action={toWrite.length > 1 && <Button variant="ghost" onClick={() => write(toWrite.map((c) => ({ coachId: c.id })))} className={CRM_SECONDARY_ACTION_CLASS}>Write to all {toWrite.length}, one by one</Button>}
    >
      {tasksError && (
        <div className="px-4 pb-3">
          <CrmNotice tone="danger" title="Couldn’t load your tasks" action={<Button variant="ghost" onClick={props.onRetryTasks} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
            {tasksError}
          </CrmNotice>
        </div>
      )}
      {rows.length === 0 ? (
        !tasksError && <p className="crm-card__empty">{loading || !tasks ? 'Loading your follow-ups' : 'Nothing is due today.'}</p>
      ) : (
        <ul className="crm-rows">{all ? rows : rows.slice(0, SHOWN)}</ul>
      )}
      {rows.length > SHOWN && (
        <Button variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </Button>
      )}
      {noNextStep.length > 0 && (
        <>
          <Button variant="ghost" aria-expanded={undated} onClick={() => setUndated((v) => !v)} className="crm-more">
            <span className="flex-1 text-left">
              {noNextStep.length === 1 ? '1 coach you’re talking to has no next step' : `${noNextStep.length} coaches you’re talking to have no next step`}
            </span>
            <IconChevronDown size={16} aria-hidden className={cn('transition-transform', undated && 'rotate-180')} />
          </Button>
          {undated && (
            <ul className="crm-rows crm-rows--fold">{noNextStep.map((c) => person(c, c.school, null, 'Set'))}</ul>
          )}
        </>
      )}
    </CrmCard>
  );
}
