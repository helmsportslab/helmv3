'use client';

/**
 * TodayView: what to do now, most urgent first. Who is waiting for an answer, what you said you would do, who to write
 * to, and what is coming up. Each person appears once (today-plan.ts).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listMyDueTasks } from '@/app/golf/actions/crm-foundations';
import type { SignsByCoach } from '@/lib/crm/coach-signs';
import type { Coach, CrmAssignee } from '../../crm-config';
import type { CrmTask } from '../../types/foundations';
import type { CRMEvent } from '../CalendarView';
import type { EnrollmentState } from '../enrollment-state';
import { errorText } from '../error-text';
import { IntentRankingPanel } from '../IntentRankingPanel';
import { TodayQueue } from '../TodayQueue';
import { useWaiting } from '../inbox/use-waiting';
import type { Loaded } from '../results/use-load';
import { AnswerNext } from './AnswerNext';
import { ComingUpCard } from './ComingUpCard';
import { FollowUpCard } from './FollowUpCard';
import { planToday } from './today-plan';

interface TodayViewProps {
  coaches: Coach[];
  loading: boolean;
  /** Bumped when something was logged or answered elsewhere. */
  refreshKey: number;
  eventsKey: number;
  onOpenCoach: (coachId: string) => void;
  onOpenInbox: (person?: string) => void;
  onOpenCalendar: () => void;
  onOpenEvent: (event: CRMEvent) => void;
  onChanged: () => void;
  onCoachAdded: () => void;
  onFollowUpSet: (coachId: string, followUpAt: string) => void;
  onLogTouch: (coach: Coach) => void;
  onSetAssignee: (coachId: string, assignee: CrmAssignee | null) => void;
  enrollmentMap: Record<string, EnrollmentState>;
  enrollmentsFailed: boolean;
  signs: Loaded<SignsByCoach>;
  /** Someone in a batch got their email. */
  onSent: (coachId: string, followUpAt?: string | null) => void;
  /** What the page's line says, counted from what the page shows. Null until both lists are in. */
  onCounts: (counts: { waiting: number; due: number } | null) => void;
}

export function TodayView(props: TodayViewProps) {
  const { coaches, loading, refreshKey, onOpenCoach } = props;
  const list = useWaiting({ refreshKey, onChanged: props.onChanged, onCoachAdded: props.onCoachAdded });
  const [tasks, setTasks] = useState<CrmTask[] | null>(null);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const loadTasks = useCallback(() => {
    setTasksError(null);
    listMyDueTasks({ byEod: true }).then(setTasks, (err) => setTasksError(errorText(err)));
  }, []);
  useEffect(loadTasks, [loadTasks, refreshKey]);

  const coachById = useMemo(() => new Map(coaches.map((c) => [c.id, c] as const)), [coaches]);
  const plan = useMemo(
    () => planToday({ waiting: list.waiting ?? [], coaches, tasks: tasks ?? [], now: new Date() }),
    [list.waiting, coaches, tasks],
  );
  const { onCounts } = props;
  const waitingCount = list.waiting?.length ?? null;
  const dueCount = tasks && !loading ? tasks.length + plan.followUps.length : null;
  useEffect(() => {
    onCounts(waitingCount === null || dueCount === null ? null : { waiting: waitingCount, due: dueCount });
  }, [onCounts, waitingCount, dueCount]);

  const [interested, setInterested] = useState<string[]>([]);
  // Who shows interest is chosen after the plan, so they leave the undated list here.
  const noNextStep = useMemo(() => plan.noNextStep.filter((c) => !interested.includes(c.id)), [plan.noNextStep, interested]);
  const aboveReachOut = useMemo(() => new Set([...plan.placed, ...interested]), [plan.placed, interested]);

  return (
    <div className="space-y-4 lg:space-y-6">
      <AnswerNext list={list} coachById={coachById} onOpenCoach={onOpenCoach} onOpenInbox={props.onOpenInbox} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,740fr)_minmax(0,356fr)] lg:gap-6">
        <div className="space-y-4 lg:space-y-6">
          <FollowUpCard
            tasks={tasks}
            tasksError={tasksError}
            onRetryTasks={loadTasks}
            onTaskDone={(id) => { setTasks((prev) => (prev ?? []).filter((t) => t.id !== id)); props.onChanged(); }}
            followUps={plan.followUps}
            noNextStep={noNextStep}
            coachById={coachById}
            loading={loading}
            onOpenCoach={onOpenCoach}
            onFollowUpSet={props.onFollowUpSet}
            signs={props.signs.data}
            onSent={props.onSent}
          />
          <TodayQueue
            loading={loading}
            coaches={coaches}
            exclude={aboveReachOut}
            onCoachClick={(coach) => onOpenCoach(coach.id)}
            onLogTouch={props.onLogTouch}
            onSetAssignee={props.onSetAssignee}
            enrollmentMap={props.enrollmentMap}
            enrollmentsFailed={props.enrollmentsFailed}
            onSent={props.onSent}
          />
        </div>
        <div className="space-y-4 lg:space-y-6">
          <ComingUpCard refreshKey={props.eventsKey} onOpenEvent={props.onOpenEvent} onOpenCalendar={props.onOpenCalendar} />
          <IntentRankingPanel signs={props.signs} coaches={coaches} onCoachClick={onOpenCoach} exclude={plan.placed} onShown={setInterested} />
        </div>
      </div>
    </div>
  );
}
