import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Forced colours drop every plate a choice is shown by, so the chosen one says so in the system's own pair. */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/controls.css'), 'utf8');
const forced = [...css.matchAll(/@media \(forced-colors: active\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
const rule = (selector: string) => {
  const at = forced.indexOf(selector);
  return at < 0 ? '' : forced.slice(at, forced.indexOf('}', at));
};

describe('the chosen option in forced colours', () => {
  it.each(['.ch-seg__b.is-on', ".ch-pill[aria-pressed='true']"])('%s stands out as Highlight with its own ink', (selector) => {
    const r = rule(selector);
    expect(r).toContain('forced-color-adjust: none');
    expect(r).toContain('background: Highlight');
    expect(r).toContain('color: HighlightText');
  });

  it('hides the drawn chip, which would cover it', () => {
    expect(rule('.ch-seg__pill')).toContain('display: none');
  });
});
