import { describe, expect, it } from 'vitest';
import type { CrmAutomation } from '@/lib/crm/automations-engine';
import { fieldOf, opsFor, parseValue, ruleWords, valueText } from '../automation-words';

describe('automation words', () => {
  it('gives the rule engine the type it compares: priority is a number, "is one of" is a list', () => {
    expect(parseValue('coach.priority', 'eq', '2')).toBe(2);
    expect(parseValue('coach.priority', 'in', '1, 2')).toEqual([1, 2]);
    expect(parseValue('coach.division', 'in', 'D1')).toEqual(['D1']);
    expect(parseValue('coach.conference', 'eq', ' Big Ten ')).toBe('Big Ten');
    expect(parseValue('coach.conference', 'is_null', 'x')).toBeUndefined();
    expect(valueText([1, 2])).toBe('1, 2');
  });
  it('offers only comparisons that can be true', () => {
    expect(opsFor(fieldOf('coach.tags'))).toEqual(['contains']);
    expect(opsFor(fieldOf('coach.division'))).not.toContain('gte');
  });
  it('says the whole rule', () => {
    const rule = {
      trigger_event: 'email.opened',
      conditions: [{ field: 'coach.status', op: 'eq', value: 'contacted' }],
      actions: [{ kind: 'set_coach_status', params: { value: 'engaged' } }, { kind: 'enroll_in_sequence', params: { sequence_id: 's1' } }],
    } as unknown as CrmAutomation;
    expect(ruleWords(rule, new Map([['s1', 'Welcome']]))).toBe('When a coach opens an email and their stage is Contacted, move them to Engaged, then add them to Welcome.');
    expect(ruleWords(rule)).toContain('a sequence that was deleted');
  });
});
