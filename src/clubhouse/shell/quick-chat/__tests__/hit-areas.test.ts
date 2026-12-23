import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../../../__tests__/_scan';

/**
 * RD-006 I-7 (A-8): every control in the quick chat sheet answers a 44 x 44 tap, with the drawn icon smaller. WebKit hit-testing
 * of main on 390 x 844 found the header and composer already there, through invisible tap zones; this keeps them there.
 * (The repo's convention is the zone, not a bigger box: styles/ui.css row 38, hit-area.test.ts.)
 */
const css = readFileSync(join(ROOT, 'styles/quick-chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector: string) => {
  const at = css.indexOf(selector);
  expect(at, `${selector} is styled`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};

describe('44pt tap zones in the quick chat sheet', () => {
  it('the composer’s plus, mic and send/stop reach 44 x 44 through an invisible ::before, without growing', () => {
    const zone = rule('.ch-qcs .cmp__plus::before, .ch-qcs .cmp__mic::before, .ch-qcs .cmp__send::before');
    expect(zone).toMatch(/content: ""/);
    expect(zone).toMatch(/width: max\(100%, 44px\)/);
    expect(zone).toMatch(/height: max\(100%, 44px\)/);
    // The three are positioned so the zone is placed on them.
    expect(rule('.ch-qcs .cmp__plus, .ch-qcs .cmp__mic, .ch-qcs .cmp__send { position')).toMatch(/position: relative/);
  });

  it('the header’s New chat, Open in Ask and Close draw at 30 and answer 44: a reach of 8 on every side', () => {
    expect(rule('.ch-qcs :is(.qc__new, .qc__full, .qc__x)::after')).toMatch(/inset: calc\(-1 \* var\(--ch-space-2\)\)/);
    expect(rule('.ch-qcs :is(.qc__new, .qc__full, .qc__x) { position')).toMatch(/position: relative/);
  });

  it('the context chip’s Remove draws at 20 and answers 44', () => {
    expect(rule('.ch-qcs .qc-chip__x { position')).toMatch(/width: 20px;\s*height: 20px/);
    expect(rule('.ch-qcs .qc-chip__x::after')).toMatch(/inset: -12px/);
  });
});
