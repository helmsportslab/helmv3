// The ready-written emails go to anyone, so each has to pass the same checks as a template, with and without details.
import { describe, expect, it } from 'vitest';
import { composeEmail } from '../compose-email';
import { addressesIn } from '../postal-address';
import { NO_SETTINGS } from '../settings';
import { lintTemplate } from '../spam-compliance';
import { STARTERS, starterWords } from '../starter-templates';

const me = { signOff: 'Sam', bookingUrl: 'https://book.test/sam', postalAddress: '12 Main Street, Springfield, NC 27000' };
const OUTREACH = new Set(['cold_outreach', 're_engage']);

describe('ready-written emails', () => {
  it.each(STARTERS.map((s) => [s.name, s] as const))('%s has nothing to fix', (_name, starter) => {
    const talking = !OUTREACH.has(starter.category) && starter.id !== 'no-reply';
    const { checks } = lintTemplate({ ...starterWords(starter, me), conversation: talking, postalAddress: me.postalAddress });
    expect(checks.filter((c) => c.level === 'fail')).toEqual([]);
  });
  it.each(STARTERS.map((s) => [s.name, s] as const))('%s reads whole to someone with nothing on file', (_name, starter) => {
    const { subject, text } = composeEmail(starterWords(starter, NO_SETTINGS), { id: 'c', email: 'a@x.edu', name: '' });
    expect(`${subject}\n${text}`).not.toMatch(/[{}]| ,|undefined|null|\n{3}/);
    expect(text).toMatch(/^Hi Coach,\n/);
    expect(subject.trim()).not.toBe('');
  });
  it('promises no price and makes no claim about other programs', () => {
    for (const s of STARTERS) expect(starterWords(s, me).body).not.toMatch(/\$\d|\bfree\b|\{conference/i);
  });
  it('says sorry only when they have waited', () => {
    const starter = STARTERS.find((s) => s.id === 'price')!;
    expect(starterWords(starter, me).body).not.toContain('sorry');
    expect(starterWords(starter, me, { late: true }).body).toContain('sorry');
  });
});

describe('addressesIn', () => {
  it('finds each address once, with or without a ZIP code', () => {
    expect(addressesIn('Helm · 12 Main Street, Springfield, NC 27000\n12 Main Street, Springfield, NC 27000')).toEqual(['12 Main Street, Springfield, NC 27000']);
    expect(addressesIn('<p>9 Oak Ave, Suite 4, Springfield, NC</p>')).toEqual(['9 Oak Ave, Suite 4, Springfield, NC']);
    expect(addressesIn('We have 12 players, and 3 coaches.')).toEqual([]);
  });
});
