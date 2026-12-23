import { describe, expect, it } from 'vitest';
import { schoolKey } from '../school-key';

describe('schoolKey', () => {
  // The same names are in supabase/tests/rls/crm_competitors.sql, so the two can't drift apart unseen.
  it.each([
    ['  Rivals   State ', 'rivals state'],
    ['\tRivals\n State\u00a0', 'rivals state'],
    ['', ''],
  ])('reads %j as %j', (name, key) => expect(schoolKey(name)).toBe(key));

  it('has a key for a coach with no school', () => {
    expect(schoolKey(null)).toBe('');
  });
});
