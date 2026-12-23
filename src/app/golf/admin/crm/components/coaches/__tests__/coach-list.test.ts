import { describe, expect, it } from 'vitest';
import type { CrmSegment } from '../../../types/foundations';
import type { Coach } from '../../../crm-config';
import { schoolContact, sortCoaches } from '../../CoachTable';
import { findCoaches, findSchools } from '../../CrmCommandPalette';
import { DEFAULT_FILTERS } from '../../filters';
import { applySegmentDefinition, isApplied } from '../../segments/SavedSegmentsRail';
import { daysAgo, divisionWords, roleWords } from '../coach-words';
import { DEFAULT_VIEW, parseView } from '../table-view';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: id, school: 'Lakeside', email: `${id}@x.edu`, status: 'new_lead', priority: 0, role_level: null, is_primary_contact: false, last_contacted_at: null, ...over }) as Coach;
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((c) => c.id);

describe('the coach list', () => {
  it('sorts coaches with no date last, both ways', () => {
    const list = [coach('never'), coach('old', { last_contacted_at: '2026-01-01T00:00:00Z' }), coach('new', { last_contacted_at: '2026-12-01T00:00:00Z' })];
    expect(ids(sortCoaches(list, 'contacted', 'asc'))).toEqual(['old', 'new', 'never']);
    expect(ids(sortCoaches(list, 'contacted', 'desc'))).toEqual(['new', 'old', 'never']);
  });

  it('writes to a school’s decision-maker, and to nobody once they were emailed', () => {
    const assistant = coach('assistant', { role_level: 'assistant_coach', is_primary_contact: true });
    expect(schoolContact([assistant, coach('director', { role_level: 'director' }), coach('head', { role_level: 'head_coach', is_primary_contact: true })])?.id).toBe('head');
    expect(schoolContact([assistant, coach('head', { role_level: 'head_coach', status: 'contacted' })])).toBeNull();
    expect(schoolContact([coach('head', { role_level: 'head_coach', email: null })])).toBeNull();
  });

  it('says dates and roles in words', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect([null, '2026-12-21T01:00:00Z', '2026-12-20T01:00:00Z', '2026-12-02T01:00:00Z', '2026-08-01T00:00:00Z'].map((d) => daysAgo(d, now))).toEqual(['Never', 'Today', 'Yesterday', '19 days ago', '4 months ago']);
    expect([divisionWords('JUCO_D1'), divisionWords(null)]).toEqual(['JUCO D1', null]);
    expect([roleWords({ title: 'Director', role_level: 'head_coach' }), roleWords({ title: null, role_level: 'head_coach' }), roleWords({ title: null, role_level: null })]).toEqual(['Director', 'Head coach', null]);
  });

  it('reads the saved layout, and falls back when it is broken or old', () => {
    expect(parseView('{"columns":["owner","gone","stage"],"compact":true}')).toEqual({ columns: ['stage', 'owner'], compact: true, bySchool: false });
    expect([parseView(null), parseView('nonsense')]).toEqual([DEFAULT_VIEW, DEFAULT_VIEW]);
  });
});

describe('search', () => {
  const list = [coach('1', { name: 'Mary Pat Lee' }), coach('2', { name: 'Pat Able' }), coach('3', { name: 'Sam Hill', school: 'Patterson College' }), coach('4', { name: 'Compat Jones' })];
  it('puts the best match first, and needs every word', () => {
    expect(ids(findCoaches(list, 'pat'))).toEqual(['2', '1', '3', '4']);
    expect(ids(findCoaches(list, 'pat lake'))).toEqual(['2', '1', '4']);
    expect(findCoaches(list, '  ')).toEqual([]);
  });
  it('finds a school once, with how many coaches it has', () => {
    expect(findSchools(list, 'lake')).toEqual([{ school: 'Lakeside', coaches: 3 }]);
  });
});

describe('saved lists', () => {
  const list = (definition: Partial<CrmSegment['definition']>) => applySegmentDefinition(definition as CrmSegment['definition']);
  it('marks a list only when the filters are exactly its own', () => {
    expect(isApplied(list({ division: 'D3' }), { ...DEFAULT_FILTERS, division: 'D3' })).toBe(true);
    expect(isApplied(list({ division: 'D3' }), { ...DEFAULT_FILTERS, division: 'D3', starred: true })).toBe(false);
    expect(isApplied(list({}), DEFAULT_FILTERS)).toBe(false);
  });
});
