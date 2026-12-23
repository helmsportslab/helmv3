import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { collapseRetries } from '../data/coachhelm-chat-thread';

const step = (id: string, done?: string, extra: object = {}) => ({ id, label: 'Drawing', state: 'done' as const, ...(done ? { done } : {}), ...extra });

describe('collapseRetries', () => {
  it('folds six recovered drawing retries into one line with a count, in the first one’s place', () => {
    const all = [step('read', 'Read 41 figures'), ...Array.from({ length: 6 }, (_, i) => step(`t${i}`, 'One drawing was retried')), step('final', 'Drew the chart')];
    const out = collapseRetries(all as never);
    expect(out.map((s) => s.id)).toEqual(['read', 't0', 'final']);
    expect(out[1]!.done).toBe('6 drawings were retried');
  });

  it('keeps a single retry as it was and tells each kind of step apart', () => {
    const out = collapseRetries([step('a', 'One drawing was retried'), step('b', 'One read was retried'), step('c', 'One read was retried')] as never);
    expect(out.map((s) => s.done)).toEqual(['One drawing was retried', '2 reads were retried']);
  });

  it('never folds a real failure or an ordinary step', () => {
    const failed = { id: 'f', label: 'Drawing', state: 'failed' as const };
    const out = collapseRetries([failed, step('x', 'Read 3 rounds')] as never);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(failed);
  });
});
