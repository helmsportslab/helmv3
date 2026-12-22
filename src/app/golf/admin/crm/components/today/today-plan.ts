/**
 * Who goes where on Today. One person can be waiting for an answer, overdue for a follow-up and opening every email at
 * once, and used to be listed three times. Each person appears once, in the most urgent place they qualify for:
 * waiting, then follow up, then the calls (call-list.ts), then showing interest. Pure, so the rules can be tested without a screen.
 */
import type { WaitingItem, WaitingKind } from '@/lib/crm/activity-model';
import { isInterested, type SignsByCoach } from '@/lib/crm/coach-signs';
import type { Coach } from '../../crm-config';
import { isSuppressedEmailStatus } from '../../page-contracts';
import type { CrmTask } from '../../types/foundations';

/** A demo request is the strongest ask, then a written reply, then a visit nobody spoke about. "Stop" asks for nothing. */
const ASK: Record<WaitingKind, number> = { request: 0, reply: 1, visit: 2 };
const askOf = (item: WaitingItem) => (item.stop ? 3 : ASK[item.kind]);
const CLOSED = new Set(['won', 'lost']);
/** Stages where a coach is in play, so having no next step means they were forgotten. */
const IN_PLAY = new Set(['contacted', 'engaged', 'proposal']);

const personOf = (item: WaitingItem) => item.coachId ?? item.email.trim().toLowerCase();

/** Strongest ask first, longest wait first, and one row per person. */
export function orderWaiting(items: readonly WaitingItem[]): WaitingItem[] {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => askOf(a) - askOf(b) || a.at.localeCompare(b.at))
    .filter((item) => !seen.has(personOf(item)) && !!seen.add(personOf(item)));
}

export interface TodayPlan {
  followUps: Coach[];
  /** In play with no follow-up date. Someone who can't be emailed is left out; a follow-up somebody planned never is. */
  noNextStep: Coach[];
  /** Everyone above, so later lists can leave them out. */
  placed: Set<string>;
}

export function planToday(input: {
  waiting: readonly WaitingItem[];
  coaches: readonly Coach[];
  tasks: readonly Pick<CrmTask, 'coach_id'>[];
  now: Date;
}): TodayPlan {
  const placed = new Set(input.waiting.map((w) => w.coachId).filter((id): id is string => !!id));
  for (const task of input.tasks) if (task.coach_id) placed.add(task.coach_id);

  const endOfToday = new Date(input.now);
  endOfToday.setHours(23, 59, 59, 999);
  const open = input.coaches.filter((c) => !CLOSED.has(c.status) && !c.is_archived && !placed.has(c.id));

  const followUps = open
    .filter((c) => c.next_follow_up_at && Date.parse(c.next_follow_up_at) <= endOfToday.getTime())
    .sort((a, b) => a.next_follow_up_at!.localeCompare(b.next_follow_up_at!));
  for (const c of followUps) placed.add(c.id);

  const noNextStep = open
    .filter((c) => IN_PLAY.has(c.status) && !c.next_follow_up_at && !isSuppressedEmailStatus(c.email_status))
    .sort((a, b) => b.priority - a.priority || (a.last_contacted_at ?? '').localeCompare(b.last_contacted_at ?? ''));

  return { followUps, noNextStep, placed };
}

/** Who has had enough time to answer. The server checks again, and refuses a third follow-up. */
const TIME_TO_ANSWER = 4 * 86_400_000;

/**
 * Who a follow-up can go to without a word written for them: contacted, able to get email, and they did nothing yet.
 * Those due come first. Nobody is in it until what coaches did is known.
 */
export function toFollowUp({ followUps, noNextStep, signs, now }: Pick<TodayPlan, 'followUps' | 'noNextStep'> & { signs: SignsByCoach | null | undefined; now: number }): Coach[] {
  if (!signs) return [];
  return [...followUps, ...noNextStep].filter((c) =>
    c.status === 'contacted' && !!c.email && (!c.email_status || c.email_status === 'valid')
    && !!c.last_contacted_at && Date.parse(c.last_contacted_at) <= now - TIME_TO_ANSWER
    && !isInterested(signs[c.id]));
}

/** How the day is going: the coaches contacted since midnight, and how many weekdays the schools left will take. */
export function pace({ coaches, goal, left, now }: { coaches: readonly Pick<Coach, 'last_contacted_at'>[]; goal: number; left: number; now: Date }): { done: number; days: number | null } {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const done = coaches.filter((c) => c.last_contacted_at && Date.parse(c.last_contacted_at) >= midnight).length;
  return { done, days: goal > 0 && left > 0 ? Math.ceil(left / goal) : null };
}

/** "Today", "1 day late", "17 days late". Counted in calendar days, so 9 am yesterday is a day late at 8 am. */
export function lateness(iso: string, now: Date): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((day(now) - day(new Date(iso))) / 86_400_000);
  if (days <= 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'} late`;
}

/** 9 in the morning, local time, `days` from now. */
export function morningIn(days: number, now: Date = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}
