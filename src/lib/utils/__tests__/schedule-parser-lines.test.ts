import { describe, expect, it } from 'vitest';
import { parseScheduleText } from '../schedule-parser';

/** CAL-C76: a pasted class keeps its name and its room, whichever way the lines are laid out. */
const want = { course_code: 'ACCT 201', course_name: 'Financial Accounting', days: ['M', 'W', 'F'], start_time: '10:00', end_time: '10:50', building: 'Duke', room: '208' };
const one = (text: string) => {
  const found = parseScheduleText(text);
  expect(found).toHaveLength(1);
  return found[0]!;
};

describe('a class on one line', () => {
  it('gives its name and its room', () => {
    expect(one('ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208')).toMatchObject(want);
  });

  it.each([
    ['a section number', 'ACCT 201-01 Financial Accounting MWF 10:00 - 10:50 Duke 208'],
    ['no space in the code', 'ACCT201 Financial Accounting MWF 10:00-10:50 Duke 208'],
    ['the days after the time', 'ACCT 201 Financial Accounting 10:00-10:50 MWF Duke 208'],
    ['day names', 'ACCT 201 Financial Accounting Mon Wed Fri 10:00-10:50 Duke 208'],
    ['dashes between the parts', 'ACCT 201 - Financial Accounting - MWF - 10:00-10:50 - Duke 208'],
    ['credits and an instructor after the room', 'ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208 3 credits Prof. Lee'],
    ['commas', 'ACCT 201, Financial Accounting, MWF, 10:00-10:50, Duke 208'],
    ['bars', 'ACCT 201 | Financial Accounting | MWF | 10:00-10:50 | Duke 208'],
    ['bars, with the parts that belong together in one cell', 'ACCT 201 Financial Accounting | MWF 10:00-10:50 | Duke 208'],
  ])('with %s', (_what, text) => {
    expect(one(text)).toMatchObject(want);
  });

  it('a name with a word that starts like a day, or is one, keeps every word and the real days', () => {
    expect(one('MUSC 210 Theory of Music TTh 1:00 PM - 2:15 PM Olin Center 3')).toMatchObject({ course_name: 'Theory of Music', days: ['T', 'Th'], building: 'Olin Center', room: '3' });
    expect(one('ASTR 101 The Sun and Stars MWF 9:00-9:50 Hanes 12')).toMatchObject({ course_name: 'The Sun and Stars', days: ['M', 'W', 'F'], building: 'Hanes', room: '12' });
  });

  it('a name that ends in a number is not a room', () => {
    expect(one('MATH 152 | Calculus 2 | MWF | 9:00-9:50 | Manchester 15')).toMatchObject({ course_name: 'Calculus 2', building: 'Manchester', room: '15' });
  });

  it('with no room, none is made up', () => {
    expect(one('ACCT 201 Financial Accounting MWF 10:00-10:50')).toMatchObject({ course_name: 'Financial Accounting', building: '', room: '', location: '' });
  });

  it('two classes stay two', () => {
    const found = parseScheduleText('ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208\nBIOL 101 Cell Biology TTh 9:30-10:45 Winston 124');
    expect(found.map((c) => [c.course_name, c.building, c.room])).toEqual([['Financial Accounting', 'Duke', '208'], ['Cell Biology', 'Winston', '124']]);
  });
});

describe('one course code, more than one meeting', () => {
  const at = (text: string) => parseScheduleText(text).map((c) => `${c.course_code} ${c.days.join('')} ${c.start_time}`);

  it('two sections, or a lecture and its lab, are both kept', () => {
    expect(at('BIO 101 Biology MWF 9:00 AM - 9:50 AM Rm 12\nBIO 101 Biology TTh 2:00 PM - 3:15 PM Rm 14')).toEqual(['BIO 101 MWF 09:00', 'BIO 101 TTh 14:00']);
    expect(at('CHEM 110 | Chemistry | MWF | 9:00-9:50 | Hall 3\nCHEM 110 | Chemistry Lab | T | 14:00-16:50 | Hall 9')).toHaveLength(2);
  });

  it('the same meeting written twice is still one class', () => {
    expect(at('BIO 101 Biology MWF 9:00 AM - 9:50 AM\nBIO 101 Biology MWF 9:00 AM - 9:50 AM Winston 12')).toEqual(['BIO 101 MWF 09:00']);
    expect(parseScheduleText('BIO 101 Biology MWF 9:00 AM - 9:50 AM\nBIO 101 Biology MWF 9:00 AM - 9:50 AM Winston 12')[0]).toMatchObject({ building: 'Winston', room: '12' });
  });
});

describe('a class over several lines', () => {
  it.each([
    ['its room on a line of its own', 'ACCT 201\nFinancial Accounting\nMWF 10:00-10:50\nDuke 208'],
    ['its room after the time', 'ACCT 201 Financial Accounting\nMWF 10:00-10:50 Duke 208'],
    ['its room after the time, a comma between', 'ACCT 201 - Financial Accounting\nMWF 10:00-10:50, Duke 208'],
  ])('keeps %s', (_what, text) => {
    expect(one(text)).toMatchObject(want);
  });

  it('a building in ordinary letters is the room, and its number is not a new class', () => {
    expect(one('CHEM 101\nGeneral Chemistry\nTTh 9:30-10:45\nSmith Hall 201')).toMatchObject({ course_name: 'General Chemistry', building: 'Smith Hall', room: '201' });
  });

  it('codes written "Chem 101" still each start a class', () => {
    expect(parseScheduleText('Chem 101\nGeneral Chemistry\nMWF 9:00-9:50\nBiol 110\nCell Biology\nTTh 9:30-10:45').map((c) => c.course_code)).toEqual(['CHEM 101', 'BIOL 110']);
  });
});

describe('what was pasted goes with each class', () => {
  it('one line, or the lines it was read from', () => {
    expect(one('ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208').source).toBe('ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208');
    expect(one('ACCT 201\nFinancial Accounting\nMWF 10:00-10:50\nDuke 208').source).toBe('ACCT 201 · Financial Accounting · MWF 10:00-10:50 · Duke 208');
    expect(one('Course\tTitle\tDays\tTime\nACCT 201\tFinancial Accounting\tMWF\t10:00-10:50').source).toBe('ACCT 201 · Financial Accounting · MWF · 10:00-10:50');
  });
});
