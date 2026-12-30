import { describe, expect, it } from 'vitest';
import { matchesQuery, type ChProspect } from '../../../data/recruiting-shape';
import { PREVIEW_PROSPECTS } from '../../../preview/fixtures-recruiting';

const who = (more: Partial<ChProspect>): ChProspect => ({ ...PREVIEW_PROSPECTS[0]!, email: null, phone: null, notes: null, ...more });

describe('Recruiting · search by a long number', () => {
  it.each(['5550104418', '(555) 010-4418', '555 010 4418', '010-4418', '1 555 010 4418', '+1 (555) 010-4418', '15550104418'])('finds a phone number typed as %s', (q) => {
    expect(matchesQuery(who({ phone: '(555) 010-4418' }), q)).toBe(true);
    expect(matchesQuery(who({ phone: '+1 555-010-4418' }), q)).toBe(true);
    expect(matchesQuery(who({ phone: '(555) 010-2290' }), q)).toBe(false);
  });

  it.each([
    ['2026-10-14', 'Seen 2026-10-14 at the Junior.'],
    ['10/14/2026', 'Seen 10/14/2026 at the Junior.'],
    ['10.14.2026', 'Seen 10.14.2026 at the Junior.'],
    ['5550107788', 'His dad: (555) 010-7788.'],
    ['1 555 010 7788', 'His dad: 555-010-7788.'],
    ['20261014', 'GHIN 20261014'],
    ['2026 2027', 'Rounds in 2026 and 2027.'],
  ])('finds %s in the notes', (q, notes) => {
    expect(matchesQuery(who({ phone: '(555) 010-4418', notes }), q)).toBe(true);
    expect(matchesQuery(who({ phone: '(555) 010-4418', notes: 'Long hitter.', classYear: 2030 }), q)).toBe(false);
  });

  it('never joins two different numbers in the notes into one', () => {
    expect(matchesQuery(who({ notes: 'Shot 71, 555 yards.\n010 4418' }), '5550104418')).toBe(false);
  });
});
