import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// RD-007 fix 3: on a pushed page the bar is dark green, so the menu button's lines must not take the page's secondary text ink.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/section-menu.css'), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`  ${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};

describe("the menu button on a pushed page's bar", () => {
  it('has cream lines on the soft disc', () => {
    const rest = rule(".ch-topbar[data-phone='page'] .ch-menubtn");
    expect(rest).toContain('color: var(--ch-on-green-ink)');
    expect(rest).toContain('background: var(--ch-topbar-group-fill)');
    expect(rest).not.toContain('--ch-text-secondary');
  });

  it('lightens while pressed and draws the focus ring on keyboard focus', () => {
    expect(rule(".ch-topbar[data-phone='page'] .ch-menubtn[data-ch-pressed]")).toContain('var(--ch-topbar-group-press)');
    expect(rule(".ch-topbar[data-phone='page'] .ch-menubtn:focus-visible")).toContain('2px solid var(--ch-border-focus-on-dark)');
  });
});
