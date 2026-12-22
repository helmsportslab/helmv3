import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenHex, type Theme } from '../../__tests__/_tokens';

/**
 * A box a person types or picks in (owner, 2026-12-22: "it can't be the same color as the gradient, and it needs more
 * green all around. Like the text box"). It was the sheet's own cream inside a thin grey line.
 */
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** How much greener than red a colour is: the sheets are cream (below zero), the box is not. */
const green = (h: string) => rgb(h)[1] - rgb(h)[0];
const themes: Theme[] = ['light', 'dark'];
const surfaces = ['ch-bg-page', 'ch-bg-surface', 'ch-bg-elevated', 'ch-bg-subtle'];
const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (f: string, sel: string) => [...css(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(',').some((s) => s.trim() === sel)).map((m) => m[2]!);

describe('a box a person types in', () => {
  it.each(themes)('its green edge holds 3:1 on every surface it sits on and on its own fill (%s)', (th) => {
    for (const s of [...surfaces, 'ch-input-bg']) expect(ratio(tokenHex('ch-input-edge', th), tokenHex(s, th)), s).toBeGreaterThanOrEqual(3);
  });
  it.each(themes)('its fill is greener than every surface it sits on (%s)', (th) => {
    for (const s of surfaces) expect(green(tokenHex('ch-input-bg', th)), s).toBeGreaterThan(green(tokenHex(s, th)) + 4);
  });
  it.each(themes)('typed words and the placeholder hold 4.5:1 on the fill (%s)', (th) => {
    for (const ink of ['ch-text-primary', 'ch-text-placeholder']) expect(ratio(tokenHex(ink, th), tokenHex('ch-input-bg', th)), ink).toBeGreaterThanOrEqual(4.5);
  });
  // The shared field, and every page that draws its own box: a new look here must go through the tokens.
  it.each([
    ['controls.css', '.ch-input'], ['controls.css', '.ch-textarea'], ['controls.css', '.ch-select select'], ['controls.css', '.ch-search'],
    ['calendar.css', '.ch-ed__title'], ['tournament-fields.css', '.ch-tfx__course'], ['tournaments-compare.css', '.ch-tour-cmp-tl__dates input'], ['tournaments-import.css', '.ch-tour-imp-g__in'],
    ['practice.css', '.ch-prc-step'], ['practice-builder-head.css', '.ch-prb-hd-root .ch-prb-hd-title .ch-prb-hd-input.ch-prb-title'], ['quick-chat.css', '.ch-qcs .qc .cmp'], ['messages.css', '.ch-ms-comp__field'], ['messages.css', '.ch-msv-tocard'], ['roster.css', '.ch-rs-em__box'],
    ['recruiting.css', '.ch-rec-form.is-phone .ch-rec-f .ch-input'], ['recruiting.css', '.ch-rec-form.is-phone .ch-textarea'], ['rounds-setup.css', '.ch-rsu-in'], ['rounds-setup.css', '.ch-rsu-search'],
    ['rounds-setup.css', '.ch-rsu-yds input'], ['rounds-track.css', '.ch-rt-dist input'], ['coachhelm-ask.css', '.ch-ask-cmp__box'], ['coachhelm-ask-a.css', '.ch-ask.ch-ask-a .ch-ask-cmp .ch-ask-cmp__box'],
    ['coachhelm-plan.css', '.ch-cpv-sheet .ask-in'], ['coachhelm-file.css', '.ch-hf .note'], ['settings.css', '.ch-setm-field__i'], ['auth.css', '.ch-au-input'], ['auth.css', '.ch-au-slot'],
    ['onboard.css', '.ch-ox-input'], ['onboard.css', '.ch-ox-big input'], ['onboard.css', '.ch-ox-slot'],
  ])('%s %s takes the shared fill and edge', (file, sel) => {
    const all = rules(file, sel).join('\n');
    expect(all).toContain('var(--ch-input-bg)');
    expect(all).toContain('var(--ch-input-ring)');
  });
});
