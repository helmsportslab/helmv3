'use client';

/**
 * TodayView: what to do now, most urgent first. Who is waiting for an answer, what you said you would do, who to write
 * to, who to ring and what is coming up. Each person appears once (today-plan.ts, call-list.ts).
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
import type { ContactKind } from '../coach/log-contact';
import type { Loaded } from '../results/use-load';
import { AnswerNext } from './AnswerNext';
import { CallCard } from './CallCard';
import { callList } from './call-list';
import { ComingUpCard } from './ComingUpCard';
import { FollowUpCard } from './FollowUpCard';
import { HowItWentCard } from './HowItWentCard';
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
  /** Opens a meeting that is over, to write down how it went. */
  onFinishEvent: (event: CRMEvent) => void;
  onSchedule: (coach: Coach) => void;
  /** A call was logged: what that changes on the coach. */
  onLogged: (coachId: string, updates: Partial<Coach>) => void;
  onChanged: () => void;
  onCoachAdded: () => void;
  onFollowUpSet: (coachId: string, followUpAt: string) => void;
  onLogTouch: (coach: Coach, kind?: ContactKind) => void;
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
  const signs = props.signs;
  // Without what they did there is no list: it would ring people who have a meeting.
  const calls = useMemo(
    () => (signs.data ? callList({ coaches, signs: signs.data, enrollments: props.enrollmentMap, exclude: plan.placed }) : []),
    [coaches, signs.data, props.enrollmentMap, plan.placed],
  );
  const placed = useMemo(() => new Set([...plan.placed, ...calls.map((c) => c.coach.id)]), [plan.placed, calls]);
  const noNextStep = useMemo(() => plan.noNextStep.filter((c) => !placed.has(c.id) && !interested.includes(c.id)), [plan.noNextStep, placed, interested]);
  const aboveReachOut = useMemo(() => new Set([...placed, ...interested]), [placed, interested]);

  return (
    <div className="space-y-4 lg:space-y-6">
      <AnswerNext list={list} coachById={coachById} onOpenCoach={onOpenCoach} onOpenInbox={props.onOpenInbox} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,740fr)_minmax(0,356fr)] lg:gap-6">
        <div className="space-y-4 lg:space-y-6">
          <HowItWentCard refreshKey={props.eventsKey} onFinish={props.onFinishEvent} onNoShow={(coachId, at) => { if (coachId && at) props.onFollowUpSet(coachId, at); }} />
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
          <CallCard rows={calls} loading={loading || (signs.loading && !signs.data)} failed={!!signs.error && !signs.data} onRetry={signs.reload} onOpenCoach={onOpenCoach} onLogged={props.onLogged} onTalked={(coach) => props.onLogTouch(coach, 'call')} onBook={props.onSchedule} />
          <TodayQueue
            loading={loading}
            coaches={coaches}
            exclude={aboveReachOut}
            onCoachClick={(coach) => onOpenCoach(coach.id)}
            onLogTouch={(coach) => props.onLogTouch(coach)}
            onSetAssignee={props.onSetAssignee}
            enrollmentMap={props.enrollmentMap}
            enrollmentsFailed={props.enrollmentsFailed}
            onSent={props.onSent}
          />
        </div>
        <div className="space-y-4 lg:space-y-6">
          <ComingUpCard refreshKey={props.eventsKey} onOpenEvent={props.onOpenEvent} onOpenCalendar={props.onOpenCalendar} />
          <IntentRankingPanel signs={props.signs} coaches={coaches} onCoachClick={onOpenCoach} exclude={placed} onShown={setInterested} />
        </div>
      </div>
    </div>
  );
}
