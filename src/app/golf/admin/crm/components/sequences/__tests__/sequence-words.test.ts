import { describe, expect, it } from 'vitest';
import type { CrmSequenceEnrollment } from '@/app/golf/actions/crm-sequences';
import { progressWords, waitHours, waitParts, waitWords } from '../sequence-words';

const now = new Date(2026, 11, 21, 12).getTime();
const person = (over: Partial<CrmSequenceEnrollment>) => ({ status: 'active', current_step: 1, next_send_at: null, completed_at: null, stopped_at: null, stop_reason: null, ...over }) as CrmSequenceEnrollment;

describe('sequence words', () => {
  it('says when a step goes out', () => {
    expect([waitWords(0, true), waitWords(72, false), waitWords(24, true), waitWords(5, false)]).toEqual(['As soon as they join', '3 days later', '1 day after they join', '5 hours later']);
  });
  it('gives back the hours it was given', () => {
    for (const hours of [0, 5, 24, 36, 72]) { const { amount, unit } = waitParts(hours); expect(waitHours(amount, unit)).toBe(hours); }
  });
  it('names the next email, not the last one sent', () => {
    expect(progressWords(person({ next_send_at: new Date(2026, 11, 23).toISOString() }), now).text).toBe('Email 2 due Dec 23');
    expect(progressWords(person({ next_send_at: new Date(2026, 5, 17).toISOString() }), now)).toEqual({ text: 'Email 2 was due Jun 17', late: true });
    expect(progressWords(person({ status: 'paused' }), now).text).toBe('Paused before email 2');
    expect(progressWords(person({ status: 'stopped', stop_reason: 'replied', stopped_at: new Date(2026, 11, 1).toISOString() }), now).text).toBe('They replied, Dec 1');
  });
});
