import { describe, expect, it } from 'vitest';
import { termToOffer } from '../term-offer';

const FALL = { label: 'Fall 2026', classesStart: '2026-08-20', examsEnd: '2026-12-15' };

describe('termToOffer', () => {
  it('in December asks for the spring term, however many classes are still last fall’s', () => {
    const labels = [...Array<string>(40).fill('Fall 2026'), ...Array<string>(5).fill('Spring 2027')];
    expect(termToOffer(labels, [], '2026-12-22')).toBe('Spring 2027');
    expect(termToOffer(labels, [FALL], '2026-12-22')).toBe('Spring 2027');
  });

  it('asks for nothing once every term is saved or over', () => {
    const spring = { label: 'spring  2027', classesStart: '2027-01-11', examsEnd: '2027-05-08' };
    expect(termToOffer(['Fall 2026', 'Spring 2027'], [FALL, spring], '2026-12-22')).toBeNull();
    expect(termToOffer(['Fall 2026'], [], '2026-12-22')).toBeNull();
    expect(termToOffer([], [], '2026-12-22')).toBeNull();
  });

  it('a term saved under another name is saved; a neighbour whose exams run into its first week is not it', () => {
    expect(termToOffer(['Spring 2027'], [{ label: 'Semester two', classesStart: '2027-01-11', examsEnd: '2027-05-08' }], '2026-12-22')).toBeNull();
    expect(termToOffer(['Spring 2027'], [{ label: 'Semester one', classesStart: '2026-08-20', examsEnd: '2027-01-20' }], '2026-12-22')).toBe('Spring 2027');
  });

  it('offers the soonest of several, and a label with no season after the ones that have one', () => {
    expect(termToOffer(['Fall 2027', 'Semester two', 'Spring 2027'], [], '2026-12-22')).toBe('Spring 2027');
    expect(termToOffer(['Semester two'], [], '2026-12-22')).toBe('Semester two');
  });
});
