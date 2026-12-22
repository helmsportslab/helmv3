import { format } from 'date-fns';
import type { CrmSequenceEnrollment, SequenceEnrollmentStopReason, SequenceTriggerKind } from '@/app/golf/actions/crm-sequences';
import { isEnrollmentStalled } from '../enrollment-state';
import { count } from '../results/numbers';

const day = (iso: string) => format(new Date(iso), 'MMM d');

/** When a step goes out: "3 days later". The first one counts from the day the coach joined. */
export function waitWords(hours: number, first: boolean): string {
  if (hours <= 0) return first ? 'As soon as they join' : 'Right after the last one';
  const long = hours % 24 === 0 ? count(hours / 24, 'day') : count(hours, 'hour');
  return `${long} ${first ? 'after they join' : 'later'}`;
}

/** Hours as the number and unit a person would type. */
export function waitParts(hours: number): { amount: number; unit: 'days' | 'hours' } {
  return hours > 0 && hours % 24 !== 0 ? { amount: hours, unit: 'hours' } : { amount: hours / 24, unit: 'days' };
}
export const waitHours = (amount: number, unit: 'days' | 'hours') => (unit === 'days' ? amount * 24 : amount);

const STOPPED: Record<SequenceEnrollmentStopReason, string> = {
  replied: 'They replied',
  unsubscribed: 'They unsubscribed',
  bounced: 'Their address bounced',
  manual: 'You stopped it',
  sequence_completed: 'Finished',
};

/** Where one coach is in the sequence. `current_step` is the last email that went. `late` when the next was due long ago. */
export function progressWords(e: CrmSequenceEnrollment, now = Date.now()): { text: string; late: boolean } {
  if (e.status === 'completed') return { text: e.completed_at ? `Finished ${day(e.completed_at)}` : 'Finished', late: false };
  if (e.status === 'stopped') return { text: `${e.stop_reason ? STOPPED[e.stop_reason] : 'Stopped'}${e.stopped_at ? `, ${day(e.stopped_at)}` : ''}`, late: false };
  const next = `Email ${e.current_step + 1}`;
  if (e.status === 'paused') return { text: `Paused before email ${e.current_step + 1}`, late: false };
  if (!e.next_send_at) return { text: `${next} is next`, late: false };
  return { text: `${next} ${Date.parse(e.next_send_at) < now ? 'was due' : 'due'} ${day(e.next_send_at)}`, late: isEnrollmentStalled(e, now) };
}

/** How coaches get into a sequence. */
export const JOINS: Record<SequenceTriggerKind, string> = {
  manual: 'You add coaches',
  status_change: 'Coaches join when their stage changes',
  segment_match: 'Coaches join when they match a saved list',
};
