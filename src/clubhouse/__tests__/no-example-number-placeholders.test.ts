import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * #2866: an empty number field must not hold an example value. The placeholder ink is held at 7:1 for legibility, so "72.8" in an empty
 * rating field reads as a rating already entered, and the player moves on with it unset. Typical values go in the label or the note
 * beside the field.
 *
 * Scans every Clubhouse component for a number input (`kind="numeric"` or `kind="decimal"`, or a NineInput) whose placeholder is digits.
 */
const ROOT = join(process.cwd(), 'src/clubhouse');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === '__tests__' || name === 'preview') return [];
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.tsx') ? [path] : [];
  });
}

/**
 * Each self-closing field element: on one line, or (as the formatter writes a long one) up to the `/>` on its own line, so neither an
 * arrow's `=>` nor a nested element's `/>` ends it early.
 */
const FIELD = /<(?:Input|input|NineInput)\b(?:[^\n]*\/>[ \t]*$|[\s\S]*?\n[ \t]*\/>)/gm;
const IS_NUMBER = /^<NineInput\b|\bkind=["'](?:numeric|decimal)["']/;
const DIGIT_PLACEHOLDER = /\bplaceholder=["'][\d.,\s–-]+["']/;

describe('no example value inside an empty number field (#2866)', () => {
  it('no number input has a digit-only placeholder', () => {
    const found: string[] = [];
    for (const file of sources(ROOT)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(FIELD)) {
        if (IS_NUMBER.test(m[0]) && DIGIT_PLACEHOLDER.test(m[0])) {
          const line = text.slice(0, m.index).split('\n').length;
          found.push(`${relative(process.cwd(), file)}:${line}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
