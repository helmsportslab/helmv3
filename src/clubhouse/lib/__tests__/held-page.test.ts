import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const NEXT = join(process.cwd(), 'node_modules/next/dist/client/components/segment-cache');
const read = (path: string) => readFileSync(path, 'utf8');

/** lib/held-page.ts writes two of Next's const enum values as numbers. A Next upgrade that renumbers them fails here. */
describe('the numbers pageHeld reads Next’s cache with', () => {
  const own = read(join(process.cwd(), 'src/clubhouse/lib/held-page.ts'));

  it.each([
    ['FULFILLED', 'cache-map.d.ts', 'EntryStatus', 'Fulfilled'],
    ['WHOLE', 'types.d.ts', 'Completeness', 'FullyComplete'],
  ])('%s is Next’s own', (name, file, group, member) => {
    const theirs = new RegExp(`enum ${group} \\{[^}]*\\b${member} = (\\d+)`).exec(read(join(NEXT, file)))?.[1];
    expect(theirs).toBeDefined();
    expect(new RegExp(`const ${name} = (\\d+);`).exec(own)?.[1]).toBe(theirs);
  });
});
