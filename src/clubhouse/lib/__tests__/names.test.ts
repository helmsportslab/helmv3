import { describe, expect, it } from 'vitest';
import { hits, ROOT, walk } from '../../__tests__/_scan';
import { chipNames, firstName, initials, shortName } from '../names';

describe('one name module (CONS-17)', () => {
  it('a first name is the first word, and an empty name stays empty', () => {
    expect(firstName('Theo Marchetti')).toBe('Theo');
    expect(firstName('  Ava   Lee ')).toBe('Ava');
    expect(firstName('Cher')).toBe('Cher');
    expect(firstName('')).toBe('');
    // Compound first names wait on the owner; today the first word is the first name.
    expect(firstName('Mary Ann Lee')).toBe('Mary');
  });

  it('the words for someone nobody can name are said whole, never "Former" (RND-C37)', () => {
    expect([firstName('Former member'), shortName('Former member')]).toEqual(['Former member', 'Former member']);
  });

  it('a short name is the first word and the last initial; one name stays as it is', () => {
    expect(shortName('Theo Marchetti')).toBe('Theo M.');
    expect(shortName('Mary Ann Lee')).toBe('Mary L.');
    expect(shortName(' Cher ')).toBe('Cher');
    expect(initials('Theo Marchetti')).toBe('TM');
  });

  it('initials skip characters that are not letters', () => {
    expect(initials('Coach (Demo)')).toBe('CD');
    expect(initials('(Demo)')).toBe('D');
    expect(initials('Élodie Brandt')).toBe('ÉB');
    expect(initials("O'Neil")).toBe('O');
    expect(initials('Ava - Lee')).toBe('AL');
    expect(initials('Cher')).toBe('C');
    expect(initials('')).toBe('');
    expect(initials('( )')).toBe('');
  });

  it('names are shortened in lib/names only', () => {
    const found = hits(/function (firstName|shortName)\b|const (firstName|shortName)\s*=/, walk(ROOT, /\.tsx?$/)).filter((h) => !/^lib\/(format|names)\.ts$/.test(h.file));
    expect(found).toEqual([]);
  });
});

describe('chip names tell people apart (Practice scores, tab scout 2026-12-03)', () => {
  it('first names alone when they are all different', () => {
    expect(chipNames(['Jake Miller', 'Ava Lee'])).toEqual(['Jake', 'Ava']);
  });

  it('a last initial for the people whose first names are the same, and only for them', () => {
    expect(chipNames(['Jake Miller', 'jake Torres', 'Ava Lee'])).toEqual(['Jake M.', 'jake T.', 'Ava']);
  });

  it('the full name when even the last initials are the same', () => {
    expect(chipNames(['Jake Miller', 'Jake Morgan', 'Jake Torres'])).toEqual(['Jake Miller', 'Jake Morgan', 'Jake T.']);
  });
});
