import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** "Counted round" is the one name for a round the figures count (lib/glossary.ts). No Stats page says "countable". */
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === '__tests__') return [];
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

describe('the words for a round that counts', () => {
  it('no Stats page says countable, or shortens strokes gained to "SG / round"', () => {
    const said = files(join(process.cwd(), 'src/clubhouse/screens/stats')).filter((f) => /[Cc]ountable |SG \/ round/.test(readFileSync(f, 'utf8')));
    expect(said).toEqual([]);
  });
});
