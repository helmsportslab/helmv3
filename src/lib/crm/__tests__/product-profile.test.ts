import { describe, expect, it } from 'vitest';
import { readProfile } from '../product-profile';

describe('readProfile', () => {
  it('reads both sides of the comparison under any of the names the file uses', () => {
    const { ours, theirs, compared } = readProfile('Rival Ltd', { compared_with_golfhelm: { golfhelm_leads: ['Runs the whole team'], they_are_ahead: ['Shot tracking'] } });
    expect(ours).toEqual(['Runs the whole team']);
    expect(theirs).toEqual(['Shot tracking']);
    expect(compared).toBeNull();
  });

  it('reads both sides back out of one string, and keeps a bracketed semicolon in its point', () => {
    const versus = 'Where they are ahead: Shot tracking; an app (built; not live) Where golfhelm is ahead: Runs the whole team; Lineups';
    expect(readProfile(null, { compared_with_golfhelm: versus })).toMatchObject({ theirs: ['Shot tracking', 'An app (built; not live)'], ours: ['Runs the whole team', 'Lineups'], compared: null });
  });

  it('keeps a comparison that is plain text as text', () => {
    expect(readProfile(null, { compared_with_golfhelm: 'Only does recruiting.' })).toMatchObject({ ours: [], theirs: [], compared: 'Only does recruiting.' });
  });

  it('leaves out what was not found instead of printing it', () => {
    expect(readProfile(null, { founded_year: 'Not found', employees: 'unknown', useful_to_know: ['None found', 'Ask who pays'] })).toMatchObject({ since: null, employees: null, goodToKnow: ['Ask who pays'] });
    expect(readProfile(null, null)).toEqual({ line: null, since: null, employees: null, about: null, ours: [], theirs: [], compared: null, goodToKnow: [] });
  });

  it('takes the year and the head count, and not the ones about somebody else', () => {
    expect(readProfile(null, { founded_year: '2016 (incorporated 10 Feb 2016)', employees: '11-50, by LinkedIn' })).toMatchObject({ since: '2016', employees: '11 to 50' });
    expect(readProfile(null, { founded_year: '1998 (parent company)', employees: '900 (parent company)' })).toMatchObject({ since: null, employees: null });
  });
});
