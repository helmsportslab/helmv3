import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `--ch-type-k` is a length (1rem / 16), so a plain number times it is a size. A length times it (`150px * var(--ch-type-k)`)
 * is no size at all: the browser drops the whole declaration, and a prospect's chevron wrapped under their photo on every
 * iPhone (31 Dec 2026). The sheets named here still do it; they belong to other work and may only leave the list.
 */
const STILL = { 'practice-builder-time.css': 1, 'roster.css': 1, 'rounds.css': 2 };

describe('a size that grows with Text Size', () => {
  it('multiplies the type scale by a plain number, never by a length', () => {
    const dir = join(process.cwd(), 'src/clubhouse/styles');
    const found: Record<string, number> = {};
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      const n = (readFileSync(join(dir, f), 'utf8').match(/\d(px|em|rem) \* var\(--ch-type-k\b/g) ?? []).length;
      if (n) found[f] = n;
    }
    expect(found).toEqual(STILL);
  });
});
