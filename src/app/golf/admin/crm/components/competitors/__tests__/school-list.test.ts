import { describe, expect, it } from 'vitest';
import { ANY_APP, indexCompetitors, type Competitors, type Product, type SchoolUse } from '@/lib/crm/competitors';
import type { Division } from '../../../crm-config';
import { ANYTHING, schoolsUsing, findToCheck, openCount, schoolRows, schoolsByProduct, searchSchools } from '../school-list';

const products: Product[] = [
  { id: 'clippd', name: 'Clippd', shortName: 'Clippd', company: null, kind: 'app', closeness: 5, price: null, inLatest: true },
  { id: 'arms', name: 'ARMS', shortName: 'ARMS', company: null, kind: 'office', closeness: 0, price: null, inLatest: true },
  { id: 'board', name: 'LeaderboardKing', shortName: 'LeaderboardKing', company: null, kind: 'gear', closeness: 0, price: null, inLatest: true },
];
const schoolUse = (school: string, productId: string, over: Partial<SchoolUse> = {}): SchoolUse => ({
  schoolKey: school.toLowerCase(), school, productId, word: 'confirmed', foundWord: 'confirmed', answer: null, answeredAt: null, answerProgram: null,
  programs: ['mens'], surePrograms: ['mens'], proofs: 1, newestOn: null, newestExact: 'day', newestFoundAt: null, inLatest: true, ...over,
});
const coach = (school: string, division: Division = 'D1') => ({ school, division });
const check = (schools: string[], data: Partial<Competitors>) => {
  const all = { products, uses: [], names: [], ...data };
  const index = indexCompetitors(all);
  return findToCheck(schoolRows(schools.map((s) => coach(s)), index), index, all);
};

describe('schoolRows', () => {
  it('counts a school once, whatever the case and spaces, and both spellings of a joined one', () => {
    const index = indexCompetitors({ products, uses: [schoolUse('University of Findlay', 'clippd')], names: [{ foundKey: 'findlay university', foundName: 'Findlay University', school: 'University of Findlay' }] });
    const rows = schoolRows([coach('Findlay University'), coach('University of Findlay'), coach('university  of findlay '), coach('Other')], index);
    expect(rows.map((r) => [r.school, r.coaches, r.uses.length])).toEqual([['Other', 1, 0], ['University of Findlay', 3, 1]]);
    expect(schoolsByProduct(rows).get('clippd')).toBe(1);
  });
});

describe('schoolsUsing', () => {
  const index = indexCompetitors({ products, uses: [schoolUse('A', 'clippd', { word: 'likely', newestOn: '2025-01-01' }), schoolUse('B', 'clippd', { newestOn: '2026-01-01' }), schoolUse('C', 'arms')], names: [] });
  const rows = schoolRows([coach('A', 'D2'), coach('B'), coach('C'), coach('D')], index);
  const names = (uses: string, word: 'all' | 'likely' = 'all', division = 'all') => schoolsUsing(rows, { uses, word, division }).map((r) => r.school);

  it('puts the newest proof first and keeps to every filter', () => {
    expect(names(ANY_APP)).toEqual(['B', 'A']);
    expect(names(ANYTHING)).toEqual(['B', 'A', 'C']);
    expect(names('clippd', 'likely')).toEqual(['A']);
    expect(names('clippd', 'all', 'D2')).toEqual(['A']);
  });
});

describe('findToCheck', () => {
  it('asks about unsure golf apps, and leaves unsure office tools on their schools', () => {
    const { unsure } = check(['A', 'B'], { uses: [schoolUse('A', 'clippd', { word: 'unsure' }), schoolUse('B', 'arms', { word: 'unsure' })] });
    expect(unsure.map((u) => u.row.school)).toEqual(['A']);
  });

  it('counts a question for each app, not for each school', () => {
    const uses = [schoolUse('A', 'clippd', { word: 'unsure' }), schoolUse('A', 'second', { word: 'unsure' })];
    const two = [...products, { ...products[0]!, id: 'second', shortName: 'Second' }];
    expect(openCount(check(['A'], { products: two, uses }))).toBe(2);
  });

  it('asks about golf proof at a school he doesn’t have, and suggests who it could be', () => {
    const uses = [schoolUse('USC', 'clippd'), schoolUse('Far Away', 'clippd', { programs: ['department'] })];
    const { unknown } = check(['University of Southern California', 'University of South Carolina, Columbia', 'Miles College'], { uses });
    expect(unknown).toEqual([expect.objectContaining({ school: 'USC', suggestions: ['University of South Carolina, Columbia', 'University of Southern California'] })]);
  });

  it('asks about two spellings once, but not about two schools that research told apart', () => {
    const findlay = [schoolUse('Findlay University', 'clippd'), schoolUse('University of Findlay', 'clippd')];
    const cross = [schoolUse('College of the Holy Cross', 'arms'), schoolUse('Holy Cross College', 'board')];
    const his = ['Findlay University', 'University of Findlay', 'College of the Holy Cross', 'Holy Cross College'];
    expect(check(his, { uses: [...findlay, ...cross] }).twins.map((t) => t.a.school)).toEqual(['Findlay University']);
    expect(check(his, { uses: findlay.slice(1) }).twins).toHaveLength(1);
    expect(check(his, { uses: [] }).twins).toEqual([]);
    const names = ['Findlay University', 'University of Findlay'].map((n) => ({ foundKey: n.toLowerCase(), foundName: n, school: n }));
    expect(check(his, { uses: findlay, names }).twins).toEqual([]);
  });

  it('asks again only when research found something new that points the other way', () => {
    const said = (over: Partial<SchoolUse>) => check(['A'], { uses: [schoolUse('A', 'clippd', { answer: 'never', word: 'no', answeredAt: '2026-12-01T00:00:00Z', newestFoundAt: '2026-12-20T00:00:00Z', ...over })] });
    expect(said({}).disagree).toHaveLength(1);
    expect(said({ newestFoundAt: '2026-11-01T00:00:00Z' }).disagree).toEqual([]);
    expect(said({ foundWord: 'unsure' }).disagree).toEqual([]);
    expect(said({ answer: 'uses', word: 'confirmed', foundWord: 'past' }).disagree).toHaveLength(1);
    // What he settled can be undone, and isn't counted as open.
    const settled = said({ foundWord: 'unsure' });
    expect(settled.never).toHaveLength(1);
    expect(openCount(settled)).toBe(0);
  });
});

describe('searchSchools', () => {
  it('starts with the schools that share a word that says something', () => {
    const rows = schoolRows(['Louisiana Tech University', 'Louisiana State University', 'Miles College'].map((s) => coach(s)), indexCompetitors({ products, uses: [], names: [] }));
    expect(searchSchools(rows, '', 'University of Louisiana').map((r) => r.school)).toEqual(['Louisiana Tech University', 'Louisiana State University']);
    expect(searchSchools(rows, 'miles', 'University of Louisiana').map((r) => r.school)).toEqual(['Miles College']);
  });
});
