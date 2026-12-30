import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** How a key is lit or filled is the design's to decide (docs/design/DESIGN_GUIDE.md). What must hold is that it works at night. */
describe('the danger key', () => {
  it('has a night fill of its own', () => {
    const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
    expect(tokens.match(/--ch-danger-bg:/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
