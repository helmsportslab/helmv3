import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DELETE_ANSWER, DELETE_WORDS } from '../delete-words';

const PLACES = [
  'src/clubhouse/screens/settings/Account.tsx',
  'src/clubhouse/screens/settings/phone/AccountPhone.tsx',
  'src/clubhouse/screens/settings/DeleteWords.tsx',
  'src/app/support/page.tsx',
  'src/app/(legal)/privacy/page.tsx',
];

describe('what deleting an account says (settings-02)', () => {
  it('keeps the rounds, and says so', () => {
    expect(DELETE_WORDS.player.stays).toContain('Your rounds and results, without your name');
    expect(DELETE_WORDS.player.goes.join(' ')).not.toMatch(/round/i);
    expect(DELETE_ANSWER).toMatch(/rounds and results stay without a name/);
  });

  it('is written once: every page that says it uses the shared words, and none says everything goes', () => {
    for (const file of PLACES) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toMatch(/from '(@\/lib\/golf\/delete-words|\.\.?\/DeleteWords)'/);
      expect(source, file).not.toMatch(/tied to it|within 7 days|within 30 days/);
    }
  });
});
