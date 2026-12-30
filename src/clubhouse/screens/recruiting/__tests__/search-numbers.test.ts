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

  it.each(['+1', '+1 555', '1-555-010', '1555010', '+1 (555) 010', '1 555 010 44'])('finds the phone as a leading 1 is typed: %s', (q) => {
    expect(matchesQuery(who({ phone: '(555) 010-4418' }), q)).toBe(true);
    expect(matchesQuery(who({ phone: '1-555-010-4418' }), q)).toBe(true);
  });

  it.each(['555/010/7788', '555–010–7788', '555\u00a0010\u00a07788', '555.010.7788'])('finds a number written %s in the notes by its digits', (written) => {
    expect(matchesQuery(who({ notes: `His dad: ${written}.` }), '5550107788')).toBe(true);
  });

  it.each(['10/14/2026', '10-14-2026', '10142026', '10.14.2026'])('finds a date however its parts are joined: %s', (q) => {
    expect(matchesQuery(who({ notes: 'Seen 10/14/2026.' }), q)).toBe(true);
    // The leading 1 of a date is not a phone's: 014-2026 is another number.
    expect(matchesQuery(who({ phone: '(555) 014-2026' }), q)).toBe(false);
  });

  it('never takes a whole number piece by piece from other facts', () => {
    expect(matchesQuery(who({ phone: '(555) 010-4418', classYear: 2027 }), '555 010 2027')).toBe(false);
    expect(matchesQuery(who({ phone: '(555) 010-4418', notes: 'Camp 2028' }), '555 010 2028')).toBe(false);
    expect(matchesQuery(who({ phone: '(010) 555-4418' }), '555 010 4418')).toBe(false);
  });

  it('still finds an area code or the last four with a class year', () => {
    const p = who({ phone: '(555) 010-4418', classYear: 2027 });
    expect(matchesQuery(p, '555 2027')).toBe(true);
    expect(matchesQuery(p, '4418 2027')).toBe(true);
    expect(matchesQuery(p, '555 2028')).toBe(false);
  });
});
