import { describe, expect, it } from 'vitest';
import { ANY_APP, competitorToName, indexCompetitors, liveOn, proofDate, shortDate, teamWords, usePicked, type Product, type SchoolUse } from '../competitors';

const product = (id: string, over: Partial<Product> = {}): Product => ({ id, name: id, shortName: id, company: null, kind: 'app', closeness: 3, price: null, inLatest: true, ...over });
const use = (school: string, productId: string, over: Partial<SchoolUse> = {}): SchoolUse => ({
  schoolKey: school.toLowerCase(), school, productId, word: 'confirmed', foundWord: 'confirmed', answer: null, answeredAt: null, answerProgram: null,
  programs: ['mens'], proofs: 1, newestOn: null, newestExact: 'day', newestFoundAt: null, inLatest: true, ...over,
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
    uses: [use('Sure', 'app'), use('Likely', 'app', { word: 'likely' }), use('Unsure', 'app', { word: 'unsure' }), use('Past', 'app', { word: 'past' }), use('Gear', 'gear')],
    names: [],
  });
  const picked = (wanted: string, unsure: boolean) => [...bySchool].filter(([, uses]) => uses.some((u) => usePicked(u, wanted, unsure))).map(([key]) => key);

  it('counts confirmed and likely, unsure only when asked, and never what is over', () => {
    expect(picked('app', false)).toEqual(['sure', 'likely']);
    expect(picked('app', true)).toEqual(['sure', 'likely', 'unsure']);
    expect(picked(ANY_APP, false)).toEqual(['sure', 'likely']);
    expect(picked('gear', false)).toEqual(['gear']);
  });
});

describe('competitorToName', () => {
  const app = (shortName: string, word: 'confirmed' | 'likely') => ({ kind: 'app' as const, word, shortName });
  it('names a rival only when one golf app is confirmed', () => {
    expect(competitorToName([app('Clippd', 'confirmed')])).toBe('Clippd');
    expect(competitorToName([app('Clippd', 'confirmed'), app('DECADE', 'likely'), { kind: 'gear', word: 'confirmed', shortName: 'Trackman' }])).toBe('Clippd');
    expect(competitorToName([app('Clippd', 'confirmed'), app('DECADE', 'confirmed')])).toBeNull();
    expect(competitorToName([app('Clippd', 'likely')])).toBeNull();
    expect(competitorToName([])).toBeNull();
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
