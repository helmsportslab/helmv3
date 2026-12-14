import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ratchet, ROOT, walk, type Hit } from './_scan';

/**
 * #2906 (UI Constitution Art. VI, one icon family, one stroke rule): a glyph goes through `ui/Icon`, so `iconStroke(size)`
 * sets its weight. A glyph lucide has no match for lives in `ui/` and takes `iconStroke` too (ui/golf-glyphs.tsx). So no
 * inline glyph-sized SVG (a viewBox of 24 or less) outside `ui/` carries a literal `strokeWidth`; an animated tick keeps its
 * own path and writes `strokeWidth={iconStroke(size)}`. Charts draw on larger boxes and are not glyphs.
 *
 * The ratchet holds what is left: CoachHelm Ask's own parts (`screens/coachhelm/chat/**`, another open change's area at the
 * time) and the CoachHelm mark (#2904, held). Counts may only fall.
 */
const ALLOW: Record<string, number> = {
  'screens/coachhelm/chat/CoachMark.tsx': 1,
  'screens/coachhelm/chat/parts/Allowance.tsx': 1,
  'screens/coachhelm/chat/parts/BriefCard.tsx': 1,
  'screens/coachhelm/chat/parts/ConfirmCard.tsx': 1,
  'screens/coachhelm/chat/parts/SaveCard.tsx': 1,
  'screens/coachhelm/chat/parts/Steps.tsx': 3,
  'screens/coachhelm/chat/parts/TurnNotice.tsx': 1,
};

const SVG = /<svg\b[^>]*?viewBox="0 0 ([\d.]+) ([\d.]+)"[^>]*>([\s\S]*?)<\/svg>/g;
const LITERAL_STROKE = /strokeWidth=(?:"[\d.]+"|\{[\d.]+\})/;

/** Every glyph-sized inline SVG with a literal stroke, in `text`, named by `file` and its line. */
function literalGlyphs(file: string, text: string): Hit[] {
  const out: Hit[] = [];
  for (const m of text.matchAll(SVG)) {
    if (Math.max(Number(m[1]), Number(m[2])) > 24) continue;
    if (!LITERAL_STROKE.test(m[0])) continue;
    out.push({ file, line: text.slice(0, m.index).split('\n').length, text: m[0].split('\n')[0]!.trim() });
  }
  return out;
}

describe('glyph strokes come from iconStroke (#2906)', () => {
  it('finds the shapes it guards against', () => {
    expect(literalGlyphs('x.tsx', '<svg width="8" height="14" viewBox="0 0 8 14"><path strokeWidth="1.8" /></svg>')).toHaveLength(1);
    expect(literalGlyphs('x.tsx', '<svg viewBox="0 0 12 12"><path strokeWidth={3} /></svg>')).toHaveLength(1);
    expect(literalGlyphs('x.tsx', '<svg viewBox="0 0 12 12"><path strokeWidth={iconStroke(12)} /></svg>')).toHaveLength(0);
    expect(literalGlyphs('x.tsx', '<svg viewBox="0 0 320 120"><path strokeWidth="2" /></svg>')).toHaveLength(0);
  });

  it('holds hand-drawn glyphs with a literal stroke outside ui/ to the ratchet', () => {
    const found = walk(ROOT, /\.tsx$/)
      .filter((f) => !relative(ROOT, f).startsWith('ui/'))
      .flatMap((f) => literalGlyphs(relative(ROOT, f), readFileSync(f, 'utf8')));
    const { over, stale } = ratchet(found, ALLOW);
    expect(over, found.filter((h) => over.some((o) => o.startsWith(h.file))).map((h) => `${h.file}:${h.line} ${h.text}`).join('\n')).toEqual([]);
    expect(stale).toEqual([]);
  });

  it('draws one chevron: no copied chevron path is left', () => {
    const copies = walk(ROOT, /\.tsx$/).filter((f) => readFileSync(f, 'utf8').includes('M1.5 1.5 6.5 7l-5 5.5'));
    expect(copies.map((f) => relative(ROOT, f))).toEqual([]);
  });
});
