import { describe, expect, it } from 'vitest';
import type { CrmTask } from '../../../types/foundations';
import { dueWords, sortOpenTasks, taskLine } from '../task-words';

const now = new Date(2026, 11, 21, 12);
const task = (id: string, over: Partial<CrmTask>) => ({ id, status: 'pending', priority: 'normal', due_at: null, kind: 'general', ...over }) as CrmTask;

describe('task words', () => {
  it('says when a task is due', () => {
    expect(dueWords(new Date(2026, 11, 19, 9).toISOString(), now)).toEqual({ text: '2 days late', late: true });
    expect(dueWords(new Date(2026, 11, 21, 15).toISOString(), now)).toEqual({ text: 'Today, 3:00 PM', late: false });
    expect(dueWords(new Date(2026, 11, 23, 9).toISOString(), now)).toEqual({ text: 'Dec 23', late: false });
  });
  it('leaves out what is ordinary', () => {
    expect(taskLine({ kind: 'general', priority: 'normal', description: null })).toBe('');
    expect(taskLine({ kind: 'call', priority: 'urgent', description: 'About pricing' })).toBe('Call · Urgent · About pricing');
  });
  it('puts the soonest first, then the more urgent, then undated ones, without the finished', () => {
    const at = new Date(2026, 11, 22).toISOString();
    expect(sortOpenTasks([
      task('undated', {}), task('done', { status: 'completed', due_at: at }), task('normal', { due_at: at }), task('urgent', { due_at: at, priority: 'urgent' }),
    ]).map((t) => t.id)).toEqual(['urgent', 'normal', 'undated']);
  });
});
