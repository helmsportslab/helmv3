import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** A29 and A24: render defects a user notices at 390px, held by the rules that fix them. */
const css = (name: string) => readFileSync(join(__dirname, '..', 'styles', name), 'utf8');

describe('Render must-fixes (A24, A29)', () => {
  it('a text field has no resize grip on a touch screen, and grows with its words where WebKit can', () => {
    const block = css('controls.css').match(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(block).toMatch(/\.ch-textarea\s*\{\s*resize: none;/);
    expect(block).toMatch(/@supports \(field-sizing: content\)/);
  });

  it('on the phone, the Track hero’s distance words take their own line, clear of the hole drawing', () => {
    expect(css('rounds-track.css')).toMatch(/\.ch-rt-hero__dist > em \{\s*width: 100%;/);
  });

  // Team Hub "Next up" (owner, 2026-12-13) removed the strip under the title, so its wrap rule went with it.
  it('the phone Hub tabs share their row whole: no scroller, nothing cut', () => {
    const hub = css('hub.css');
    // The tabs still scroll, and a scroller's clipped edge fades over 28px on a phone (the edge-fade token, B4).
    expect(css('ui.css')).toMatch(/\.ch-hscroll \{\s*--ch-hs-fade: var\(--ch-edge-fade\);/);
    expect(css('tokens.css')).toMatch(/--ch-edge-fade: 28px;/);
    // S6 (10 Dec 2026): the tabs are one Segmented that fills the phone's row, its five sections sharing it whole, so
    // nothing scrolls and nothing is cut ("Tas…").
    expect(hub).toMatch(/\.ch-hb-seg > \.ch-seg \{\s*flex: 1;\s*min-width: 0;\s*\}/);
    expect(hub).toMatch(/\.ch-hb-seg > \.ch-seg \.ch-seg__b \{\s*flex: 1;\s*min-width: 0;\s*padding-inline: var\(--ch-space-1\);\s*\}/);
    expect(hub).not.toMatch(/\.ch-hb-seg[^{]*\{[^}]*overflow-x/);
  });

  it('the masthead’s figures keep the width their words need, so no label wraps under another', () => {
    // The old round card and season card are gone (Rounds approved design A, 31 Dec 2026): both now stand in the masthead.
    const frame = css('rounds-frame.css');
    expect(frame).toMatch(/\.ch-rf__figs \{[^}]*justify-content: space-between;/);
    expect(frame).toMatch(/\.ch-rf__lead \{[^}]*align-items: (?:center|flex-end);/);
  });
});
