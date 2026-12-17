import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

/**
 * CoachHelm's avatar is the brass Glyph on no disc (owner 2026-12-17: "use the brass wheel, not the dark green disc with the
 * mint wheel; ban that"). This holds the line so the disc cannot come back through the component or any stylesheet.
 */
describe('CoachMark is the brass Glyph, never a green disc', () => {
  it('draws HelmGlyph and none of the old disc parts', () => {
    const src = read('screens/coachhelm/chat/CoachMark.tsx');
    expect(src).toContain('<HelmGlyph');
    expect(src).not.toMatch(/ch-th-mk-hub|ch-th-mk-helm|hero-mint|green-fill/);
  });

  it('no stylesheet fills .ch-th-mark', () => {
    const dir = join(root, 'styles');
    const offenders: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.css'))) {
      const css = readFileSync(join(dir, f), 'utf8');
      for (const m of css.matchAll(/(^|[},\s])([^{}]*\.ch-th-mark(?![\w-])[^{}]*)\{([^}]*)\}/g)) {
        if (/background(-color|-image)?\s*:/.test(m[3]!) || /border-radius\s*:\s*50%/.test(m[3]!)) offenders.push(`${f}: ${m[2]!.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the mark is brass', () => {
    const css = read('styles/coachhelm-thread.css');
    expect(css).toMatch(/\.ch-th-mark\s*\{[^}]*color:\s*var\(--ch-brass-glyph\)/);
  });
});
