import { describe, expect, it } from 'vitest';
import { suggestKeep } from '../../DuplicateReview';
import type { DuplicateCoach } from '@/app/golf/actions/crm-dedup';
import { divisionOf, parseCoaches, programOf, rowsOf } from '../parse-coaches';

describe('reading a file of coaches', () => {
  it('keeps commas, quotes and line breaks inside quotes', () => {
    expect(rowsOf('a,"b, c","say ""hi"" ok"\r\n"two\nlines",,x')).toEqual([['a', 'b, c', 'say "hi" ok'], ['two\nlines', '', 'x']]);
    expect(rowsOf('a\tb, c\n1\t2')).toEqual([['a', 'b, c'], ['1', '2']]);
  });
  it('reads a division however it is written', () => {
    expect(['D1', 'division iii', 'Division 2', 'DII', 'naia', '', 'NCAA'].map(divisionOf)).toEqual(['D1', 'D3', 'D2', 'D2', 'NAIA', null, null]);
  });
  it('does not take "women" for "men"', () => {
    expect(['Men', 'Women’s', 'Men & Women', ''].map(programOf)).toEqual(['mens', 'womens', 'both', 'both']);
  });
  it('says which rows it left out and why', () => {
    const { coaches, problems } = parseCoaches('School Name,Coach Name,Email\nLakeside,Pat,p@x.edu\n,Sam,\nLakeside,Pat,P@x.edu', 'D3');
    expect(coaches).toEqual([expect.objectContaining({ name: 'Pat', school: 'Lakeside', email: 'p@x.edu', division: 'D3', program: 'both' })]);
    expect(problems).toEqual(['Row 3 has no school.', 'Row 4, Pat, is in the file twice.']);
  });
  it('calls someone a head coach only when the file has no titles at all', () => {
    expect(parseCoaches('School,Name\nLakeside,Pat', 'D3').coaches[0]!.title).toBe('Head Coach');
    expect(parseCoaches('School,Name,Title\nLakeside,Pat,\nLakeside,Sam,Assistant', 'D3').coaches.map((c) => c.title)).toEqual(['', 'Assistant']);
  });
  it('asks for the columns it needs', () => {
    expect(parseCoaches('Email\nx@y.edu', 'D3')).toEqual({ coaches: [], problems: [expect.stringContaining('“School” column')] });
  });
});

describe('duplicates', () => {
  it('suggests keeping the record that is furthest along, then the one contacted last', () => {
    const c = (id: string, status: string, last_contacted_at: string | null = null) => ({ id, status, last_contacted_at }) as DuplicateCoach;
    expect(suggestKeep([c('new', 'new_lead', '2026-12-01'), c('engaged', 'engaged')])).toBe('engaged');
    expect(suggestKeep([c('a', 'contacted'), c('b', 'contacted', '2026-12-01')])).toBe('b');
  });
});
