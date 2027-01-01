import { afterEach, describe, expect, it } from 'vitest';
import { pageLayer } from '../nav-motion';
import { onShotEntryPage } from '../shot-entry-page';

/** The copy of the page beneath a push carries the root's scope, so it is drawn by the page's own rules (31 Dec 2026). */
const page = (extra = '') => {
  document.body.innerHTML = `<div class="ch-root" data-ui="clubhouse" data-ch-crh="on" data-ch-role="coach" data-phone-hero="" ${extra}><div id="ch-content"><h1>Home</h1></div></div>`;
};
afterEach(() => {
  document.body.innerHTML = '';
});

describe('pageLayer', () => {
  it('keeps the marks the page’s styles read', () => {
    page();
    const copy = pageLayer('ch-frame-under')!;
    expect([copy.dataset.chCrh, copy.dataset.chRole, copy.dataset.phoneHero]).toEqual(['on', 'coach', '']);
  });
  it('draws a copy of shot entry’s page by shot entry’s own rules, and is not taken for the page', () => {
    page('data-ch-entry=""');
    const copy = pageLayer('ch-frame-under')!;
    expect(copy.hasAttribute('data-ch-entry')).toBe(true);
    expect(onShotEntryPage()).toBe(true);
    document.body.innerHTML = '';
    document.body.append(copy);
    expect(onShotEntryPage()).toBe(false);
    expect(copy.hasAttribute('data-ch-crh') || copy.hasAttribute('data-phone-hero')).toBe(false);
  });
});
