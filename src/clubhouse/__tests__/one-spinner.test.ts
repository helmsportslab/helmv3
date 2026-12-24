import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hits, walk } from './_scan';

/**
 * CONS-24: one spinner. Every busy ring is ui/Spinner (spinner.css, which Spinner.tsx loads itself), pull to refresh, the CoachHelm key's pill
 * and search included (CH-C18). CoachHelm keeps its own two: the mark's wheel (`ch-th-turn`, CoachMark), a brand mark that turns one spoke and
 * holds, not a ring (owner, 2026-10-31, #2410), and Ask's running step.
 */
describe('one spinner (CONS-24)', () => {
  const css = walk(undefined, /\.css$/);
  it('no stylesheet keeps a turning keyframe of its own', () => {
    expect(hits(/@keyframes\s+(?!ch-spinner-turn|ch-th-turn\b)[\w-]*(spin|turn|rotate)/i, css)).toEqual([]);
  });
  it('its ring is defined once, in the sheet Spinner.tsx loads, so a page with its own sheets (the sign-in) draws it too', () => {
    const at = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse', f), 'utf8');
    expect(at('ui/Spinner.tsx')).toMatch(/^import '\.\.\/styles\/spinner\.css';$/m);
    expect(at('styles/spinner.css')).toMatch(/\.ch-spinner \{[^}]*width: 14px;[^}]*animation: ch-spinner-turn/);
    expect(hits(/^\.ch-spinner \{/, css).map((h) => h.file)).toEqual(['styles/spinner.css']);
  });

  it('no other sheet turns the ring itself, Ask’s running step aside', () => {
    expect([...new Set(hits(/animation: ch-spinner-turn/, css).map((h) => h.file))].sort()).toEqual(['styles/coachhelm-ask-v2.css', 'styles/spinner.css']);
  });

  it('the old local spinners are gone', () => {
    expect(hits(/ch-(th|rt|ox|au)-spin|ch-cl-sync__sp/, walk(undefined, /\.(tsx?|css)$/))).toEqual([]);
  });
});
