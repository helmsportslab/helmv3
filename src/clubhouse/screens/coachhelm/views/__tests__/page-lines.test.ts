import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SKELETON_LINE } from '../Skeletons';

/**
 * #2902: each CoachHelm page's context line is its scope, one line on a 402px phone (about 50 characters at the body size),
 * not a sentence that restates the page. The Keep reading card carries no line of its own.
 */
const dir = join(__dirname, '..');
const PAGES = ['Standing.tsx', 'DeepDive.tsx', 'TrackRecord.tsx', 'MondayBrief.tsx'];

describe('CoachHelm page lines (#2902)', () => {
  for (const f of PAGES) {
    it(`${f}: the LINE fits one phone line`, () => {
      const src = readFileSync(join(dir, f), 'utf8');
      const m = src.match(/const LINE = '([^']*)';/);
      expect(m, `${f} declares a LINE`).toBeTruthy();
      const line = m?.[1] ?? '';
      expect(line.length).toBeLessThanOrEqual(50);
      expect(line).not.toMatch(/\.$/);
    });
  }
  it.each([
    ['Standing.tsx', 'standing'],
    ['DeepDive.tsx', 'deep-dive'],
  ] as const)('%s: its loading page draws the same line, so nothing changes under the title when it lands', (f, view) => {
    const line = readFileSync(join(dir, f), 'utf8').match(/const LINE = '([^']*)';/)?.[1];
    expect(SKELETON_LINE[view]).toBe(line);
  });
  it('Keep reading draws no restating line', () => {
    const src = readFileSync(join(dir, 'KeepReading.tsx'), 'utf8');
    expect(src).not.toMatch(/\{line\}/);
    expect(readFileSync(join(dir, 'Standing.tsx'), 'utf8')).not.toMatch(/<KeepReading[^>]*\bline=/s);
  });
  it('Standing keeps its method note behind "About these numbers", not on the page', () => {
    const src = readFileSync(join(dir, 'Standing.tsx'), 'utf8');
    expect(src).toMatch(/className="ch-hs-about"/);
    expect(src).toMatch(/About these numbers/);
    expect(src).not.toMatch(/<p className="ch-hl-note">\s*\{f \? 'Ranks/);
  });
});
