import { format } from 'date-fns';
import { lateness } from '../today/today-plan';
import type { CrmTask } from '../../types/foundations';

const KIND: Record<CrmTask['kind'], string | null> = {
  general: null,
  follow_up: 'Follow-up',
  call: 'Call',
  demo: 'Demo',
  email: 'Email',
  research: 'Research',
};

/** "2 days late", "Today", "Dec 23". */
export function dueWords(iso: string, now: Date): { text: string; late: boolean } {
  const due = new Date(iso);
  const late = due.getTime() < now.getTime();
  const today = due.toDateString() === now.toDateString();
  return { text: late ? lateness(iso, now) : today ? `Today, ${format(due, 'h:mm a')}` : format(due, 'MMM d'), late };
}

/** What a task is, under its title. Normal priority and a general task say nothing, so they are left out. */
export function taskLine(task: Pick<CrmTask, 'kind' | 'priority' | 'description'>): string {
  const priority = { low: 'Low priority', normal: null, high: 'High priority', urgent: 'Urgent' }[task.priority];
  return [KIND[task.kind], priority, task.description].filter(Boolean).join(' · ');
}

const RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const;

/** Soonest first, undated last, and the more urgent of two due together. */
export function sortOpenTasks(tasks: readonly CrmTask[]): CrmTask[] {
  const due = (t: CrmTask) => (t.due_at ? Date.parse(t.due_at) : Number.POSITIVE_INFINITY);
  return tasks
    .filter((t) => t.status === 'pending' || t.status === 'in_progress')
    .sort((a, b) => (due(a) === due(b) ? RANK[a.priority] - RANK[b.priority] : due(a) - due(b)));
}
