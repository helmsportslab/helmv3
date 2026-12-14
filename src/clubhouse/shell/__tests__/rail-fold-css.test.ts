/**
 * MOT-11 (production audit 2026-11-15, S4.4): the desktop rail folds on transform and opacity only. The sidebar's
 * column, the brand panel and the word's track take their new size at once, so the canvas is laid out once per fold,
 * not on every frame of it; the words fade and slide over the quick beat, and the circle stays on the seam.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const css = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8'));
const RAIL_MEDIA = '(min-width: 821px) and ((min-height: 501px) or (pointer: fine))';
const LAYOUT = /^(width|height|min-width|max-width|margin(-\w+)?|padding(-\w+)?|gap|row-gap|column-gap|grid-template-\w+|inset|top|right|bottom|left|flex-basis)$/;

/** Every rule inside the rail's desktop block, with the properties its transition names. */
function railRules(): { selector: string; props: string[]; value: string }[] {
  const out: { selector: string; props: string[]; value: string }[] = [];
  css.walkAtRules('media', (media) => {
    if (media.params !== RAIL_MEDIA) return;
    media.walkRules((rule: Rule) => {
      rule.walkDecls('transition', (decl) => {
        const props = decl.value.split(/,(?![^(]*\))/).map((part) => part.trim().split(/\s+/)[0]!);
        out.push({ selector: rule.selector.replace(/\s+/g, ' '), props, value: decl.value.replace(/\s+/g, ' ') });
      });
    });
  });
  return out;
}

describe('the desktop rail fold', () => {
  it('moves nothing that lays the page out again: no width, margin, padding, gap or grid column transition', () => {
    const rules = railRules();
    expect(rules.length).toBeGreaterThan(0);
    const layout = rules.flatMap((r) => r.props.filter((p) => LAYOUT.test(p)).map((p) => `${r.selector}: ${p}`));
    expect(layout).toEqual([]);
  });

  // The circle on the seam is gone: the toggle is the top bar's first button (top bar package SPEC 1), which does not
  // ride the edge, so nothing of it moves with the fold.
  it('the seam has no circle left to move with the edge', () => {
    expect(railRules().some((r) => r.selector.includes('.ch-railtoggle'))).toBe(false);
  });

  // Motion audit 2026-12-03, Lane 5: the fold leaves in 110ms and arrives in 180ms (an exit quicker than its entrance).
  it('opening, the words fade and slide in over the quick beat (180ms) on the iOS curve', () => {
    const rules = railRules();
    const open = rules.find((r) => r.selector.startsWith('.ch-navitem__label,'));
    expect(open?.value).toMatch(/^opacity var\(--ch-dur-quick\) var\(--ch-ease-ios\), transform var\(--ch-dur-quick\) var\(--ch-ease-ios\)/);
  });

  it('folding, everything that moves leaves over the press beat (110ms) on ease-out, and is hidden as it ends', () => {
    const rules = railRules();
    const folded = rules.find((r) => r.selector.startsWith(".ch-app[data-ch-rail='folded'] :is(.ch-navitem__label"));
    expect(folded?.value).toBe('opacity var(--ch-dur-press) var(--ch-ease-out), transform var(--ch-dur-press) var(--ch-ease-out), visibility 0s linear var(--ch-dur-press)');
    const brand = rules.find((r) => r.selector === ".ch-app[data-ch-rail='folded'] .ch-brand__fold");
    expect(brand?.value).toBe('opacity var(--ch-dur-press) var(--ch-ease-out)');
    const avatar = rules.find((r) => r.selector === ".ch-app[data-ch-rail='folded'] .ch-identity .ch-avatar");
    expect(avatar?.value).toBe('translate var(--ch-dur-press) var(--ch-ease-out)');
  });

  it('nothing in the fold runs longer than the quick beat, and only transform and opacity move', () => {
    // The fold's own pieces (the desktop block also holds the top bar, which is not the fold).
    const rules = railRules().filter((r) => /ch-(navitem|nav__head|identity|sidebar|brand__fold|rail)/.test(r.selector));
    expect(rules.length).toBeGreaterThan(5);
    const slow = rules.filter((r) => /--ch-dur-(base|release|marks|reveal)/.test(r.value)).map((r) => r.selector);
    expect(slow).toEqual([]);
    const paint = rules.flatMap((r) => r.props.filter((p) => !/^(opacity|transform|translate|visibility)$/.test(p)).map((p) => `${r.selector}: ${p}`));
    expect(paint).toEqual([]);
  });
});
