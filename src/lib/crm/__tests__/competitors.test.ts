import { describe, expect, it } from 'vitest';
import { ANY_APP, competitorToName, indexCompetitors, liveOn, proofDate, shortDate, teamWords, usePicked, type Product, type SchoolUse, type TeamUse } from '../competitors';

const product = (id: string, over: Partial<Product> = {}): Product => ({ id, name: id, shortName: id, company: null, kind: 'app', closeness: 3, price: null, inLatest: true, ...over });
const use = (school: string, productId: string, over: Partial<SchoolUse> = {}): SchoolUse => ({
  schoolKey: school.toLowerCase(), school, productId, word: 'confirmed', foundWord: 'confirmed', answer: null, answeredAt: null, answerProgram: null,
  surePrograms: [], programs: ['mens'], proofs: 1, newestOn: null, newestExact: 'day', newestFoundAt: null, inLatest: true, ...over,
});

describe('indexCompetitors', () => {
  it('leaves out what he said they never used, and puts the surest first', () => {
    const { bySchool } = indexCompetitors({
      products: [product('a'), product('b'), product('c')],
      uses: [use('State', 'a', { word: 'unsure' }), use('State', 'b'), use('State', 'c', { word: 'no', answer: 'never' })],
      names: [],
    });
    expect(bySchool.get('state')!.map((u) => u.productId)).toEqual(['b', 'a']);
  });

  it('finds the same proof under two spellings he said are one school', () => {
    const index = indexCompetitors({ products: [], uses: [], names: [{ foundKey: 'usc', foundName: 'USC', school: 'University of Southern California' }, { foundKey: 'usf', foundName: 'USF', school: null }] });
    expect(index.keyOf('USC')).toBe('university of southern california');
    expect(index.keyOf('  USF ')).toBe('usf');
  });
});

describe('usePicked', () => {
  const { bySchool } = indexCompetitors({
    products: [product('app'), product('gear', { kind: 'gear' })],
    uses: [use('Sure', 'app'), use('Likely', 'app', { word: 'likely' }), use('Unsure', 'app', { word: 'unsure' }), use('Past', 'app', { word: 'past' }), use('Gear', 'gear'), use('Club', 'app', { programs: ['club golf'] }), use('Office', 'gear', { programs: ['department'] })],
    names: [],
  });
  const picked = (wanted: string, unsure: boolean) => [...bySchool].filter(([, uses]) => uses.some((u) => usePicked(u, wanted, unsure))).map(([key]) => key);

  it('counts confirmed and likely, unsure only when asked, and never what is over', () => {
    expect(picked('app', false)).toEqual(['sure', 'likely']);
    expect(picked('app', true)).toEqual(['sure', 'likely', 'unsure']);
    expect(picked(ANY_APP, false)).toEqual(['sure', 'likely']);
    // Gear and office count for the whole department. A golf app doesn't.
    expect(picked('gear', false)).toEqual(['gear', 'office']);
  });
});

describe('competitorToName', () => {
  const app = (shortName: string, over: Partial<TeamUse> = {}) => ({ kind: 'app' as const, shortName, word: 'confirmed' as const, foundWord: 'confirmed' as const, programs: ['mens'], surePrograms: over.programs ?? ['mens'], answer: null, answerProgram: null, ...over });

  it('names a rival only when one golf app is confirmed', () => {
    expect(competitorToName([app('Clippd')], 'mens')).toBe('Clippd');
    expect(competitorToName([app('Clippd'), app('DECADE', { word: 'likely' }), { ...app('Trackman'), kind: 'gear' }], 'mens')).toBe('Clippd');
    expect(competitorToName([app('Clippd'), app('DECADE')], 'mens')).toBeNull();
    expect(competitorToName([app('Clippd', { word: 'likely' })], 'mens')).toBeNull();
    expect(competitorToName([], 'mens')).toBeNull();
  });

  it('never tells a coach what only the other team, a club or the department uses', () => {
    expect(competitorToName([app('Clippd')], 'womens')).toBeNull();
    expect(competitorToName([app('Clippd')], 'both')).toBe('Clippd');
    expect(competitorToName([app('Clippd', { programs: ['mens', 'unknown'] })], 'womens')).toBeNull();
    expect(competitorToName([app('Clippd', { programs: ['unknown'] })], 'womens')).toBe('Clippd');
    expect(competitorToName([app('Clippd', { programs: ['club golf', 'department'] })], 'mens')).toBeNull();
  });

  it('goes by each team’s own proof when only one team’s is good enough', () => {
    const split = app('Clippd', { programs: ['mens', 'womens'], surePrograms: ['mens'] });
    expect(competitorToName([split], 'mens')).toBe('Clippd');
    expect(competitorToName([split], 'womens')).toBeNull();
    expect(competitorToName([app('Clippd', { programs: ['mens', 'unknown'], surePrograms: ['unknown'] })], 'mens')).toBeNull();
  });

  it('takes his answer for the team he gave it for', () => {
    const said = (answerProgram: 'womens' | 'both' | null) => app('Clippd', { answer: 'uses', answerProgram, foundWord: 'likely', programs: ['mens'] });
    expect(competitorToName([said('womens')], 'mens')).toBeNull();
    expect(competitorToName([said('womens')], 'womens')).toBe('Clippd');
    expect(competitorToName([said('both')], 'mens')).toBe('Clippd');
    expect(competitorToName([said(null)], 'mens')).toBe('Clippd');
  });
});

describe('words on screen', () => {
  it('writes a date only as exact as it is known', () => {
    expect(shortDate('2026-12-09', 'day')).toBe('Dec 9, 2026');
    expect(shortDate('2026-12-01', 'month')).toBe('Dec 2026');
    expect(shortDate('2026-01-01', 'year')).toBe('2026');
    expect(proofDate('2026-12-22', 'live')).toBe('Seen live Dec 22, 2026');
    expect(proofDate(null, null)).toBe('No date');
    expect(liveOn('undated (live 2026-12-22)')).toBe('2026-12-22');
    expect(liveOn('undated (page loads 2026-12-22)')).toBeNull();
  });

  it('says whose it is', () => {
    expect(teamWords(['womens', 'mens'])).toBe('Men’s and women’s');
    expect(teamWords([], 'womens')).toBe('Women’s');
    expect(teamWords(['department'])).toBe('Athletics department');
    expect(teamWords(['unknown'])).toBe('Team not named');
  });
});
