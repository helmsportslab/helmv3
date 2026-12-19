import { describe, expect, it } from 'vitest';
import { anyObjectionableLanguage, hasObjectionableLanguage, normalizeForFilter, OBJECTIONABLE_LANGUAGE_MESSAGE } from '../word-filter';

/** The blocked cases are written ROT13, as the list itself is, so this file does not read as a list of slurs. */
const rot13 = (s: string) => s.replace(/[a-zA-Z]/g, (c) => {
  const base = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
});

describe('word filter', () => {
  it.each([
    ['a slur on its own', 'AVTTRE'],
    ['a slur in a sentence', 'lbh ner n snttbg'],
    ['a plural', 'snttbgf'],
    ['repeated letters', 'avvvttref'],
    ['a digit for a letter', 'a1ttre'],
    ['a symbol for a letter', '$cvp'],
    ['punctuation right after', 'phag!'],
    ['an accent on a letter', 'wímm'],
    ['a listed variant', 'Ergneqrq'],
    ['a phrase with extra spaces', 'whfg xvyy   lbhefrys'],
    ['a short form', 'XLF'],
  ])('blocks %s', (_label, encoded) => {
    expect(hasObjectionableLanguage(rot13(encoded))).toBe(true);
  });

  it.each([
    'Scunthorpe United won on Saturday',
    'Add more spice to the range session',
    'A raccoon got into the cart barn',
    'The bag is flame retardant',
    'Classic assessment of the class',
    'Dickens wrote it; we read it in class',
    'Hole 1 and hole 7 play into the wind',
    'Pass the shitake mushrooms',
    'Great round today, see you at 7',
    '',
  ])('lets ordinary text through: %s', (text) => {
    expect(hasObjectionableLanguage(text)).toBe(false);
  });

  it('matches whole words only, not inside a longer word', () => {
    expect(hasObjectionableLanguage(rot13('fphag'))).toBe(false);
    expect(hasObjectionableLanguage(rot13('fcvpr'))).toBe(false);
    expect(hasObjectionableLanguage(rot13('fcvprf'))).toBe(false);
  });

  it('leaves ordinary swearing to the team', () => {
    expect(hasObjectionableLanguage('damn, that putt was a shit break')).toBe(false);
  });

  it('checks every text of a multi-part write', () => {
    expect(anyObjectionableLanguage(['Practice moved', null, undefined])).toBe(false);
    expect(anyObjectionableLanguage(['Poll', rot13('juber')])).toBe(true);
  });

  it('folds case, accents and swaps before matching', () => {
    expect(normalizeForFilter('ÉLAN @ 1')).toBe('elan a i');
  });

  it('drops invisible format characters, so a zero-width space or joiner cannot split a word', () => {
    const slur = rot13('snttbg');
    const split = `${slur.slice(0, 2)}\u200B${slur.slice(2, 4)}\u200D${slur.slice(4)}`;
    expect(split).not.toBe(slur);
    expect(hasObjectionableLanguage(split)).toBe(true);
    expect(hasObjectionableLanguage(`${rot13('phag')}\u00AD`)).toBe(true);
    expect(normalizeForFilter('tee\u2060time')).toBe('teetime');
  });

  it('refuses in plain words, never as a permissions problem', () => {
    expect(OBJECTIONABLE_LANGUAGE_MESSAGE).not.toMatch(/not allowed|permission|forbidden/i);
    expect(OBJECTIONABLE_LANGUAGE_MESSAGE.length).toBeLessThan(140);
  });
});
